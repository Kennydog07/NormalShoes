-- Database-level tests for invoices, licence recharges, numbering and expenses.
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

-- A home with a signed contract, a Normal Shoes licence (recharge at cost) and two completed visits.
insert into homes (id, name, town, postcode) values ('aaaaaaaa-0000-0000-0000-000000000031','Invoice Home','Lewes','BN7 1AB');
insert into homes (id, name) values ('aaaaaaaa-0000-0000-0000-000000000032','Other Home');
insert into clients (id, home_id) values ('cccccccc-0000-0000-0000-000000000031','aaaaaaaa-0000-0000-0000-000000000031');
insert into contacts (home_id, name, email, is_billing) values ('aaaaaaaa-0000-0000-0000-000000000031','Accounts','accounts@example.com', true);
insert into contracts (client_id, status, term_start, term_end, price_pence, payment_terms_days, cancellation_terms, signed_on)
values ('cccccccc-0000-0000-0000-000000000031','signed', current_date - 400, current_date + 400, 14900, 14, 'x', current_date - 400);
insert into licences (id, home_id, holder_name, licence_number, start_date, expiry_date, copy_received_on, managed_by, amount_paid_pence, recharge)
values ('dddddddd-0000-0000-0000-000000000031','aaaaaaaa-0000-0000-0000-000000000031','Invoice Home','PVSL-9', current_date - 400, current_date + 400, current_date - 400, 'normal_shoes', 17600, 'at_cost');
insert into bookings (id, home_id, booking_date, arrival_time, end_time, status) values
  ('bbbbbbbb-0000-0000-0000-000000000031','aaaaaaaa-0000-0000-0000-000000000031', current_date - 20, '20:00','21:00','completed'),
  ('bbbbbbbb-0000-0000-0000-000000000032','aaaaaaaa-0000-0000-0000-000000000031', current_date - 13, '20:00','21:00','completed'),
  ('bbbbbbbb-0000-0000-0000-000000000033','aaaaaaaa-0000-0000-0000-000000000031', current_date + 30, '20:00','21:00','confirmed');

-- 1. A draft with two visits and the recharge. Total is kept in step.
insert into invoices (id, home_id, payment_terms_days) values ('99999999-0000-0000-0000-000000000001','aaaaaaaa-0000-0000-0000-000000000031', 14);
insert into invoice_lines (invoice_id, kind, booking_id, description, unit_pence) values
  ('99999999-0000-0000-0000-000000000001','visit','bbbbbbbb-0000-0000-0000-000000000031','Film afternoon', 14900),
  ('99999999-0000-0000-0000-000000000001','visit','bbbbbbbb-0000-0000-0000-000000000032','Film afternoon', 14900);
insert into invoice_lines (invoice_id, kind, licence_id, description, unit_pence)
  values ('99999999-0000-0000-0000-000000000001','licence_recharge','dddddddd-0000-0000-0000-000000000031','PVSL recharge', 17600);
select pg_temp.expect((select total_pence from invoices where id='99999999-0000-0000-0000-000000000001') = 47400, 'total 474.00');
select pg_temp.expect((select recharged_at from licences where id='dddddddd-0000-0000-0000-000000000031') is not null, 'licence marked recharged');

-- 2. Nothing billed twice; only completed visits at this home; only NS licences at this home.
insert into invoices (id, home_id) values ('99999999-0000-0000-0000-000000000002','aaaaaaaa-0000-0000-0000-000000000031');
select pg_temp.expect_error($$insert into invoice_lines (invoice_id, kind, booking_id, description, unit_pence) values ('99999999-0000-0000-0000-000000000002','visit','bbbbbbbb-0000-0000-0000-000000000031','x',1)$$, 'already on another invoice');
select pg_temp.expect_error($$insert into invoice_lines (invoice_id, kind, licence_id, description, unit_pence) values ('99999999-0000-0000-0000-000000000002','licence_recharge','dddddddd-0000-0000-0000-000000000031','x',1)$$, 'already been recharged');
select pg_temp.expect_error($$insert into invoice_lines (invoice_id, kind, booking_id, description, unit_pence) values ('99999999-0000-0000-0000-000000000002','visit','bbbbbbbb-0000-0000-0000-000000000033','x',1)$$, 'Only completed visits');
insert into invoices (id, home_id) values ('99999999-0000-0000-0000-000000000003','aaaaaaaa-0000-0000-0000-000000000032');
select pg_temp.expect_error($$insert into invoice_lines (invoice_id, kind, booking_id, description, unit_pence) values ('99999999-0000-0000-0000-000000000003','visit','bbbbbbbb-0000-0000-0000-000000000032','x',1)$$, 'Only completed visits');

