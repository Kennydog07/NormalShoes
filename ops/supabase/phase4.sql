-- Normal Shoes Ops: Phase 4 upgrade (equipment, PAT testing, insurance, DBS).
-- For a project that already has Phases 1 to 3. Paste into Supabase -> SQL Editor -> New query, then Run. Run it once.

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
