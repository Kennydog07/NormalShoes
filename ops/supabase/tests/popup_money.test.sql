-- Database-level tests for pop-up money: ticket sales, costs, invoicing venues,
-- and several engagements on one day.
\set ON_ERROR_STOP on
\o /dev/null
reset role;
insert into auth.users values ('11111111-1111-1111-1111-111111111111','callum@example.com'),
                              ('22222222-2222-2222-2222-222222222222','intruder@example.com')
  on conflict do nothing;
set role authenticated;
select set_config('request.jwt.claim.sub','11111111-1111-1111-1111-111111111111', false);

create or replace function pg_temp.expect_error(sql text, fragment text) returns void language plpgsql as $$
begin
  execute sql;
  raise exception 'EXPECTED ERROR containing "%" but statement succeeded: %', fragment, sql;
exception when others then
  if position(fragment in sqlerrm) = 0 then
    raise exception 'Expected error containing "%", got: %', fragment, sqlerrm;
  end if;
end $$;
create or replace function pg_temp.expect(cond boolean, what text) returns void language plpgsql as $$
begin if not coalesce(cond, false) then raise exception 'FAILED: %', what; end if; end $$;

insert into settings default values on conflict do nothing;
insert into venues (id, name, capacity, premises_licence_films, risk_assessed_on, email, town)
  values ('88888888-0000-0000-0000-000000000001','The Crown', 60, true, '2029-01-10', 'landlord@crown.example', 'Lewes');
insert into films (id, title, year, certificate) values ('88888888-0000-0000-0000-0000000000f1','Money Test Film', 2001, 'PG');
insert into insurance_policies (kind, insurer, start_date, end_date) values ('public_liability','Money Insurer','2029-01-01','2029-12-31');

-- 1. Two care-home visits and an evening pub screening on the same day all fit.
insert into homes (id, name) values ('88888888-0000-0000-0000-0000000000a1','Morning Home'),('88888888-0000-0000-0000-0000000000a2','Afternoon Home');
insert into bookings (home_id, booking_date, arrival_time, end_time) values
  ('88888888-0000-0000-0000-0000000000a1','2029-03-10','10:00','12:30'),
  ('88888888-0000-0000-0000-0000000000a2','2029-03-10','14:00','16:30');
insert into events (id, venue_id, film_id, event_date, arrival_time, start_time, end_time, capacity, ticket_price_pence, age_rating,
                    licence_status, licence_reference, agreement_terms)
values ('88888888-0000-0000-0000-0000000000e1','88888888-0000-0000-0000-000000000001','88888888-0000-0000-0000-0000000000f1',
        '2029-03-10','18:00','19:30','22:30', 50, 700, 'PG', 'confirmed', 'FB-9', 'Free room, we buy a round');
select pg_temp.expect((select count(*) from bookings where booking_date = '2029-03-10') = 2, 'two visits');

-- 2. No ticket sales on a draft; fine once confirmed.
select pg_temp.expect_error($$insert into ticket_sales (event_id, sold_on, quantity, gross_pence) values ('88888888-0000-0000-0000-0000000000e1','2029-02-01',2,1400)$$, 'until the screening is confirmed');
update events set status = 'on_sale' where id = '88888888-0000-0000-0000-0000000000e1';
insert into ticket_sales (event_id, source, reference, sold_on, quantity, gross_pence, fees_pence)
  values ('88888888-0000-0000-0000-0000000000e1','ticketsource','TS-1','2029-02-01',2,1400,98);
-- The same order can't be imported twice.
select pg_temp.expect_error($$insert into ticket_sales (event_id, source, reference, sold_on, quantity, gross_pence) values ('88888888-0000-0000-0000-0000000000e1','ticketsource','TS-1','2029-02-02',1,700)$$, 'ticket_sales_one_per_order');
select pg_temp.expect_error($$insert into ticket_sales (event_id, sold_on, quantity, gross_pence, fees_pence) values ('88888888-0000-0000-0000-0000000000e1','2029-02-02',1,700,800)$$, 'sale_fees_within_gross');
insert into ticket_sales (event_id, sold_on, quantity, gross_pence) values ('88888888-0000-0000-0000-0000000000e1','2029-03-10',5,3500);

-- 3. A screening with sales can't be deleted; cancelling allows refunds only.
select pg_temp.expect_error($$delete from events where id='88888888-0000-0000-0000-0000000000e1'$$, 'has ticket sales');
update events set status='cancelled', cancelled_reason='Flood' where id='88888888-0000-0000-0000-0000000000e1';
select pg_temp.expect_error($$insert into ticket_sales (event_id, sold_on, quantity, gross_pence) values ('88888888-0000-0000-0000-0000000000e1','2029-03-09',1,700)$$, 'only refunds');
update ticket_sales set refunded = true where event_id = '88888888-0000-0000-0000-0000000000e1';
update events set status='on_sale' where id='88888888-0000-0000-0000-0000000000e1';

-- 4. Expenses can belong to a screening.
insert into expenses (spent_on, category, description, amount_pence, event_id)
  values ('2029-03-11','advertising','Posters',1200,'88888888-0000-0000-0000-0000000000e1');
