-- Database-level tests for the booking rule, double booking and RLS.
-- Run with: npm run test:db
\set ON_ERROR_STOP on
\o /dev/null
insert into auth.users values ('11111111-1111-1111-1111-111111111111','callum@example.com'),
                              ('22222222-2222-2222-2222-222222222222','intruder@example.com');
set role authenticated;
select set_config('request.jwt.claim.sub','11111111-1111-1111-1111-111111111111', false);

insert into settings default values;
insert into homes (id, name) values ('aaaaaaaa-0000-0000-0000-000000000001','Seaview House');
insert into clients (id, home_id) values ('cccccccc-0000-0000-0000-000000000001','aaaaaaaa-0000-0000-0000-000000000001');

create or replace function pg_temp.expect_error(sql text, fragment text) returns void language plpgsql as $$
begin
  execute sql;
  raise exception 'EXPECTED ERROR containing "%" but statement succeeded: %', fragment, sql;
exception when others then
  if position(fragment in sqlerrm) = 0 then
    raise exception 'Expected error containing "%", got: %', fragment, sqlerrm;
  end if;
end $$;

-- 1. Provisional booking is always allowed.
insert into bookings (id, home_id, booking_date, arrival_time, end_time, status)
values ('bbbbbbbb-0000-0000-0000-000000000001','aaaaaaaa-0000-0000-0000-000000000001','2027-01-15','14:00','17:00','provisional');

-- 2. Confirming with nothing on file fails, naming both problems.
select pg_temp.expect_error($$update bookings set status='confirmed' where id='bbbbbbbb-0000-0000-0000-000000000001'$$, 'No signed contract');
select pg_temp.expect_error($$update bookings set status='confirmed' where id='bbbbbbbb-0000-0000-0000-000000000001'$$, 'No PVSL');

-- 3. Signed contract only: still blocked by licence.
insert into contracts (client_id, status, term_start, term_end, price_pence, payment_terms_days, cancellation_terms, signed_on)
values ('cccccccc-0000-0000-0000-000000000001','signed','2026-12-01','2027-11-30',14900,14,'x','2026-12-01');
select pg_temp.expect_error($$update bookings set status='confirmed' where id='bbbbbbbb-0000-0000-0000-000000000001'$$, 'No PVSL');

-- 4. Licence recorded but no copy on file: blocked.
insert into licences (id, home_id, holder_name, start_date, expiry_date)
values ('dddddddd-0000-0000-0000-000000000001','aaaaaaaa-0000-0000-0000-000000000001','Seaview House','2026-05-01','2027-04-30');
select pg_temp.expect_error($$update bookings set status='confirmed' where id='bbbbbbbb-0000-0000-0000-000000000001'$$, 'Licence copy not on file');

-- 5. Copy received: now confirms.
update licences set copy_received_on = '2026-05-02' where id = 'dddddddd-0000-0000-0000-000000000001';
update bookings set status='confirmed' where id='bbbbbbbb-0000-0000-0000-000000000001';

-- 6. Moving the confirmed booking past licence expiry is blocked.
select pg_temp.expect_error($$update bookings set booking_date='2027-05-10' where id='bbbbbbbb-0000-0000-0000-000000000001'$$, 'No PVSL');

-- 7. An MPLC licence only counts when flagged as equivalent.
update licences set type='MPLC', counts_as_pvsl=false where id='dddddddd-0000-0000-0000-000000000001';
select pg_temp.expect_error($$insert into bookings (home_id, booking_date, arrival_time, end_time, status) values ('aaaaaaaa-0000-0000-0000-000000000001','2027-02-01','14:00','16:00','confirmed')$$, 'No PVSL');
update licences set counts_as_pvsl=true where id='dddddddd-0000-0000-0000-000000000001';
insert into bookings (home_id, booking_date, arrival_time, end_time, status) values ('aaaaaaaa-0000-0000-0000-000000000001','2027-02-01','14:00','16:00','confirmed');

