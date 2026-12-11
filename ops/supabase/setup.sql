-- Normal Shoes Ops: complete database setup (Phases 1 to 5, the lead import and pop-up cinema Parts 1 and 2), for a NEW Supabase project.
-- Paste this whole file into Supabase -> SQL Editor -> New query, then Run.
-- Already set up an earlier phase? Run the phaseN.sql / lead-import.sql / popups.sql / popup-money.sql upgrades you haven't run yet instead, in order.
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

-- ===== supabase/migrations/20261212000001_money.sql =====
-- Normal Shoes Ops: Phase 3 — invoices (with licence recharges) and expenses.
-- Not VAT registered: invoices carry no VAT. Money in integer pence.

create type invoice_status as enum ('draft','issued','paid','void');
create type invoice_line_kind as enum ('visit','licence_recharge','other');
create type expense_category as enum (
  'mileage','licence','films_media','equipment','repairs','insurance','dbs','phone_internet',
  'software','travel_other','training','bank_fees','other'
);
create type payment_method as enum ('bank_transfer','card','cash','cheque','personal','other');

-- ---------------------------------------------------------------------------
-- Invoices. A draft has no number; the number (INV-0001…) is given when the
-- invoice is issued, from a per-owner counter locked for the update, so
-- deleting a draft never leaves a gap and two issues can't share a number.
-- ---------------------------------------------------------------------------
create table invoice_counter (
  owner_id uuid primary key default auth.uid() references auth.users(id) on delete cascade,
  last_number integer not null default 0 check (last_number >= 0)
);

create table invoices (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  home_id uuid not null references homes(id) on delete restrict,
  number text,
  status invoice_status not null default 'draft',
  issue_date date,
  due_date date,
  payment_terms_days integer not null default 14 check (payment_terms_days between 0 and 120),
  period_label text,                         -- e.g. "November 2026"
  bill_to_name text,                         -- snapshot at issue
  bill_to_email text,
  bill_to_address text,
  notes text,
  sent_at timestamptz,
  sent_to text,
  paid_on date,
  paid_method payment_method,
  voided_at timestamptz,
  void_reason text,
  total_pence integer not null default 0,    -- kept in step by trigger
  is_demo boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint issued_has_number check (status = 'draft' or (number is not null and issue_date is not null and due_date is not null)),
  constraint paid_has_date check (status <> 'paid' or paid_on is not null),
  constraint void_has_reason check (status <> 'void' or length(trim(coalesce(void_reason, ''))) > 0)
);
create unique index invoices_owner_number on invoices (owner_id, number) where number is not null;
create index on invoices (home_id);

create table invoice_lines (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  invoice_id uuid not null references invoices(id) on delete cascade,
  kind invoice_line_kind not null default 'other',
  booking_id uuid references bookings(id) on delete restrict,
  licence_id uuid references licences(id) on delete restrict,
  description text not null check (length(trim(description)) > 0),
  quantity numeric(8,2) not null default 1 check (quantity > 0),
  unit_pence integer not null check (unit_pence >= 0),
  amount_pence integer generated always as (round(quantity * unit_pence)::integer) stored,
  position smallint not null default 1,
  constraint visit_line_has_booking check (kind <> 'visit' or booking_id is not null),
  constraint recharge_line_has_licence check (kind <> 'licence_recharge' or licence_id is not null)
);
create index on invoice_lines (invoice_id);
create index on invoice_lines (booking_id);
create index on invoice_lines (licence_id);

-- Lines can only change while the invoice is a draft, and a visit or a licence
-- recharge can only be on one live (non-void) invoice: nothing is billed twice.
create or replace function check_invoice_line() returns trigger language plpgsql as $$
declare
  inv record;
