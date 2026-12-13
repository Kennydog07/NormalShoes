-- Normal Shoes Ops: Phase 2 upgrade (visit log, films, studios).
-- For a project that already has Phase 1. Paste into Supabase -> SQL Editor -> New query, then Run. Run it once.

-- Normal Shoes Ops: Phase 2 — visit log, film library, studios.
-- Same rules as Phase 1: owner_id = auth.uid() on every row, RLS forced, no
-- resident personal data (the audience is a head count only).

create type film_format as enum ('dvd','bluray','digital');

-- ---------------------------------------------------------------------------
-- Studios / distributors. Seeded per owner on first use with the studios that
-- take part in the Filmbank PVSL; Callum can add others (marked not covered).
-- ---------------------------------------------------------------------------
create table studios (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name text not null check (length(trim(name)) > 0),
  pvsl_participating boolean not null default true,
  notes text,
  created_at timestamptz not null default now()
);
create unique index studios_owner_name on studios (owner_id, lower(name));

-- ---------------------------------------------------------------------------
-- Film library
-- ---------------------------------------------------------------------------
create table films (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  title text not null check (length(trim(title)) > 0),
  year integer check (year between 1888 and 2100),
  studio_id uuid references studios(id) on delete restrict,
  certificate text check (certificate in ('U','PG','12','12A','15','18')),
  runtime_minutes integer check (runtime_minutes between 1 and 600),
  notes text,
  is_demo boolean not null default false,
  created_at timestamptz not null default now()
);
create unique index films_owner_title_year on films (owner_id, lower(title), coalesce(year, 0));

-- ---------------------------------------------------------------------------
-- Visit log: one per booking. Upserting on booking_id makes retries from the
-- phone's send-later queue safe (a resend can never create a second visit).
-- ---------------------------------------------------------------------------
create table visits (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  booking_id uuid not null unique references bookings(id) on delete cascade,
  safety_check_ok boolean not null,
  safety_notes text,
  audience integer check (audience between 0 and 2000),   -- head count only
  started_at time,
  finished_at time,
  miles numeric(6,1) check (miles >= 0 and miles < 2000),   -- round trip, for the Phase 3 mileage log
  issues text,
  highlights text,
  is_demo boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint safety_needs_note check (safety_check_ok or length(trim(coalesce(safety_notes, ''))) > 0),
  constraint visit_times check (finished_at is null or started_at is null or finished_at > started_at)
);

create table visit_films (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  visit_id uuid not null references visits(id) on delete cascade,
  film_id uuid not null references films(id) on delete restrict,
  format film_format not null default 'dvd',
  position smallint not null default 1,
  unique (visit_id, film_id)
);
create index on visit_films (film_id);

-- A visit can only be logged against a confirmed (or already completed)
-- booking on or before today: that is what guarantees a signed contract and a
-- valid PVSL covered the screening. Logging it completes the booking.
create or replace function enforce_visit_rule() returns trigger language plpgsql as $$
declare
  b record;
begin
  select status, booking_date into b from bookings where id = new.booking_id;
  if b is null then
    raise exception 'Booking not found' using errcode = 'P0001', hint = 'visit_rule';
  end if;
  if b.status not in ('confirmed','completed') then
    raise exception 'Only a confirmed booking can be logged as a visit (this one is %).', b.status
      using errcode = 'P0001', hint = 'visit_rule';
  end if;
  if b.booking_date > (now() at time zone 'Europe/London')::date then
    raise exception 'This visit is in the future. Log it on the day.'
      using errcode = 'P0001', hint = 'visit_rule';
  end if;
  new.updated_at := now();
  return new;
end $$;
create trigger visits_enforce_rule before insert or update on visits
  for each row execute function enforce_visit_rule();

create or replace function complete_booking_on_visit() returns trigger language plpgsql as $$
begin
  update bookings set status = 'completed' where id = new.booking_id and status = 'confirmed';
  return new;
end $$;
create trigger visits_complete_booking after insert on visits
  for each row execute function complete_booking_on_visit();

-- A logged visit pins its booking: it can't be cancelled, moved to another
-- home or date, or put back to provisional without deleting the visit first.
create or replace function protect_logged_booking() returns trigger language plpgsql as $$
begin
  if exists (select 1 from visits where booking_id = new.id) and (
       new.status not in ('confirmed','completed')
       or new.booking_date <> old.booking_date
       or new.home_id <> old.home_id) then
    raise exception 'This visit has been logged, so the booking can''t be changed. Delete the visit log first.'
      using errcode = 'P0001', hint = 'visit_rule';
  end if;
  return new;