select pg_temp.expect((select count(*) from expenses where event_id='88888888-0000-0000-0000-0000000000e1') = 1, 'expense linked');

-- 5. A hired screening: no ticket sales; invoice the venue once it has happened.
insert into events (id, venue_id, film_id, event_date, arrival_time, end_time, kind, hire_fee_pence, capacity, age_rating,
                    licence_status, licence_reference, agreement_terms, status)
values ('88888888-0000-0000-0000-0000000000e2','88888888-0000-0000-0000-000000000001','88888888-0000-0000-0000-0000000000f1',
        '2029-04-14','18:00','22:30','hired', 30000, 50, 'PG', 'confirmed', 'FB-10', '£300 flat', 'confirmed');
select pg_temp.expect_error($$insert into ticket_sales (event_id, sold_on, quantity, gross_pence) values ('88888888-0000-0000-0000-0000000000e2','2029-04-01',1,700)$$, 'invoice the venue');
-- An invoice has one customer: a home or a venue.
select pg_temp.expect_error($$insert into invoices (home_id, venue_id) values ('88888888-0000-0000-0000-0000000000a1','88888888-0000-0000-0000-000000000001')$$, 'invoice_one_customer');
select pg_temp.expect_error($$insert into invoices (payment_terms_days) values (14)$$, 'invoice_one_customer');
insert into invoices (id, venue_id) values ('88888888-0000-0000-0000-0000000000c1','88888888-0000-0000-0000-000000000001');
-- Not until it has happened.
select pg_temp.expect_error($$insert into invoice_lines (invoice_id, event_id, description, unit_pence) values ('88888888-0000-0000-0000-0000000000c1','88888888-0000-0000-0000-0000000000e2','Screening',30000)$$, 'has happened');
update events set status='done' where id='88888888-0000-0000-0000-0000000000e2';
insert into invoice_lines (invoice_id, event_id, description, unit_pence) values ('88888888-0000-0000-0000-0000000000c1','88888888-0000-0000-0000-0000000000e2','Screening',30000);
-- The ticketed one can't be billed to the venue.
select pg_temp.expect_error($$insert into invoice_lines (invoice_id, event_id, description, unit_pence) values ('88888888-0000-0000-0000-0000000000c1','88888888-0000-0000-0000-0000000000e1','Other',100)$$, 'has happened');
select issue_invoice('88888888-0000-0000-0000-0000000000c1', '2029-04-15');
select pg_temp.expect((select bill_to_name = 'The Crown' and bill_to_email = 'landlord@crown.example' and bill_to_address = 'Lewes' and total_pence = 30000
                       from invoices where id='88888888-0000-0000-0000-0000000000c1'), 'venue snapshot on issue');
-- Billed twice? No. Changed after billing? No.
insert into invoices (id, venue_id) values ('88888888-0000-0000-0000-0000000000c2','88888888-0000-0000-0000-000000000001');
select pg_temp.expect_error($$insert into invoice_lines (invoice_id, event_id, description, unit_pence) values ('88888888-0000-0000-0000-0000000000c2','88888888-0000-0000-0000-0000000000e2','Again',30000)$$, 'already on another invoice');
select pg_temp.expect_error($$update events set event_date='2029-04-15' where id='88888888-0000-0000-0000-0000000000e2'$$, 'on an invoice');
select pg_temp.expect_error($$update invoices set venue_id=null, home_id='88888888-0000-0000-0000-0000000000a1' where id='88888888-0000-0000-0000-0000000000c1'$$, 'can''t be edited');
-- Voiding frees it.
update invoices set status='void', void_reason='test' where id='88888888-0000-0000-0000-0000000000c1';
insert into invoice_lines (invoice_id, event_id, description, unit_pence) values ('88888888-0000-0000-0000-0000000000c2','88888888-0000-0000-0000-0000000000e2','Again',30000);
-- Care-home invoices still work as before.
insert into clients (home_id) values ('88888888-0000-0000-0000-0000000000a1');
insert into invoices (id, home_id) values ('88888888-0000-0000-0000-0000000000c3','88888888-0000-0000-0000-0000000000a1');
insert into invoice_lines (invoice_id, description, unit_pence) values ('88888888-0000-0000-0000-0000000000c3','Extra',5000);
select issue_invoice('88888888-0000-0000-0000-0000000000c3');
select pg_temp.expect((select bill_to_name from invoices where id='88888888-0000-0000-0000-0000000000c3') = 'Morning Home', 'home snapshot');

-- 6. RLS: another user sees no sales and can't add one to Callum's screening.
select set_config('request.jwt.claim.sub','22222222-2222-2222-2222-222222222222', false);
select pg_temp.expect((select count(*) from ticket_sales) = 0, 'intruder sees no sales');
select pg_temp.expect_error($$insert into ticket_sales (event_id, sold_on, quantity, gross_pence) values ('88888888-0000-0000-0000-0000000000e1','2029-02-01',1,700)$$, 'Screening not found');
reset role;
set role anon;
select pg_temp.expect_error($$select count(*) from ticket_sales$$, 'permission denied');
reset role;
\o
\echo popup_money.test.sql: all checks passed
