-- Care Home Cinema Club: pop-up cinema upgrade (venues, screenings, the checklist, one shared diary).
-- For a project that already has Phases 1 to 5 and the lead import. Paste into Supabase -> SQL Editor -> New query, then Run. Run it once.

-- Normal Shoes Ops: Pop-up cinema, Part 1 — venues, events and the rules.
-- Pop-ups are public screenings at hired venues: the opposite of care-home visits,
-- which are private and never advertised. Same rules as before: owner_id = auth.uid()
-- on every row, RLS forced. Files (venue agreements, licence copies) live in the
-- private "documents" bucket; only their paths are stored.

create type venue_stage as enum ('idea','contacted','agreed','used','dropped');
create type venue_hire_basis as enum ('fixed','share','free');
create type event_kind as enum ('ticketed','hired');
create type event_status as enum ('draft','confirmed','on_sale','done','cancelled');
create type film_licence_status as enum ('none','applied','confirmed');
create type event_permission as enum ('venue_licence','ten');

-- ---------------------------------------------------------------------------
-- Venues
-- ---------------------------------------------------------------------------
create table venues (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name text not null check (length(trim(name)) > 0),
  address_line1 text,
  address_line2 text,
  town text,
  county text,
  postcode text,
  contact_name text,
  phone text,
  email text,
  website text,
  capacity integer check (capacity between 1 and 5000),   -- seated, as the venue states it
  hire_basis venue_hire_basis not null default 'fixed',
  hire_fee_pence integer check (hire_fee_pence >= 0),
  hire_share_pct numeric(5,2) check (hire_share_pct between 0 and 100),
  -- Does the venue's own premises licence cover showing films to the public?
  premises_licence_films boolean not null default false,
  premises_licence_number text,
  step_free boolean,
  has_power boolean,
  blackout boolean,
  stage venue_stage not null default 'idea',
  -- Risk assessment for this venue (renewed at least yearly).
  risk_assessed_on date,
  risk_assessed_by text,
  risk_checks text[] not null default '{}',
  risk_notes text,
  notes text,
  is_demo boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on venues (owner_id, name);
create trigger venues_touch before update on venues for each row execute function touch_updated_at();

-- ---------------------------------------------------------------------------
-- Events (one film per event)
-- ---------------------------------------------------------------------------
create table events (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  venue_id uuid not null references venues(id) on delete restrict,
  film_id uuid references films(id) on delete restrict,
  title text,                                   -- shown instead of the film title when set
  event_date date not null,
  arrival_time time not null,                   -- get-in
  start_time time,                              -- film starts
  end_time time not null,                       -- clear-out
  kit_id uuid references kits(id) on delete set null,
  kind event_kind not null default 'ticketed',
  ticket_price_pence integer check (ticket_price_pence >= 0),
  capacity integer check (capacity between 1 and 5000),   -- tickets on offer
  hire_fee_pence integer check (hire_fee_pence >= 0),     -- hired: what the venue pays Normal Shoes
  age_rating text check (age_rating in ('U','PG','12','12A','15','18')),
  status event_status not null default 'draft',
  cancelled_reason text,
  -- Film licence (single title, this screening)
  licence_status film_licence_status not null default 'none',
  licence_provider text,
  licence_reference text,
  licence_min_fee_pence integer check (licence_min_fee_pence >= 0),
  licence_share_pct numeric(5,2) check (licence_share_pct between 0 and 100),
  licence_copy_path text,
  -- Venue agreement
  agreement_path text,
  agreement_terms text,
  -- Permission to show films to the public there
  permission event_permission not null default 'venue_licence',
  ten_council text,
  ten_reference text,
  ten_sent_on date,
  ten_accepted_on date,
  notes text,
  is_demo boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  slot tsrange generated always as (tsrange(event_date + arrival_time, event_date + end_time, '[)')) stored,
  constraint event_end_after_arrival check (end_time > arrival_time),
  constraint event_start_in_slot check (start_time is null or (start_time >= arrival_time and start_time < end_time)),
  constraint event_cancel_reason check (status <> 'cancelled' or length(trim(coalesce(cancelled_reason, ''))) > 0),
  constraint event_on_sale_ticketed check (status <> 'on_sale' or kind = 'ticketed'),
  constraint event_ten_dates check (ten_accepted_on is null or ten_sent_on is null or ten_accepted_on >= ten_sent_on),
  constraint no_double_event exclude using gist (owner_id with =, slot with &&) where (status <> 'cancelled')
);
create index on events (owner_id, event_date);
create index on events (venue_id);

-- ---------------------------------------------------------------------------
-- One diary: Callum can't be at a care home and a pop-up at the same time.
-- Each table has its own exclusion constraint; these triggers check the other
-- table. A per-owner advisory lock makes two saves at once take turns.
-- ---------------------------------------------------------------------------
create or replace function diary_lock(p_owner uuid) returns void language sql as $$
  select pg_advisory_xact_lock(hashtextextended('diary:' || p_owner::text, 0));
$$;

create or replace function booking_no_event_clash() returns trigger language plpgsql as $$
begin
  if new.status <> 'cancelled' then
    perform diary_lock(new.owner_id);
    if exists (select 1 from events e where e.owner_id = new.owner_id and e.status <> 'cancelled'
               and e.slot && tsrange(new.booking_date + new.arrival_time, new.booking_date + new.end_time, '[)')) then
      raise exception 'diary_clash: this overlaps a pop-up screening' using errcode = 'P0001', hint = 'diary_clash';
    end if;
  end if;
  return new;
end $$;
create trigger bookings_no_event_clash before insert or update on bookings
  for each row execute function booking_no_event_clash();

create or replace function event_no_booking_clash() returns trigger language plpgsql as $$
begin
  if new.status <> 'cancelled' then
    perform diary_lock(new.owner_id);
    if exists (select 1 from bookings b where b.owner_id = new.owner_id and b.status <> 'cancelled'
               and b.slot && tsrange(new.event_date + new.arrival_time, new.event_date + new.end_time, '[)')) then
      raise exception 'diary_clash: this overlaps a care-home booking' using errcode = 'P0001', hint = 'diary_clash';
    end if;
  end if;
  return new;
end $$;

-- ---------------------------------------------------------------------------
-- Business rule: an event can only be confirmed (or put on sale, or marked done)
-- when its checklist is clear. Mirrors src/lib/domain/popups.ts; the app shows
-- the friendly message, this is the backstop.
-- ---------------------------------------------------------------------------
create or replace function event_blockers(p_event uuid) returns text[]
language sql stable security invoker as $$
  select array_remove(array[
    case when e.film_id is null then 'No film chosen' end,
    case when e.licence_status <> 'confirmed' or length(trim(coalesce(e.licence_reference, ''))) = 0
      then 'No confirmed film licence for this screening' end,
    case when e.agreement_path is null and length(trim(coalesce(e.agreement_terms, ''))) = 0
      then 'No venue agreement on file' end,
    case when e.permission = 'venue_licence' and not v.premises_licence_films
      then 'The venue''s premises licence isn''t recorded as covering films' end,
    case when e.permission = 'ten' and e.ten_accepted_on is null
      then 'Temporary Event Notice not yet acknowledged by the council' end,
    case when e.permission = 'ten' and coalesce(e.capacity, v.capacity, 0) > 499
      then 'A Temporary Event Notice allows at most 499 people' end,
    case when e.capacity is not null and v.capacity is not null and e.capacity > v.capacity
      then 'More tickets than the venue holds' end,
    case when e.age_rating is null then 'No age rating recorded' end,
    case when v.risk_assessed_on is null or v.risk_assessed_on < e.event_date - 365 or v.risk_assessed_on > e.event_date
      then 'No risk assessment for this venue in the year before the event' end,
    case when not exists (
        select 1 from insurance_policies p
        where p.owner_id = e.owner_id and p.kind = 'public_liability'
          and p.start_date <= e.event_date and p.end_date >= e.event_date)
      then 'No public liability insurance covering this date' end
  ], null)
  from events e join venues v on v.id = e.venue_id
  where e.id = p_event;
$$;

create or replace function enforce_event_rule() returns trigger language plpgsql as $$
begin
  if not exists (select 1 from venues where id = new.venue_id and owner_id = new.owner_id) then
    raise exception 'Venue not found' using errcode = 'P0001';
  end if;
  if new.film_id is not null and not exists (select 1 from films where id = new.film_id and owner_id = new.owner_id) then
    raise exception 'Film not found' using errcode = 'P0001';
  end if;
  if new.kit_id is not null and not exists (select 1 from kits where id = new.kit_id and owner_id = new.owner_id) then
    raise exception 'Kit not found' using errcode = 'P0001';
  end if;
  if new.status <> 'cancelled' then new.cancelled_reason := null; end if;
  new.updated_at := now();
  return new;
end $$;
create trigger events_check before insert or update on events
  for each row execute function enforce_event_rule();
create trigger events_no_booking_clash before insert or update on events
  for each row execute function event_no_booking_clash();

-- The checklist needs the saved row (and its venue), so it runs after the write
-- and undoes the whole statement if anything is missing.
create or replace function enforce_event_checklist() returns trigger language plpgsql as $$
declare
  blockers text[];
begin
  -- A screening that has happened stays as it was: later changes elsewhere (a new
  -- risk assessment, an expired policy) don't stop it being edited.
  if new.status = 'done' and tg_op = 'UPDATE' and old.status in ('confirmed','on_sale','done') then
    return null;
  end if;
  if new.status in ('confirmed','on_sale','done') then
    blockers := event_blockers(new.id);
    if array_length(blockers, 1) > 0 then
      raise exception 'Event cannot be confirmed: %', array_to_string(blockers, '; ')
        using errcode = 'P0001', hint = 'event_rule';
    end if;
  end if;
  return null;
end $$;
create constraint trigger events_checklist after insert or update on events
  for each row execute function enforce_event_checklist();

-- A venue change can break a confirmed event's checklist (e.g. capacity cut,
-- licence unticked): re-check its live events.
create or replace function venue_recheck_events() returns trigger language plpgsql as $$
declare
  ev record;
  blockers text[];
begin
  for ev in select id, event_date from events
            where venue_id = new.id and status in ('confirmed','on_sale') loop
    blockers := event_blockers(ev.id);
    if array_length(blockers, 1) > 0 then
      raise exception 'This change would break a confirmed event on %: %', to_char(ev.event_date, 'DD/MM/YYYY'), array_to_string(blockers, '; ')
        using errcode = 'P0001', hint = 'event_rule';
    end if;
  end loop;
  return null;
end $$;
create constraint trigger venues_recheck after update on venues
  for each row execute function venue_recheck_events();

-- ---------------------------------------------------------------------------
-- RLS and grants
-- ---------------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array['venues','events'] loop
    execute format('alter table %I enable row level security', t);
    execute format('alter table %I force row level security', t);
    execute format($p$create policy owner_all on %I for all to authenticated
                     using (owner_id = auth.uid()) with check (owner_id = auth.uid())$p$, t);
    execute format('grant select, insert, update, delete on %I to authenticated', t);
    execute format('revoke all on %I from anon', t);
  end loop;
end $$;

revoke all on function event_blockers(uuid) from public, anon;
grant execute on function event_blockers(uuid) to authenticated;
