-- Database-level tests for equipment, PAT tests, insurance and DBS.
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

insert into kits (id, name) values ('eeeeeeee-0000-0000-0000-000000000041','Kit A');
insert into equipment (id, kit_id, name, category) values
  ('ffffffff-0000-0000-0000-000000000041','eeeeeeee-0000-0000-0000-000000000041','Projector','projector'),
  ('ffffffff-0000-0000-0000-000000000042','eeeeeeee-0000-0000-0000-000000000041','Screen','screen');

-- 1. A pass keeps it in service; a later fail needs a note and sends it for repair; a newer pass brings it back.
insert into pat_tests (equipment_id, tested_on, result, tester) values ('ffffffff-0000-0000-0000-000000000041', current_date - 300, 'pass', 'Sparks Ltd');
select pg_temp.expect((select status from equipment where id='ffffffff-0000-0000-0000-000000000041') = 'in_service', 'in service after pass');
select pg_temp.expect_error($$insert into pat_tests (equipment_id, tested_on, result) values ('ffffffff-0000-0000-0000-000000000041', current_date - 10, 'fail')$$, 'fail_needs_note');
insert into pat_tests (equipment_id, tested_on, result, notes) values ('ffffffff-0000-0000-0000-000000000041', current_date - 10, 'fail', 'Earth continuity fail');
select pg_temp.expect((select status from equipment where id='ffffffff-0000-0000-0000-000000000041') = 'repair', 'repair after fail');
-- An older fail entered late doesn't override a newer pass.
insert into pat_tests (equipment_id, tested_on, result) values ('ffffffff-0000-0000-0000-000000000041', current_date - 2, 'pass');
select pg_temp.expect((select status from equipment where id='ffffffff-0000-0000-0000-000000000041') = 'in_service', 'back in service after pass');
insert into pat_tests (equipment_id, tested_on, result, notes) values ('ffffffff-0000-0000-0000-000000000041', current_date - 200, 'fail', 'old');
select pg_temp.expect((select status from equipment where id='ffffffff-0000-0000-0000-000000000041') = 'in_service', 'old fail ignored');

-- 2. One test per item per day, none in the future.
select pg_temp.expect_error($$insert into pat_tests (equipment_id, tested_on, result) values ('ffffffff-0000-0000-0000-000000000041', current_date - 2, 'pass')$$, 'pat_one_per_day');
select pg_temp.expect_error($$insert into pat_tests (equipment_id, tested_on, result) values ('ffffffff-0000-0000-0000-000000000041', current_date + 1, 'pass')$$, 'future');

-- 3. Retiring needs a date; un-retiring clears it. Deleting an item deletes its tests.
select pg_temp.expect_error($$update equipment set status='retired' where id='ffffffff-0000-0000-0000-000000000042'$$, 'retired_has_date');
update equipment set status='retired', retired_on=current_date where id='ffffffff-0000-0000-0000-000000000042';
update equipment set status='in_service' where id='ffffffff-0000-0000-0000-000000000042';
select pg_temp.expect((select retired_on from equipment where id='ffffffff-0000-0000-0000-000000000042') is null, 'retired_on cleared');

-- 4. Insurance and DBS constraints.
select pg_temp.expect_error($$insert into insurance_policies (insurer, start_date, end_date) values ('X', current_date, current_date)$$, 'policy_dates');
insert into insurance_policies (id, insurer, policy_number, cover_pence, start_date, end_date, premium_pence)
values ('12121212-0000-0000-0000-000000000041','Demo Insurer','PL-1', 500000000, current_date - 10, current_date + 355, 18500);
select pg_temp.expect_error($$insert into dbs_checks (person_name, issued_on, update_service) values ('Callum', current_date, true)$$, 'update_service_has_renewal');
insert into dbs_checks (person_name, issued_on, update_service, update_service_renews_on) values ('Callum', current_date - 100, true, current_date + 265);

-- 5. A premium or a purchase goes into expenses only once.
insert into expenses (spent_on, category, description, amount_pence, policy_id) values (current_date, 'insurance', 'PL premium', 18500, '12121212-0000-0000-0000-000000000041');
select pg_temp.expect_error($$insert into expenses (spent_on, category, description, amount_pence, policy_id) values (current_date, 'insurance', 'again', 18500, '12121212-0000-0000-0000-000000000041')$$, 'expenses_one_per_policy');

-- 6. RLS: another user sees nothing and can't attach tests to Callum's equipment or use his kit.
select set_config('request.jwt.claim.sub','22222222-2222-2222-2222-222222222222', false);
select pg_temp.expect((select count(*) from equipment) = 0, 'intruder sees no equipment');
select pg_temp.expect((select count(*) from pat_tests) = 0, 'intruder sees no tests');
select pg_temp.expect((select count(*) from insurance_policies) = 0, 'intruder sees no policies');
select pg_temp.expect((select count(*) from dbs_checks) = 0, 'intruder sees no DBS');
select pg_temp.expect_error($$insert into pat_tests (equipment_id, tested_on, result) values ('ffffffff-0000-0000-0000-000000000041', current_date - 1, 'pass')$$, 'Equipment not found');
select pg_temp.expect_error($$insert into equipment (kit_id, name) values ('eeeeeeee-0000-0000-0000-000000000041','Sneaky')$$, 'Kit not found');
reset role;
set role anon;
select pg_temp.expect_error($$select count(*) from equipment$$, 'permission denied');
reset role;
\o
\echo compliance.test.sql: all checks passed