end $$;
create trigger bookings_protect_logged before update on bookings
  for each row execute function protect_logged_booking();

-- ---------------------------------------------------------------------------
-- save_visit: one atomic call from the app (and the send-later queue).
--   p_visit: {booking_id, safety_check_ok, safety_notes, audience, started_at,
--             finished_at, miles, issues, highlights}
--   p_films: [{film_id} | {title, year, studio_id}, format]
-- New films are added to the library (or matched by title + year).
-- ---------------------------------------------------------------------------
create or replace function save_visit(p_visit jsonb, p_films jsonb) returns uuid
language plpgsql security invoker as $$
declare
  v_id uuid;
  f jsonb;
  v_film uuid;
  v_pos smallint := 0;
  v_demo boolean;
begin
  select is_demo into v_demo from bookings where id = (p_visit->>'booking_id')::uuid;
  insert into visits (booking_id, safety_check_ok, safety_notes, audience, started_at, finished_at, miles, issues, highlights, is_demo)
  values (
    (p_visit->>'booking_id')::uuid,
    coalesce((p_visit->>'safety_check_ok')::boolean, false),
    nullif(trim(p_visit->>'safety_notes'), ''),
    (p_visit->>'audience')::integer,
    nullif(p_visit->>'started_at', '')::time,
    nullif(p_visit->>'finished_at', '')::time,
    (p_visit->>'miles')::numeric,
    nullif(trim(p_visit->>'issues'), ''),
    nullif(trim(p_visit->>'highlights'), ''),
    coalesce(v_demo, false)
  )
  on conflict (booking_id) do update set
    safety_check_ok = excluded.safety_check_ok, safety_notes = excluded.safety_notes,
    audience = excluded.audience, started_at = excluded.started_at, finished_at = excluded.finished_at,
    miles = excluded.miles, issues = excluded.issues, highlights = excluded.highlights
  returning id into v_id;

  delete from visit_films where visit_id = v_id;
  for f in select * from jsonb_array_elements(coalesce(p_films, '[]'::jsonb)) loop
    v_pos := v_pos + 1;
    v_film := nullif(f->>'film_id', '')::uuid;
    if v_film is null then
      if length(trim(coalesce(f->>'title', ''))) = 0 then
        raise exception 'A film needs a title' using errcode = 'P0001', hint = 'visit_rule';
      end if;
      select id into v_film from films
        where owner_id = auth.uid() and lower(title) = lower(trim(f->>'title'))
          and coalesce(year, 0) = coalesce((f->>'year')::integer, 0);
      if v_film is null then
        insert into films (title, year, studio_id)
          values (trim(f->>'title'), (f->>'year')::integer, nullif(f->>'studio_id', '')::uuid)
          returning id into v_film;
      end if;
    end if;
    insert into visit_films (visit_id, film_id, format, position)
      values (v_id, v_film, coalesce(nullif(f->>'format', ''), 'dvd')::film_format, v_pos)
      on conflict (visit_id, film_id) do nothing;
  end loop;
  return v_id;
end $$;

-- ---------------------------------------------------------------------------
-- RLS, grants
-- ---------------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array['studios','films','visits','visit_films'] loop
    execute format('alter table %I enable row level security', t);
    execute format('alter table %I force row level security', t);
    execute format($p$create policy owner_all on %I for all to authenticated
                     using (owner_id = auth.uid()) with check (owner_id = auth.uid())$p$, t);
    execute format('grant select, insert, update, delete on %I to authenticated', t);
    execute format('revoke all on %I from anon', t);
  end loop;
end $$;

-- visit_films must point at the owner's own visit and film (RLS alone checks
-- only the row's owner_id, not the rows it references).
create or replace function check_visit_film_owner() returns trigger language plpgsql as $$
begin
  if not exists (select 1 from visits where id = new.visit_id and owner_id = new.owner_id)
     or not exists (select 1 from films where id = new.film_id and owner_id = new.owner_id) then
    raise exception 'Film or visit not found' using errcode = 'P0001';
  end if;
  return new;
end $$;
create trigger visit_films_owner before insert or update on visit_films
  for each row execute function check_visit_film_owner();

revoke all on function save_visit(jsonb, jsonb) from public, anon;
grant execute on function save_visit(jsonb, jsonb) to authenticated;