begin
  select status, home_id, owner_id into inv from invoices
    where id = coalesce(new.invoice_id, old.invoice_id);
  if tg_op = 'DELETE' then
    if inv.status is not null and inv.status <> 'draft' then
      raise exception 'This invoice has been issued, so its lines can''t be changed. Void it and raise a new one.'
        using errcode = 'P0001', hint = 'invoice_rule';
    end if;
    if old.licence_id is not null then
      update licences set recharged_at = null where id = old.licence_id;
    end if;
    return old;
  end if;
  if inv.status <> 'draft' then
    raise exception 'This invoice has been issued, so its lines can''t be changed. Void it and raise a new one.'
      using errcode = 'P0001', hint = 'invoice_rule';
  end if;
  if new.booking_id is not null then
    if not exists (select 1 from bookings where id = new.booking_id and home_id = inv.home_id and status = 'completed') then
      raise exception 'Only completed visits at this home can be invoiced.' using errcode = 'P0001', hint = 'invoice_rule';
    end if;
    if exists (select 1 from invoice_lines l join invoices i on i.id = l.invoice_id
               where l.booking_id = new.booking_id and l.id <> new.id and i.status <> 'void') then
      raise exception 'That visit is already on another invoice.' using errcode = 'P0001', hint = 'invoice_rule';
    end if;
  end if;
  if new.licence_id is not null then
    if not exists (select 1 from licences where id = new.licence_id and home_id = inv.home_id and managed_by = 'normal_shoes') then
      raise exception 'Only a licence Normal Shoes arranged for this home can be recharged.' using errcode = 'P0001', hint = 'invoice_rule';
    end if;
    if exists (select 1 from invoice_lines l join invoices i on i.id = l.invoice_id
               where l.licence_id = new.licence_id and l.id <> new.id and i.status <> 'void') then
      raise exception 'That licence has already been recharged on another invoice.' using errcode = 'P0001', hint = 'invoice_rule';
    end if;
    update licences set recharged_at = coalesce(recharged_at, now()) where id = new.licence_id;
  end if;
  return new;
end $$;
create trigger invoice_lines_check before insert or update or delete on invoice_lines
  for each row execute function check_invoice_line();

create or replace function sum_invoice() returns trigger language plpgsql as $$
begin
  update invoices set total_pence = coalesce((select sum(amount_pence) from invoice_lines where invoice_id = coalesce(new.invoice_id, old.invoice_id)), 0)
    where id = coalesce(new.invoice_id, old.invoice_id);
  return null;
end $$;
create trigger invoice_lines_sum after insert or update or delete on invoice_lines
  for each row execute function sum_invoice();

-- Status moves: draft -> issued (only via issue_invoice) -> paid; issued/paid -> void.
-- An issued invoice's number, dates, customer and home are fixed.
create or replace function guard_invoice() returns trigger language plpgsql as $$
begin
  if tg_op = 'DELETE' then
    -- Demo invoices are the exception, so "Clear demo data" can remove them.
    if old.status <> 'draft' and not old.is_demo then
      raise exception 'Issued invoices can''t be deleted (that would leave a gap in the numbers). Void it instead.'
        using errcode = 'P0001', hint = 'invoice_rule';
    end if;
    return old;
  end if;
  if old.status <> 'draft' and (
       new.number is distinct from old.number or new.issue_date is distinct from old.issue_date
       or new.due_date is distinct from old.due_date or new.home_id <> old.home_id
       or new.bill_to_name is distinct from old.bill_to_name or new.bill_to_address is distinct from old.bill_to_address) then
    raise exception 'An issued invoice can''t be edited. Void it and raise a new one.' using errcode = 'P0001', hint = 'invoice_rule';
  end if;
  if new.status <> old.status and not (
       (old.status = 'draft' and new.status = 'issued' and current_setting('ops.issuing', true) = 'on')
    or (old.status = 'issued' and new.status in ('paid','void'))
    or (old.status = 'paid' and new.status in ('issued','void'))) then
    raise exception 'An invoice can''t go from % to %.', old.status, new.status using errcode = 'P0001', hint = 'invoice_rule';
  end if;
  if new.status = 'draft' and new.home_id <> old.home_id and exists (select 1 from invoice_lines where invoice_id = new.id) then
    raise exception 'Remove the lines before moving a draft to another home.' using errcode = 'P0001', hint = 'invoice_rule';
  end if;
  -- Voiding frees its licence recharges to be billed again.
  if new.status = 'void' and old.status <> 'void' then
    new.voided_at := now();
    update licences set recharged_at = null
      where id in (select licence_id from invoice_lines where invoice_id = new.id and licence_id is not null);
  end if;
  new.updated_at := now();
  return new;
