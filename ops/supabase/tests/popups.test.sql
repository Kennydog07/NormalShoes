-- Database-level tests for pop-up cinema: the event checklist, one diary shared
-- with care-home bookings, and RLS.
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

insert into venues (id, name, capacity) values ('99999999-0000-0000-0000-000000000001','Village Hall', 80);
insert into films (id, title, year, certificate) values ('99999999-0000-0000-0000-0000000000f1','Pop-up Test Film', 1999, 'PG');

-- 1. A draft event is always allowed.
insert into events (id, venue_id, film_id, event_date, arrival_time, start_time, end_time, capacity, ticket_price_pence)
values ('99999999-0000-0000-0000-0000000000e1','99999999-0000-0000-0000-000000000001','99999999-0000-0000-0000-0000000000f1',
        '2028-06-10','18:00','19:30','22:30', 60, 800);

-- 2. Confirming with nothing in place names each missing item.
select pg_temp.expect_error($$update events set status='confirmed' where id='99999999-0000-0000-0000-0000000000e1'$$, 'No confirmed film licence');
select pg_temp.expect_error($$update events set status='confirmed' where id='99999999-0000-0000-0000-0000000000e1'$$, 'No venue agreement');
select pg_temp.expect_error($$update events set status='confirmed' where id='99999999-0000-0000-0000-0000000000e1'$$, 'premises licence');
select pg_temp.expect_error($$update events set status='confirmed' where id='99999999-0000-0000-0000-0000000000e1'$$, 'No age rating');
select pg_temp.expect_error($$update events set status='confirmed' where id='99999999-0000-0000-0000-0000000000e1'$$, 'No risk assessment');
select pg_temp.expect_error($$update events set status='confirmed' where id='99999999-0000-0000-0000-0000000000e1'$$, 'No public liability');
select pg_temp.expect(array_length(event_blockers('99999999-0000-0000-0000-0000000000e1'), 1) = 6, 'six blockers');

-- 3. Fill the checklist in, one item at a time.
update events set licence_status='applied', licence_reference='FB-1' where id='99999999-0000-0000-0000-0000000000e1';
select pg_temp.expect_error($$update events set status='confirmed' where id='99999999-0000-0000-0000-0000000000e1'$$, 'No confirmed film licence');
update events set licence_status='confirmed', agreement_terms='£50 hire, keys from the caretaker', age_rating='PG',
  permission='ten', ten_council='Adur & Worthing', ten_sent_on='2028-05-01' where id='99999999-0000-0000-0000-0000000000e1';
select pg_temp.expect_error($$update events set status='confirmed' where id='99999999-0000-0000-0000-0000000000e1'$$, 'not yet acknowledged');
update events set ten_accepted_on='2028-05-03' where id='99999999-0000-0000-0000-0000000000e1';
-- A risk assessment more than a year old doesn't count.
update venues set risk_assessed_on='2027-05-01' where id='99999999-0000-0000-0000-000000000001';
select pg_temp.expect_error($$update events set status='confirmed' where id='99999999-0000-0000-0000-0000000000e1'$$, 'No risk assessment');
update venues set risk_assessed_on='2028-05-20' where id='99999999-0000-0000-0000-000000000001';
insert into insurance_policies (kind, insurer, start_date, end_date) values ('public_liability','Pop Insurer','2028-01-01','2028-12-31');
update events set status='confirmed' where id='99999999-0000-0000-0000-0000000000e1';

-- 4. On sale only for ticketed events.
update events set status='on_sale' where id='99999999-0000-0000-0000-0000000000e1';
select pg_temp.expect_error($$update events set kind='hired' where id='99999999-0000-0000-0000-0000000000e1'$$, 'event_on_sale_ticketed');

-- 5. Edits to a live event are re-checked: too many tickets, or a TEN over 499.
select pg_temp.expect_error($$update events set capacity=90 where id='99999999-0000-0000-0000-0000000000e1'$$, 'More tickets than the venue holds');
-- A venue change that breaks a live event is refused.
select pg_temp.expect_error($$update venues set capacity=40 where id='99999999-0000-0000-0000-000000000001'$$, 'would break a confirmed event');
update venues set capacity=600 where id='99999999-0000-0000-0000-000000000001';
select pg_temp.expect_error($$update events set capacity=550 where id='99999999-0000-0000-0000-0000000000e1'$$, 'at most 499');
-- Switching to the venue's own licence needs that licence recorded.
select pg_temp.expect_error($$update events set permission='venue_licence' where id='99999999-0000-0000-0000-0000000000e1'$$, 'premises licence');
update venues set premises_licence_films=true where id='99999999-0000-0000-0000-000000000001';
update events set permission='venue_licence', capacity=550 where id='99999999-0000-0000-0000-0000000000e1';
update events set capacity=60 where id='99999999-0000-0000-0000-0000000000e1';

