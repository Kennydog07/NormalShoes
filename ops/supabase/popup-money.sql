-- Care Home Cinema Club: pop-up cinema Part 2 upgrade (ticket sales, costs per screening, invoicing venues).
-- For a project that already has pop-up cinema Part 1 (popups.sql). Paste into Supabase -> SQL Editor -> New query, then Run. Run it once.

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