end $$;
create trigger invoices_guard before update or delete on invoices
  for each row execute function guard_invoice();

-- Issue a draft: next number, today's date, due date from its terms, and a
-- snapshot of who it's addressed to. Returns the number.
create or replace function issue_invoice(p_invoice uuid, p_issue_date date default null) returns text
language plpgsql security invoker as $$
declare
  inv record;
  n integer;
  v_number text;
  v_date date := coalesce(p_issue_date, (now() at time zone 'Europe/London')::date);
  v_home record;
  v_contact record;
begin
  select * into inv from invoices where id = p_invoice for update;
  if inv is null then raise exception 'Invoice not found' using errcode = 'P0001'; end if;
  if inv.status <> 'draft' then return inv.number; end if;   -- idempotent: already issued
  if not exists (select 1 from invoice_lines where invoice_id = p_invoice) then
    raise exception 'Add at least one line before issuing.' using errcode = 'P0001', hint = 'invoice_rule';
  end if;

  if inv.is_demo then
    -- Demo invoices get their own series so they never use up a real number.
    select count(*) + 1 into n from invoices where owner_id = inv.owner_id and is_demo and number is not null;
    v_number := 'DEMO-' || lpad(n::text, 4, '0');
  else
    insert into invoice_counter (owner_id) values (auth.uid()) on conflict do nothing;
    update invoice_counter set last_number = last_number + 1 where owner_id = auth.uid()
      returning last_number into n;
    v_number := 'INV-' || lpad(n::text, 4, '0');
  end if;

  select * into v_home from homes where id = inv.home_id;
  select name, email into v_contact from contacts
    where home_id = inv.home_id order by is_billing desc, (email is null), created_at limit 1;

  perform set_config('ops.issuing', 'on', true);
  update invoices set
    status = 'issued', number = v_number, issue_date = v_date,
    due_date = v_date + inv.payment_terms_days,
    bill_to_name = coalesce(inv.bill_to_name, v_home.name),
    bill_to_email = coalesce(inv.bill_to_email, v_contact.email, v_home.email),
    bill_to_address = coalesce(inv.bill_to_address, concat_ws(', ', v_home.address_line1, v_home.address_line2, v_home.town, v_home.county, v_home.postcode))
  where id = p_invoice;
  perform set_config('ops.issuing', 'off', true);
  return v_number;
end $$;

-- A booking that has been invoiced can't be cancelled or moved.
create or replace function protect_invoiced_booking() returns trigger language plpgsql as $$
begin
  if exists (select 1 from invoice_lines l join invoices i on i.id = l.invoice_id
             where l.booking_id = new.id and i.status <> 'void')
     and (new.status <> 'completed' or new.booking_date <> old.booking_date or new.home_id <> old.home_id) then
    raise exception 'This visit is on an invoice, so the booking can''t be changed.' using errcode = 'P0001', hint = 'invoice_rule';
  end if;
  return new;
end $$;
create trigger bookings_protect_invoiced before update on bookings
  for each row execute function protect_invoiced_booking();