-- 6. One diary: a care-home booking can't overlap a pop-up, and the other way round.
insert into homes (id, name) values ('99999999-0000-0000-0000-0000000000a1','Diary Test Home');
select pg_temp.expect_error($$insert into bookings (home_id, booking_date, arrival_time, end_time) values ('99999999-0000-0000-0000-0000000000a1','2028-06-10','17:00','18:30')$$, 'diary_clash');
insert into bookings (id, home_id, booking_date, arrival_time, end_time)
  values ('99999999-0000-0000-0000-0000000000b1','99999999-0000-0000-0000-0000000000a1','2028-06-10','14:00','18:00');   -- ends as the get-in starts
select pg_temp.expect_error($$insert into events (venue_id, event_date, arrival_time, end_time) values ('99999999-0000-0000-0000-000000000001','2028-06-10','15:00','16:00')$$, 'diary_clash');
select pg_temp.expect_error($$update bookings set end_time='18:30' where id='99999999-0000-0000-0000-0000000000b1'$$, 'diary_clash');
-- Two pop-ups can't overlap either; a cancelled one doesn't count.
select pg_temp.expect_error($$insert into events (venue_id, event_date, arrival_time, end_time) values ('99999999-0000-0000-0000-000000000001','2028-06-10','21:00','23:00')$$, 'no_double_event');
update bookings set status='cancelled', cancelled_reason='test' where id='99999999-0000-0000-0000-0000000000b1';
insert into events (venue_id, event_date, arrival_time, end_time, status, cancelled_reason) values ('99999999-0000-0000-0000-000000000001','2028-06-10','15:00','16:00','cancelled','Rain');
insert into events (venue_id, event_date, arrival_time, end_time) values ('99999999-0000-0000-0000-000000000001','2028-06-10','15:00','16:00');
select pg_temp.expect_error($$update bookings set status='provisional' where id='99999999-0000-0000-0000-0000000000b1'$$, 'diary_clash');

-- 7. Cancelling needs a reason; a venue with events can't be deleted.
select pg_temp.expect_error($$update events set status='cancelled' where id='99999999-0000-0000-0000-0000000000e1'$$, 'event_cancel_reason');
select pg_temp.expect_error($$delete from venues where id='99999999-0000-0000-0000-000000000001'$$, 'foreign key');

-- 8. A screening that happened stays editable after later changes elsewhere.
update events set status='done' where id='99999999-0000-0000-0000-0000000000e1';
update venues set risk_assessed_on='2028-07-01' where id='99999999-0000-0000-0000-000000000001';
update events set notes='Full house' where id='99999999-0000-0000-0000-0000000000e1';

-- 9. RLS: another user sees nothing and can't use Callum's venue, film or kit.
select set_config('request.jwt.claim.sub','22222222-2222-2222-2222-222222222222', false);
select pg_temp.expect((select count(*) from venues) = 0, 'intruder sees no venues');
select pg_temp.expect((select count(*) from events) = 0, 'intruder sees no events');
select pg_temp.expect_error($$insert into events (venue_id, event_date, arrival_time, end_time) values ('99999999-0000-0000-0000-000000000001','2028-08-01','15:00','16:00')$$, 'Venue not found');
insert into venues (id, name) values ('99999999-0000-0000-0000-000000000002','Intruder Hall');
select pg_temp.expect_error($$insert into events (venue_id, film_id, event_date, arrival_time, end_time) values ('99999999-0000-0000-0000-000000000002','99999999-0000-0000-0000-0000000000f1','2028-08-01','15:00','16:00')$$, 'Film not found');
-- The intruder's own diary is separate: the same time as Callum's event is fine.
insert into events (venue_id, event_date, arrival_time, end_time) values ('99999999-0000-0000-0000-000000000002','2028-06-10','18:00','22:30');
reset role;
set role anon;
select pg_temp.expect_error($$select count(*) from events$$, 'permission denied');
reset role;
\o
\echo popups.test.sql: all checks passed