-- 3. Status can't be forced to issued without issue_invoice; empty drafts can't be issued.
select pg_temp.expect_error($$update invoices set status='issued', number='INV-9999', issue_date=current_date, due_date=current_date where id='99999999-0000-0000-0000-000000000001'$$, 'can''t go from draft to issued');
select pg_temp.expect_error($$select issue_invoice('99999999-0000-0000-0000-000000000002')$$, 'at least one line');

-- 4. Issuing numbers from INV-0001 with the due date from the terms, snapshotting the billing contact.
select pg_temp.expect(issue_invoice('99999999-0000-0000-0000-000000000001', '2026-12-10') = 'INV-0001', 'first number');
select pg_temp.expect((select due_date from invoices where id='99999999-0000-0000-0000-000000000001') = '2026-12-24', 'due in 14 days');
select pg_temp.expect((select bill_to_email from invoices where id='99999999-0000-0000-0000-000000000001') = 'accounts@example.com', 'billing contact');
select pg_temp.expect((select bill_to_address from invoices where id='99999999-0000-0000-0000-000000000001') = 'Lewes, East Sussex, BN7 1AB', 'address snapshot');
-- Issuing again is harmless (same number).
select pg_temp.expect(issue_invoice('99999999-0000-0000-0000-000000000001') = 'INV-0001', 'idempotent issue');

-- 5. Issued invoices are locked: no line changes, no edits, no delete.
select pg_temp.expect_error($$insert into invoice_lines (invoice_id, description, unit_pence) values ('99999999-0000-0000-0000-000000000001','x',1)$$, 'has been issued');
select pg_temp.expect_error($$delete from invoice_lines where invoice_id='99999999-0000-0000-0000-000000000001'$$, 'has been issued');
select pg_temp.expect_error($$update invoices set due_date = due_date + 30 where id='99999999-0000-0000-0000-000000000001'$$, 'can''t be edited');
select pg_temp.expect_error($$delete from invoices where id='99999999-0000-0000-0000-000000000001'$$, 'can''t be deleted');
-- ...and the invoiced visits are pinned.
select pg_temp.expect_error($$update bookings set status='cancelled' where id='bbbbbbbb-0000-0000-0000-000000000031'$$, 'on an invoice');

-- 6. Deleting a draft leaves no gap: the next issued number is INV-0002.
insert into invoice_lines (invoice_id, description, unit_pence) values ('99999999-0000-0000-0000-000000000002','Extra screening', 5000);
delete from invoices where id = '99999999-0000-0000-0000-000000000003';
select pg_temp.expect(issue_invoice('99999999-0000-0000-0000-000000000002') = 'INV-0002', 'no gap after deleting a draft');

-- 7. Paid needs a date; paid can go back to issued.
select pg_temp.expect_error($$update invoices set status='paid' where id='99999999-0000-0000-0000-000000000002'$$, 'paid_has_date');
update invoices set status='paid', paid_on=current_date, paid_method='bank_transfer' where id='99999999-0000-0000-0000-000000000002';
update invoices set status='issued', paid_on=null, paid_method=null where id='99999999-0000-0000-0000-000000000002';