-- ---------------------------------------------------------------------------
-- Email log (what was sent, to whom, and whether it worked)
-- ---------------------------------------------------------------------------
create table email_log (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  invoice_id uuid references invoices(id) on delete set null,
  to_address text not null,
  cc_address text,
  subject text not null,
  ok boolean not null,
  error text,
  provider_id text,
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Expenses. Mileage rows link to the visit (one claim per visit); the
-- Normal Shoes licence payment links to its licence (one per licence).
-- ---------------------------------------------------------------------------
create table expenses (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  spent_on date not null,
  category expense_category not null,
  description text not null check (length(trim(description)) > 0),
  supplier text,
  amount_pence integer not null check (amount_pence >= 0),
  method payment_method,
  receipt_path text,
  booking_id uuid references bookings(id) on delete set null,
  licence_id uuid references licences(id) on delete set null,
  miles numeric(7,1) check (miles > 0),
  notes text,
  is_demo boolean not null default false,
  created_at timestamptz not null default now(),
  constraint mileage_has_miles check (category <> 'mileage' or miles is not null)
);
create unique index expenses_one_mileage_per_visit on expenses (booking_id) where category = 'mileage' and booking_id is not null;
create unique index expenses_one_per_licence on expenses (licence_id) where licence_id is not null;
create index on expenses (spent_on);

-- ---------------------------------------------------------------------------
-- RLS and grants
-- ---------------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array['invoice_counter','invoices','invoice_lines','email_log','expenses'] loop
    execute format('alter table %I enable row level security', t);
    execute format('alter table %I force row level security', t);
    execute format($p$create policy owner_all on %I for all to authenticated
                     using (owner_id = auth.uid()) with check (owner_id = auth.uid())$p$, t);
    execute format('grant select, insert, update, delete on %I to authenticated', t);
    execute format('revoke all on %I from anon', t);
  end loop;
end $$;

revoke all on function issue_invoice(uuid, date) from public, anon;
grant execute on function issue_invoice(uuid, date) to authenticated;

-- ===== supabase/migrations/20261213000001_compliance.sql =====
-- Normal Shoes Ops: Phase 4 — equipment, PAT testing, insurance, DBS.
-- Same rules as before: owner_id = auth.uid() on every row, RLS forced.
-- Certificates are files in the private "documents" bucket; only their paths are stored.

create type equipment_category as enum ('projector','screen','audio','player','computer','cable','power','lighting','other');
create type equipment_status as enum ('in_service','repair','retired');
create type pat_result as enum ('pass','fail');
create type insurance_kind as enum ('public_liability','professional_indemnity','equipment','employers_liability','other');
create type dbs_level as enum ('basic','standard','enhanced','enhanced_barred');

alter table settings
  add column pat_interval_months integer not null default 12 check (pat_interval_months between 1 and 60),
  add column dbs_recheck_months integer not null default 36 check (dbs_recheck_months between 6 and 120),
  -- What care homes usually ask for: £5m public liability. Cover below this is flagged.
  add column required_public_liability_pence bigint not null default 500000000 check (required_public_liability_pence >= 0);

-- ---------------------------------------------------------------------------
-- Equipment, optionally grouped into a kit (the set taken to a visit).
-- ---------------------------------------------------------------------------
create table equipment (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  kit_id uuid references kits(id) on delete set null,
  name text not null check (length(trim(name)) > 0),
  category equipment_category not null default 'other',
  make text,
  model text,
  serial_number text,
  purchased_on date,
  cost_pence integer check (cost_pence >= 0),
  supplier text,
  warranty_until date,
  needs_pat boolean not null default true,              -- false for screens, cables and other non-electrical items
  pat_interval_months integer check (pat_interval_months between 1 and 60),  -- null: the default in Settings
  status equipment_status not null default 'in_service',
  retired_on date,
  notes text,
  is_demo boolean not null default false,
  created_at timestamptz not null default now(),
  constraint retired_has_date check (status <> 'retired' or retired_on is not null)
);
create index on equipment (kit_id);

create table pat_tests (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  equipment_id uuid not null references equipment(id) on delete cascade,
  tested_on date not null,
  result pat_result not null,
  tester text,
  certificate_path text,
  notes text,
  is_demo boolean not null default false,
  created_at timestamptz not null default now(),
  constraint fail_needs_note check (result <> 'fail' or length(trim(coalesce(notes, ''))) > 0),
  constraint pat_one_per_day unique (equipment_id, tested_on)
);
create index on pat_tests (equipment_id, tested_on desc);

-- A test must be for the owner's own equipment (RLS checks only the row's own
-- owner_id), can't be in the future, and a fail takes the item out of service.
create or replace function check_pat_test() returns trigger language plpgsql as $$
begin
  if not exists (select 1 from equipment where id = new.equipment_id and owner_id = new.owner_id) then
    raise exception 'Equipment not found' using errcode = 'P0001';
  end if;
  if new.tested_on > (now() at time zone 'Europe/London')::date then
    raise exception 'A PAT test date can''t be in the future.' using errcode = 'P0001', hint = 'pat_rule';
  end if;
  return new;
end $$;
create trigger pat_tests_check before insert or update on pat_tests
  for each row execute function check_pat_test();

