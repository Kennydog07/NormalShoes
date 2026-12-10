-- Normal Shoes Ops: complete database setup (Phases 1 and 2), for a NEW Supabase project.
-- Paste this whole file into Supabase -> SQL Editor -> New query, then Run.
-- Already set up Phase 1? Run phase2.sql instead.
-- Generated from supabase/migrations/*.sql (those remain the source of truth).

-- ===== supabase/migrations/20261210000001_core.sql =====
-- Normal Shoes Ops: core schema (Phase 1)
-- Single-user app. Every table carries owner_id = auth.uid() and is protected by RLS.
-- Money is stored as integer pence. Dates are plain `date` (UK calendar days);
-- times are `time` (Europe/London wall-clock). Timestamps are timestamptz.

create extension if not exists btree_gist;

-- ---------------------------------------------------------------------------
-- Enums
-- ---------------------------------------------------------------------------
create type lead_stage as enum ('new','contacted','taster_booked','taster_done','won','lost');
create type activity_type as enum ('call','email','visit','note','stage_change');
create type client_status as enum ('active','paused','ended');
create type contact_role as enum ('manager','activities_coordinator','billing','deputy_manager','other');
create type contract_status as enum ('draft','sent','signed','expired');
create type licence_type as enum ('PVSL','MPLC','other');
create type licence_manager as enum ('home','normal_shoes');
create type recharge_mode as enum ('none','at_cost','fixed_fee');
create type booking_type as enum ('taster','paid');
create type booking_status as enum ('provisional','confirmed','completed','cancelled');

-- ---------------------------------------------------------------------------
-- Settings (one row per owner)
-- ---------------------------------------------------------------------------
create table settings (
  owner_id uuid primary key default auth.uid() references auth.users(id) on delete cascade,
  business_name text not null default 'Normal Shoes',
  business_address text,
  business_email text,
  business_phone text,
  logo_path text,
  bank_name text,
  bank_account_name text,
  bank_sort_code text,
  bank_account_number text,
  default_price_pence integer not null default 14900 check (default_price_pence >= 0),
  default_payment_terms_days integer not null default 14 check (default_payment_terms_days between 0 and 120),
  default_visit_minutes integer not null default 180 check (default_visit_minutes between 30 and 600),
  mileage_rate_pence integer not null default 45,
  mileage_rate_after_10k_pence integer not null default 25,
  alert_days integer[] not null default '{60,30,7}',
  contract_term_months integer not null default 12,
  contract_cancellation_terms text not null default
    'Either party may cancel an individual visit free of charge with at least 7 days'' notice. Visits cancelled by the Client with less than 48 hours'' notice may be charged in full. Either party may end this agreement with 30 days'' written notice.',
  ns_contact_name text,
  ns_contact_email text,
  ns_contact_phone text,
  ns_recharge_mode recharge_mode not null default 'at_cost',
  ns_recharge_fee_pence integer,
  filmbank_quarters text not null default 'calendar' check (filmbank_quarters in ('calendar','licence_year')),
  -- Business rule switch: do free tasters need a signed contract too? (A PVSL is always required.)
  taster_requires_contract boolean not null default true,
  updated_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Homes (one record per care home, from first lead to ended client)
-- ---------------------------------------------------------------------------
create table homes (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name text not null check (length(trim(name)) > 0),
  address_line1 text,
  address_line2 text,
  town text,
  county text default 'East Sussex',
  postcode text,
  phone text,
  email text,
  group_name text,
  beds integer check (beds >= 0),
  residents integer check (residents >= 0),
  staff_count integer check (staff_count >= 0),
  source text,
  notes text,
  is_demo boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on homes (owner_id, name);

create table contacts (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  home_id uuid not null references homes(id) on delete cascade,
  name text not null,
  role contact_role not null default 'other',
  role_label text,
  phone text,
  email text,
  is_billing boolean not null default false,
  notes text,
  is_demo boolean not null default false,
  created_at timestamptz not null default now()
);
create index on contacts (home_id);

create table leads (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  home_id uuid not null unique references homes(id) on delete cascade,
  stage lead_stage not null default 'new',
  lost_reason text,
  stage_changed_at timestamptz not null default now(),
  converted_at timestamptz,
  is_demo boolean not null default false,
  created_at timestamptz not null default now(),
  constraint lost_needs_reason check (stage <> 'lost' or coalesce(length(trim(lost_reason)),0) > 0)
);

create table activities (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  home_id uuid not null references homes(id) on delete cascade,
  type activity_type not null,
  occurred_at timestamptz not null default now(),
  summary text not null default '',
  follow_up_on date,
  follow_up_done boolean not null default false,
  is_demo boolean not null default false
);
create index on activities (home_id, occurred_at desc);
create index on activities (owner_id, follow_up_on) where follow_up_on is not null and not follow_up_done;

create table clients (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  home_id uuid not null unique references homes(id) on delete cascade,
  price_pence integer not null default 14900 check (price_pence >= 0),
  payment_terms_days integer not null default 14,
  status client_status not null default 'active',
  started_on date not null default current_date,
  notes text,
  is_demo boolean not null default false,
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Contracts
-- ---------------------------------------------------------------------------
create table contracts (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  client_id uuid not null references clients(id) on delete cascade,
  status contract_status not null default 'draft',
  term_start date not null,
  term_end date,
  price_pence integer not null,
  payment_terms_days integer not null,
  cancellation_terms text not null,
  licence_variant licence_manager not null default 'home',
  recharge_terms text,
  sent_on date,
  signed_on date,
  signed_file_path text,
  notes text,
  is_demo boolean not null default false,
  created_at timestamptz not null default now(),
  constraint term_order check (term_end is null or term_end >= term_start),
  constraint signed_needs_date check (status <> 'signed' or signed_on is not null)
);
create index on contracts (client_id);

-- ---------------------------------------------------------------------------
-- Licences
-- ---------------------------------------------------------------------------
create table licence_tariff (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  label text not null,
  min_size integer not null check (min_size >= 0),
  max_size integer,                      -- null = no upper limit
  price_pence integer,                   -- null = price on quotation
  sort_order integer not null default 0,
  constraint band_order check (max_size is null or max_size >= min_size)
);

create table licences (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  -- Keyed by home (not client) so a lead's own PVSL can be recorded before a taster.
  home_id uuid not null references homes(id) on delete cascade,
  type licence_type not null default 'PVSL',
  counts_as_pvsl boolean not null default true,   -- MPLC/other only satisfy the booking rule when true
  holder_name text not null,
  licence_number text,
  start_date date not null,
  expiry_date date not null,
  group_size integer check (group_size >= 0),
  band_label text,
  cost_pence integer check (cost_pence >= 0),
  copy_file_path text,
  copy_received_on date,
  managed_by licence_manager not null default 'home',
  -- Normal Shoes-managed only:
  application_date date,
  amount_paid_pence integer check (amount_paid_pence >= 0),
  payment_reference text,
  recharge recharge_mode not null default 'none',
  recharge_fee_pence integer check (recharge_fee_pence >= 0),
  recharged_at timestamptz,               -- set when added to an invoice (Phase 3)
  notes text,
  is_demo boolean not null default false,
  created_at timestamptz not null default now(),
  constraint licence_dates check (expiry_date >= start_date),
  constraint fixed_fee_needs_amount check (recharge <> 'fixed_fee' or recharge_fee_pence is not null)
);
create index on licences (home_id, expiry_date);

-- ---------------------------------------------------------------------------
-- Kit and bookings
-- ---------------------------------------------------------------------------
create table kits (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name text not null,
  description text,
  active boolean not null default true,
  is_demo boolean not null default false
);

create table bookings (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  -- Keyed by home so free tasters can be booked while the home is still a lead.
  home_id uuid not null references homes(id) on delete cascade,
  booking_date date not null,
  arrival_time time not null,
  end_time time not null,
  type booking_type not null default 'paid',
  status booking_status not null default 'provisional',
  kit_id uuid references kits(id) on delete set null,
  notes text,
  cancelled_reason text,
  is_demo boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  slot tsrange generated always as (tsrange(booking_date + arrival_time, booking_date + end_time, '[)')) stored,
  constraint end_after_arrival check (end_time > arrival_time),
  -- Callum can only be in one place at a time: no overlapping live bookings at all,
  -- which also rules out double-booking any kit.
  constraint no_double_booking exclude using gist (owner_id with =, slot with &&)
    where (status <> 'cancelled')
);
create index on bookings (owner_id, booking_date);

-- ---------------------------------------------------------------------------
-- Business rule: a booking can only be confirmed (or completed) when the client
-- has (a) a signed contract whose term covers the visit date and (b) a valid
-- PVSL (or equivalent) on file whose dates cover the visit date.
-- Mirrors src/lib/domain/booking-rules.ts; the app shows the friendly message,
-- this trigger is the backstop.
-- ---------------------------------------------------------------------------
create or replace function booking_blockers(p_home uuid, p_date date, p_type booking_type default 'paid')
returns text[] language sql stable security invoker as $$
  with lic as (
    select l.* from licences l
    where l.home_id = p_home and (l.type = 'PVSL' or l.counts_as_pvsl)
      and l.start_date <= p_date and l.expiry_date >= p_date
  )
  select array_remove(array[
    case when (p_type = 'paid' or coalesce((select s.taster_requires_contract from settings s where s.owner_id = auth.uid()), true))
      and not exists (
        select 1 from contracts c join clients cl on cl.id = c.client_id
        where cl.home_id = p_home and c.status = 'signed'
          and c.term_start <= p_date and (c.term_end is null or c.term_end >= p_date)
      ) then 'No signed contract covering this date' end,
    case when not exists (select 1 from lic) then 'No PVSL (or equivalent) covering this date' end,
    case when exists (select 1 from lic)
      and not exists (select 1 from lic where copy_file_path is not null or copy_received_on is not null)
      then 'Licence copy not on file' end
  ], null);
$$;

create or replace function enforce_booking_rule() returns trigger language plpgsql as $$
declare
  blockers text[];
begin
  if new.status in ('confirmed','completed') and (
       tg_op = 'INSERT'
       or old.status not in ('confirmed','completed')
       or old.booking_date <> new.booking_date
       or old.home_id <> new.home_id
       or old.type <> new.type
     ) then
    blockers := booking_blockers(new.home_id, new.booking_date, new.type);
    if array_length(blockers, 1) > 0 then
      raise exception 'Booking cannot be confirmed: %', array_to_string(blockers, '; ')
        using errcode = 'P0001', hint = 'booking_rule';
    end if;
  end if;
  new.updated_at := now();
  return new;
end $$;

create trigger bookings_enforce_rule before insert or update on bookings
  for each row execute function enforce_booking_rule();

-- ---------------------------------------------------------------------------
-- Lead -> client conversion (atomic; keeps all history on the home)
-- ---------------------------------------------------------------------------
create or replace function convert_lead_to_client(p_lead uuid) returns uuid
language plpgsql security invoker as $$
declare
  v_home uuid;
  v_client uuid;
  v_price integer;
  v_terms integer;
begin
  select home_id into v_home from leads where id = p_lead for update;
  if v_home is null then raise exception 'Lead not found'; end if;

  select id into v_client from clients where home_id = v_home;
  if v_client is null then
    select coalesce(default_price_pence, 14900), coalesce(default_payment_terms_days, 14)
      into v_price, v_terms from settings where owner_id = auth.uid();
    insert into clients (home_id, price_pence, payment_terms_days, is_demo)
      select v_home, coalesce(v_price, 14900), coalesce(v_terms, 14), l.is_demo from leads l where l.id = p_lead
      returning id into v_client;
  end if;

  update leads set stage = 'won', stage_changed_at = now(), converted_at = coalesce(converted_at, now())
    where id = p_lead;
  insert into activities (home_id, type, summary, is_demo)
    select v_home, 'stage_change', 'Converted to client', l.is_demo from leads l where l.id = p_lead;
  return v_client;
end $$;

-- ---------------------------------------------------------------------------
-- updated_at helpers
-- ---------------------------------------------------------------------------
create or replace function touch_updated_at() returns trigger language plpgsql as $$
begin new.updated_at := now(); return new; end $$;
create trigger homes_touch before update on homes for each row execute function touch_updated_at();
create trigger settings_touch before update on settings for each row execute function touch_updated_at();

-- ---------------------------------------------------------------------------
-- Row-level security: only the owner (Callum) can read or write anything.
-- ---------------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array['settings','homes','contacts','leads','activities','clients','contracts',
                           'licence_tariff','licences','kits','bookings'] loop
    execute format('alter table %I enable row level security', t);
    execute format('alter table %I force row level security', t);
    execute format($p$create policy owner_all on %I for all to authenticated
                     using (owner_id = auth.uid()) with check (owner_id = auth.uid())$p$, t);
  end loop;
end $$;

revoke all on function convert_lead_to_client(uuid) from public, anon;
revoke all on function booking_blockers(uuid, date, booking_type) from public, anon;
grant execute on function convert_lead_to_client(uuid) to authenticated;
grant execute on function booking_blockers(uuid, date, booking_type) to authenticated;

-- ===== supabase/migrations/20261210000002_storage.sql =====
-- Private storage for documents (signed contracts, licence copies; later receipts,
-- certificates). Files live under "<owner uid>/..." and only the owner can touch them.
insert into storage.buckets (id, name, public)
values ('documents', 'documents', false)
on conflict (id) do update set public = false;

create policy "owner reads own documents" on storage.objects for select to authenticated
  using (bucket_id = 'documents' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "owner uploads own documents" on storage.objects for insert to authenticated
  with check (bucket_id = 'documents' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "owner updates own documents" on storage.objects for update to authenticated
  using (bucket_id = 'documents' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "owner deletes own documents" on storage.objects for delete to authenticated
  using (bucket_id = 'documents' and (storage.foldername(name))[1] = auth.uid()::text);

-- ===== supabase/migrations/20261210000003_grants.sql =====
-- Explicit Data API grants. Newer Supabase projects can be created without
-- automatic grants on new tables; RLS still decides which ROWS a user sees,
-- these grants only let signed-in users reach the tables at all.
-- Anonymous visitors get nothing.
grant usage on schema public to authenticated;
grant select, insert, update, delete on all tables in schema public to authenticated;
grant usage, select on all sequences in schema public to authenticated;
grant execute on function convert_lead_to_client(uuid) to authenticated;
grant execute on function booking_blockers(uuid, date, booking_type) to authenticated;
revoke all on all tables in schema public from anon;

-- ===== supabase/migrations/20261211000001_visits_films.sql =====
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
