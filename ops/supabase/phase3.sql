-- Normal Shoes Ops: Phase 3 upgrade (invoices, licence recharges, expenses).
-- For a project that already has Phases 1 and 2. Paste into Supabase -> SQL Editor -> New query, then Run. Run it once.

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