create or replace function pat_fail_to_repair() returns trigger language plpgsql as $$
begin
  -- Only the newest test decides: a fail puts the item in for repair, and a
  -- pass after repair puts it back in service. Retired items stay retired.
  if not exists (select 1 from pat_tests where equipment_id = new.equipment_id and tested_on > new.tested_on) then
    if new.result = 'fail' then
      update equipment set status = 'repair' where id = new.equipment_id and status = 'in_service';
    else
      update equipment set status = 'in_service' where id = new.equipment_id and status = 'repair';
    end if;
  end if;
  return null;
end $$;
create trigger pat_tests_fail after insert or update on pat_tests
  for each row execute function pat_fail_to_repair();

-- A kit must be the owner's own too.
create or replace function check_equipment_kit() returns trigger language plpgsql as $$
begin
  if new.kit_id is not null and not exists (select 1 from kits where id = new.kit_id and owner_id = new.owner_id) then
    raise exception 'Kit not found' using errcode = 'P0001';
  end if;
  if new.status <> 'retired' then new.retired_on := null; end if;
  return new;
end $$;
create trigger equipment_check before insert or update on equipment
  for each row execute function check_equipment_kit();

-- ---------------------------------------------------------------------------
-- Insurance and DBS (Callum's own, not residents').
-- ---------------------------------------------------------------------------
create table insurance_policies (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  kind insurance_kind not null default 'public_liability',
  insurer text not null check (length(trim(insurer)) > 0),
  policy_number text,
  cover_pence bigint check (cover_pence >= 0),          -- limit of indemnity
  start_date date not null,
  end_date date not null,
  premium_pence integer check (premium_pence >= 0),
  certificate_path text,
  notes text,
  is_demo boolean not null default false,
  created_at timestamptz not null default now(),
  constraint policy_dates check (end_date > start_date)
);

create table dbs_checks (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  person_name text not null check (length(trim(person_name)) > 0),
  level dbs_level not null default 'enhanced',
  workforce text not null default 'Adult',
  certificate_number text,
  issued_on date not null,
  update_service boolean not null default false,        -- on the DBS Update Service (annual subscription)
  update_service_renews_on date,
  last_checked_on date,                                 -- last online status check
  certificate_path text,
  notes text,
  is_demo boolean not null default false,
  created_at timestamptz not null default now(),
  constraint update_service_has_renewal check (not update_service or update_service_renews_on is not null)
);

-- Expenses can come from an equipment purchase or an insurance premium (once each).
alter table expenses
  add column equipment_id uuid references equipment(id) on delete set null,
  add column policy_id uuid references insurance_policies(id) on delete set null;
create unique index expenses_one_per_equipment on expenses (equipment_id) where equipment_id is not null;
create unique index expenses_one_per_policy on expenses (policy_id) where policy_id is not null;

-- ---------------------------------------------------------------------------
-- RLS and grants
-- ---------------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array['equipment','pat_tests','insurance_policies','dbs_checks'] loop
    execute format('alter table %I enable row level security', t);
    execute format('alter table %I force row level security', t);
    execute format($p$create policy owner_all on %I for all to authenticated
                     using (owner_id = auth.uid()) with check (owner_id = auth.uid())$p$, t);
    execute format('grant select, insert, update, delete on %I to authenticated', t);
    execute format('revoke all on %I from anon', t);
  end loop;
end $$;

-- ===== supabase/migrations/20261214000001_lead_import.sql =====
-- Lead import: extra care-home details from the CQC list, and how each home may be contacted.
-- contact_route: 'any' = phone or email; 'phone_only' = phone or letter only (sole trader or
-- partnership, so no marketing emails under PECR); 'check_first' = check before emailing
-- (charity, council, dissolved or striking-off company).

create type contact_route as enum ('any','phone_only','check_first');

alter table homes
  add column contact_route contact_route not null default 'any',
  add column website text,
  add column care_type text,
  add column cqc_rating text,
  add column cqc_location_id text;

-- One home per CQC location per owner, so importing the same list twice adds nothing.
create unique index homes_one_per_cqc_location on homes (owner_id, cqc_location_id)
  where cqc_location_id is not null;