-- 8. No double booking: overlapping slot on same day fails, adjacent slot is fine,
--    cancelled bookings do not block.
select pg_temp.expect_error($$insert into bookings (home_id, booking_date, arrival_time, end_time) values ('aaaaaaaa-0000-0000-0000-000000000001','2027-01-15','16:30','18:00')$$, 'no_double_booking');
insert into bookings (home_id, booking_date, arrival_time, end_time) values ('aaaaaaaa-0000-0000-0000-000000000001','2027-01-15','17:00','18:00');
update bookings set status='cancelled' where booking_date='2027-01-15' and arrival_time='17:00';
insert into bookings (home_id, booking_date, arrival_time, end_time) values ('aaaaaaaa-0000-0000-0000-000000000001','2027-01-15','17:00','18:30');

-- 9. Free taster for a LEAD (no client, no contract): blocked by default, allowed with a PVSL
--    when the taster_requires_contract setting is switched off.
insert into homes (id, name) values ('aaaaaaaa-0000-0000-0000-000000000003','Hilltop Lodge');
insert into licences (home_id, holder_name, start_date, expiry_date, copy_received_on)
values ('aaaaaaaa-0000-0000-0000-000000000003','Hilltop Lodge','2026-05-01','2027-04-30','2026-05-01');
select pg_temp.expect_error($$insert into bookings (home_id, booking_date, arrival_time, end_time, type, status) values ('aaaaaaaa-0000-0000-0000-000000000003','2027-03-01','14:00','16:00','taster','confirmed')$$, 'No signed contract');
update settings set taster_requires_contract = false;
insert into bookings (home_id, booking_date, arrival_time, end_time, type, status) values ('aaaaaaaa-0000-0000-0000-000000000003','2027-03-01','14:00','16:00','taster','confirmed');
-- ...but a paid visit still needs the contract, and switching type re-checks.
select pg_temp.expect_error($$update bookings set type='paid' where home_id='aaaaaaaa-0000-0000-0000-000000000003'$$, 'No signed contract');
update settings set taster_requires_contract = true;

-- 10. Lead conversion keeps the home and creates one client at the default price.
insert into homes (id, name) values ('aaaaaaaa-0000-0000-0000-000000000002','Downs View');
insert into leads (id, home_id, stage) values ('eeeeeeee-0000-0000-0000-000000000001','aaaaaaaa-0000-0000-0000-000000000002','taster_done');
insert into activities (home_id, type, summary) values ('aaaaaaaa-0000-0000-0000-000000000002','call','Spoke to manager');
select convert_lead_to_client('eeeeeeee-0000-0000-0000-000000000001');
select convert_lead_to_client('eeeeeeee-0000-0000-0000-000000000001'); -- idempotent
do $$ begin
  if (select count(*) from clients where home_id='aaaaaaaa-0000-0000-0000-000000000002') <> 1 then raise exception 'expected one client'; end if;
  if (select price_pence from clients where home_id='aaaaaaaa-0000-0000-0000-000000000002') <> 14900 then raise exception 'expected default price'; end if;
  if (select stage from leads where id='eeeeeeee-0000-0000-0000-000000000001') <> 'won' then raise exception 'expected won'; end if;
  if (select count(*) from activities where home_id='aaaaaaaa-0000-0000-0000-000000000002') < 2 then raise exception 'history lost'; end if;
end $$;

-- 11. RLS: another signed-in user sees nothing and cannot write into Callum's data.
select set_config('request.jwt.claim.sub','22222222-2222-2222-2222-222222222222', false);
do $$ begin
  if (select count(*) from homes) <> 0 then raise exception 'RLS leak: homes visible'; end if;
  if (select count(*) from bookings) <> 0 then raise exception 'RLS leak: bookings visible'; end if;
end $$;
select pg_temp.expect_error($$insert into homes (owner_id, name) values ('11111111-1111-1111-1111-111111111111','Sneaky')$$, 'row-level security');
-- Anonymous (not signed in): no rows at all, and cannot insert.
reset role; set role anon;
select set_config('request.jwt.claim.sub','', false);
do $$ begin
  if (select count(*) from homes) <> 0 then raise exception 'RLS leak: anon sees homes'; end if;
end $$;
select pg_temp.expect_error($$insert into homes (name) values ('Anon')$$, 'row-level security');

\o
\echo 'ALL DATABASE TESTS PASSED'