-- 8. Voiding needs a reason and frees the visits and the recharge to be billed again.
select pg_temp.expect_error($$update invoices set status='void' where id='99999999-0000-0000-0000-000000000001'$$, 'void_has_reason');
update invoices set status='void', void_reason='Wrong price' where id='99999999-0000-0000-0000-000000000001';
select pg_temp.expect((select recharged_at from licences where id='dddddddd-0000-0000-0000-000000000031') is null, 'void frees recharge');
insert into invoices (id, home_id) values ('99999999-0000-0000-0000-000000000004','aaaaaaaa-0000-0000-0000-000000000031');
insert into invoice_lines (invoice_id, kind, booking_id, description, unit_pence) values ('99999999-0000-0000-0000-000000000004','visit','bbbbbbbb-0000-0000-0000-000000000031','Film afternoon', 13900);
insert into invoice_lines (invoice_id, kind, licence_id, description, unit_pence) values ('99999999-0000-0000-0000-000000000004','licence_recharge','dddddddd-0000-0000-0000-000000000031','PVSL recharge', 17600);
-- Removing the recharge line from a draft frees it again.
delete from invoice_lines where invoice_id='99999999-0000-0000-0000-000000000004' and kind='licence_recharge';
select pg_temp.expect((select recharged_at from licences where id='dddddddd-0000-0000-0000-000000000031') is null, 'removing line frees recharge');
-- Voided invoices keep their number.
select pg_temp.expect((select number from invoices where id='99999999-0000-0000-0000-000000000001') = 'INV-0001', 'void keeps number');

-- 9. Expenses: one mileage claim per visit, one expense per licence; mileage needs miles.
insert into expenses (spent_on, category, description, amount_pence, booking_id, miles) values (current_date - 20, 'mileage', 'Mileage', 2070, 'bbbbbbbb-0000-0000-0000-000000000031', 46);
select pg_temp.expect_error($$insert into expenses (spent_on, category, description, amount_pence, booking_id, miles) values (current_date, 'mileage', 'Mileage', 1, 'bbbbbbbb-0000-0000-0000-000000000031', 1)$$, 'expenses_one_mileage_per_visit');
select pg_temp.expect_error($$insert into expenses (spent_on, category, description, amount_pence) values (current_date, 'mileage', 'No miles', 100)$$, 'mileage_has_miles');
insert into expenses (spent_on, category, description, amount_pence, licence_id) values (current_date, 'licence', 'PVSL for Invoice Home', 17600, 'dddddddd-0000-0000-0000-000000000031');
select pg_temp.expect_error($$insert into expenses (spent_on, category, description, amount_pence, licence_id) values (current_date, 'licence', 'again', 17600, 'dddddddd-0000-0000-0000-000000000031')$$, 'expenses_one_per_licence');

-- 10. RLS: another user sees and numbers nothing of Callum's; their own numbering starts at INV-0001.
select set_config('request.jwt.claim.sub','22222222-2222-2222-2222-222222222222', false);
select pg_temp.expect((select count(*) from invoices) = 0, 'intruder sees no invoices');
select pg_temp.expect((select count(*) from invoice_lines) = 0, 'intruder sees no lines');
select pg_temp.expect((select count(*) from expenses) = 0, 'intruder sees no expenses');
select pg_temp.expect((select count(*) from invoice_counter) = 0, 'intruder sees no counter');
select pg_temp.expect_error($$select issue_invoice('99999999-0000-0000-0000-000000000004')$$, 'Invoice not found');
insert into homes (id, name) values ('aaaaaaaa-0000-0000-0000-000000000039','Intruder Home');
insert into invoices (id, home_id) values ('99999999-0000-0000-0000-000000000009','aaaaaaaa-0000-0000-0000-000000000039');
insert into invoice_lines (invoice_id, description, unit_pence) values ('99999999-0000-0000-0000-000000000009','x', 100);
select pg_temp.expect(issue_invoice('99999999-0000-0000-0000-000000000009') = 'INV-0001', 'own numbering per owner');
reset role;

\o
\echo 'invoices.test.sql: all checks passed'