-- ===== supabase/migrations/20261215000001_popups.sql =====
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

-- ===== supabase/migrations/20261216000001_popup_money.sql =====
-- Normal Shoes Ops: Pop-up cinema, Part 2 — ticket sales, costs per screening,
-- and invoicing venues for hired screenings. No buyer names or emails are kept:
-- only order references, dates, numbers of tickets and amounts.

-- New expense categories for pop-ups. (Added, not used in this script, so it
-- also runs inside a single transaction.)
alter type expense_category add value if not exists 'venue_hire';
alter type expense_category add value if not exists 'film_hire';
alter type expense_category add value if not exists 'advertising';
alter type expense_category add value if not exists 'ticketing_fees';

create type ticket_source as enum ('door','ticketsource','eventbrite','other');

-- ---------------------------------------------------------------------------
-- Ticket sales: one row per order (or a door-sales total).
-- ---------------------------------------------------------------------------
create table ticket_sales (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  event_id uuid not null references events(id) on delete cascade,
  source ticket_source not null default 'door',
  reference text,                                  -- the ticketing site's order number
  sold_on date not null,
  quantity integer not null check (quantity between 1 and 5000),
  gross_pence integer not null check (gross_pence >= 0),   -- what the buyers paid
  fees_pence integer not null default 0 check (fees_pence >= 0),  -- taken by the ticketing site
  refunded boolean not null default false,
  notes text,
  is_demo boolean not null default false,
  created_at timestamptz not null default now(),
  constraint sale_fees_within_gross check (fees_pence <= gross_pence)
);
create index on ticket_sales (event_id);
-- Importing the same export twice adds nothing.
create unique index ticket_sales_one_per_order on ticket_sales (owner_id, source, reference) where reference is not null;

-- Tickets can only be sold for a ticketed screening that has been confirmed
-- (so its film licence is in place). Refunds can still be recorded after a
-- cancellation.
create or replace function check_ticket_sale() returns trigger language plpgsql as $$
declare
  ev record;
begin
  select kind, status, owner_id into ev from events where id = new.event_id;
  if ev is null or ev.owner_id <> new.owner_id then
    raise exception 'Screening not found' using errcode = 'P0001';
  end if;
  if ev.kind <> 'ticketed' then
    raise exception 'ticket_rule: a hired screening is sold by the venue; invoice the venue instead' using errcode = 'P0001', hint = 'ticket_rule';
  end if;
  if ev.status = 'draft' then
    raise exception 'ticket_rule: tickets can''t be sold until the screening is confirmed' using errcode = 'P0001', hint = 'ticket_rule';
  end if;
  if ev.status = 'cancelled' and tg_op = 'INSERT' and not new.refunded then
    raise exception 'ticket_rule: this screening was cancelled; only refunds can be recorded' using errcode = 'P0001', hint = 'ticket_rule';
  end if;
  return new;
end $$;
create trigger ticket_sales_check before insert or update on ticket_sales
  for each row execute function check_ticket_sale();

-- A screening with ticket sales stays on record: it can be cancelled but not deleted.
create or replace function protect_sold_event() returns trigger language plpgsql as $$
begin
  if exists (select 1 from ticket_sales where event_id = old.id and not is_demo) and not old.is_demo then
    raise exception 'ticket_rule: this screening has ticket sales, so it stays on record' using errcode = 'P0001', hint = 'ticket_rule';
  end if;
  return old;
end $$;
create trigger events_protect_sold before delete on events
  for each row execute function protect_sold_event();

-- ---------------------------------------------------------------------------
-- Costs: an expense can belong to a screening.
-- ---------------------------------------------------------------------------
alter table expenses add column event_id uuid references events(id) on delete set null;
create index on expenses (event_id);

-- ---------------------------------------------------------------------------
-- Invoices can be for a venue (a hired screening) instead of a care home.
-- ---------------------------------------------------------------------------
alter table invoices alter column home_id drop not null;
alter table invoices add column venue_id uuid references venues(id) on delete restrict;
alter table invoices add constraint invoice_one_customer check ((home_id is null) <> (venue_id is null));
create index on invoices (venue_id);

alter table invoice_lines add column event_id uuid references events(id) on delete restrict;
alter table invoice_lines add constraint event_line_kind check (event_id is null or (kind = 'other' and booking_id is null and licence_id is null));
create index on invoice_lines (event_id);

create or replace function check_invoice_line() returns trigger language plpgsql as $$
declare
  inv record;
begin
  select status, home_id, venue_id, owner_id into inv from invoices
    where id = coalesce(new.invoice_id, old.invoice_id);
  if tg_op = 'DELETE' then
    if inv.status is not null and inv.status <> 'draft' then
      raise exception 'This invoice has been issued, so its lines can''t be changed. Void it and raise a new one.'
        using errcode = 'P0001', hint = 'invoice_rule';
    end if;
    if old.licence_id is not null then
      update licences set recharged_at = null where id = old.licence_id;
    end if;
    return old;
  end if;
  if inv.status <> 'draft' then
    raise exception 'This invoice has been issued, so its lines can''t be changed. Void it and raise a new one.'
      using errcode = 'P0001', hint = 'invoice_rule';
  end if;
  if new.booking_id is not null then
    if not exists (select 1 from bookings where id = new.booking_id and home_id = inv.home_id and status = 'completed') then
      raise exception 'Only completed visits at this home can be invoiced.' using errcode = 'P0001', hint = 'invoice_rule';
    end if;
    if exists (select 1 from invoice_lines l join invoices i on i.id = l.invoice_id
               where l.booking_id = new.booking_id and l.id <> new.id and i.status <> 'void') then
      raise exception 'That visit is already on another invoice.' using errcode = 'P0001', hint = 'invoice_rule';
    end if;
  end if;
  if new.licence_id is not null then
    if not exists (select 1 from licences where id = new.licence_id and home_id = inv.home_id and managed_by = 'normal_shoes') then
      raise exception 'Only a licence Normal Shoes arranged for this home can be recharged.' using errcode = 'P0001', hint = 'invoice_rule';
    end if;
    if exists (select 1 from invoice_lines l join invoices i on i.id = l.invoice_id
               where l.licence_id = new.licence_id and l.id <> new.id and i.status <> 'void') then
      raise exception 'That licence has already been recharged on another invoice.' using errcode = 'P0001', hint = 'invoice_rule';
    end if;
    update licences set recharged_at = coalesce(recharged_at, now()) where id = new.licence_id;
  end if;
  if new.event_id is not null then
    if not exists (select 1 from events where id = new.event_id and venue_id = inv.venue_id and kind = 'hired' and status = 'done') then
      raise exception 'Only a hired screening at this venue that has happened can be invoiced.' using errcode = 'P0001', hint = 'invoice_rule';
    end if;
    if exists (select 1 from invoice_lines l join invoices i on i.id = l.invoice_id
               where l.event_id = new.event_id and l.id <> new.id and i.status <> 'void') then
      raise exception 'That screening is already on another invoice.' using errcode = 'P0001', hint = 'invoice_rule';
    end if;
  end if;
  return new;
end $$;

create or replace function guard_invoice() returns trigger language plpgsql as $$
begin
  if tg_op = 'DELETE' then
    if old.status <> 'draft' and not old.is_demo then
      raise exception 'Issued invoices can''t be deleted (that would leave a gap in the numbers). Void it instead.'
        using errcode = 'P0001', hint = 'invoice_rule';
    end if;
    return old;
  end if;
  if old.status <> 'draft' and (
       new.number is distinct from old.number or new.issue_date is distinct from old.issue_date
       or new.due_date is distinct from old.due_date or new.home_id is distinct from old.home_id
       or new.venue_id is distinct from old.venue_id
       or new.bill_to_name is distinct from old.bill_to_name or new.bill_to_address is distinct from old.bill_to_address) then
    raise exception 'An issued invoice can''t be edited. Void it and raise a new one.' using errcode = 'P0001', hint = 'invoice_rule';
  end if;
  if new.status <> old.status and not (
       (old.status = 'draft' and new.status = 'issued' and current_setting('ops.issuing', true) = 'on')
    or (old.status = 'issued' and new.status in ('paid','void'))
    or (old.status = 'paid' and new.status in ('issued','void'))) then
    raise exception 'An invoice can''t go from % to %.', old.status, new.status using errcode = 'P0001', hint = 'invoice_rule';
  end if;
  if new.status = 'draft' and (new.home_id is distinct from old.home_id or new.venue_id is distinct from old.venue_id)
     and exists (select 1 from invoice_lines where invoice_id = new.id) then
    raise exception 'Remove the lines before moving a draft to another customer.' using errcode = 'P0001', hint = 'invoice_rule';
  end if;
  if new.status = 'void' and old.status <> 'void' then
    new.voided_at := now();
    update licences set recharged_at = null
      where id in (select licence_id from invoice_lines where invoice_id = new.id and licence_id is not null);
  end if;
  new.updated_at := now();
  return new;
end $$;

create or replace function issue_invoice(p_invoice uuid, p_issue_date date default null) returns text
language plpgsql security invoker as $$
declare
  inv record;
  n integer;
  v_number text;
  v_date date := coalesce(p_issue_date, (now() at time zone 'Europe/London')::date);
  v_name text;
  v_email text;
  v_address text;
begin
  select * into inv from invoices where id = p_invoice for update;
  if inv is null then raise exception 'Invoice not found' using errcode = 'P0001'; end if;
  if inv.status <> 'draft' then return inv.number; end if;   -- idempotent: already issued
  if not exists (select 1 from invoice_lines where invoice_id = p_invoice) then
    raise exception 'Add at least one line before issuing.' using errcode = 'P0001', hint = 'invoice_rule';
  end if;

  if inv.is_demo then
    select count(*) + 1 into n from invoices where owner_id = inv.owner_id and is_demo and number is not null;
    v_number := 'DEMO-' || lpad(n::text, 4, '0');
  else
    insert into invoice_counter (owner_id) values (auth.uid()) on conflict do nothing;
    update invoice_counter set last_number = last_number + 1 where owner_id = auth.uid()
      returning last_number into n;
    v_number := 'INV-' || lpad(n::text, 4, '0');
  end if;

  if inv.venue_id is not null then
    select name, email, concat_ws(', ', address_line1, address_line2, town, county, postcode)
      into v_name, v_email, v_address from venues where id = inv.venue_id;
  else
    select h.name, coalesce((select c.email from contacts c where c.home_id = h.id
                             order by c.is_billing desc, (c.email is null), c.created_at limit 1), h.email),
           concat_ws(', ', h.address_line1, h.address_line2, h.town, h.county, h.postcode)
      into v_name, v_email, v_address from homes h where h.id = inv.home_id;
  end if;

  perform set_config('ops.issuing', 'on', true);
  update invoices set
    status = 'issued', number = v_number, issue_date = v_date,
    due_date = v_date + inv.payment_terms_days,
    bill_to_name = coalesce(inv.bill_to_name, v_name),
    bill_to_email = coalesce(inv.bill_to_email, v_email),
    bill_to_address = coalesce(inv.bill_to_address, v_address)
  where id = p_invoice;
  perform set_config('ops.issuing', 'off', true);
  return v_number;
end $$;

-- A screening on a live invoice can't be cancelled, moved or reopened.
create or replace function protect_invoiced_event() returns trigger language plpgsql as $$
begin
  if exists (select 1 from invoice_lines l join invoices i on i.id = l.invoice_id
             where l.event_id = new.id and i.status <> 'void')
     and (new.status <> 'done' or new.event_date <> old.event_date or new.venue_id <> old.venue_id or new.kind <> old.kind) then
    raise exception 'This screening is on an invoice, so it can''t be changed. Void the invoice first.' using errcode = 'P0001', hint = 'invoice_rule';
  end if;
  return new;
end $$;
create trigger events_protect_invoiced before update on events
  for each row execute function protect_invoiced_event();

-- ---------------------------------------------------------------------------
-- RLS and grants
-- ---------------------------------------------------------------------------
alter table ticket_sales enable row level security;
alter table ticket_sales force row level security;
create policy owner_all on ticket_sales for all to authenticated
  using (owner_id = auth.uid()) with check (owner_id = auth.uid());
grant select, insert, update, delete on ticket_sales to authenticated;
revoke all on ticket_sales from anon;

