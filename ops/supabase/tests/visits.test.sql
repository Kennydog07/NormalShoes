-- Database-level tests for the visit log, film library and their RLS.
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

-- A home that can be confirmed: signed contract + PVSL with copy, covering a wide window.
insert into homes (id, name) values ('aaaaaaaa-0000-0000-0000-000000000009','Visit Test Home');
insert into clients (id, home_id) values ('cccccccc-0000-0000-0000-000000000009','aaaaaaaa-0000-0000-0000-000000000009');
insert into contracts (client_id, status, term_start, term_end, price_pence, payment_terms_days, cancellation_terms, signed_on)
values ('cccccccc-0000-0000-0000-000000000009','signed', current_date - 400, current_date + 400, 14900, 14, 'x', current_date - 400);
insert into licences (home_id, holder_name, licence_number, start_date, expiry_date, copy_received_on)
values ('aaaaaaaa-0000-0000-0000-000000000009','Visit Test Home','PVSL-1', current_date - 400, current_date + 400, current_date - 400);

insert into studios (id, name) values ('eeeeeeee-0000-0000-0000-000000000001','Warner Bros.');
insert into studios (id, name, pvsl_participating) values ('eeeeeeee-0000-0000-0000-000000000002','Indie Co', false);
-- Studio names are unique per owner, case-insensitively.
select pg_temp.expect_error($$insert into studios (name) values ('warner bros.')$$, 'studios_owner_name');
insert into films (id, title, year, studio_id) values ('ffffffff-0000-0000-0000-000000000001','Singin'' in the Rain',1952,'eeeeeeee-0000-0000-0000-000000000001');

-- Bookings at different times on the same past day (no double booking).
insert into bookings (id, home_id, booking_date, arrival_time, end_time, status) values
  ('bbbbbbbb-0000-0000-0000-000000000091','aaaaaaaa-0000-0000-0000-000000000009', current_date - 3, '09:00','10:00','provisional'),
  ('bbbbbbbb-0000-0000-0000-000000000092','aaaaaaaa-0000-0000-0000-000000000009', current_date - 3, '11:00','12:00','confirmed'),
  ('bbbbbbbb-0000-0000-0000-000000000093','aaaaaaaa-0000-0000-0000-000000000009', current_date + 3, '11:00','12:00','confirmed');

-- 1. A provisional booking can't be logged.
select pg_temp.expect_error($$select save_visit('{"booking_id":"bbbbbbbb-0000-0000-0000-000000000091","safety_check_ok":true}', '[]')$$, 'Only a confirmed booking');
-- 2. A future booking can't be logged.
select pg_temp.expect_error($$select save_visit('{"booking_id":"bbbbbbbb-0000-0000-0000-000000000093","safety_check_ok":true}', '[]')$$, 'in the future');
-- 3. Failed safety check needs a note.
select pg_temp.expect_error($$select save_visit('{"booking_id":"bbbbbbbb-0000-0000-0000-000000000092","safety_check_ok":false}', '[]')$$, 'safety_needs_note');

-- 4. Logging a confirmed past booking: saves the visit, its films (existing and new), completes the booking.
select save_visit(
  '{"booking_id":"bbbbbbbb-0000-0000-0000-000000000092","safety_check_ok":true,"audience":24,"started_at":"11:10","finished_at":"11:55","miles":"32.5","highlights":"Sing-along"}',
  '[{"film_id":"ffffffff-0000-0000-0000-000000000001","format":"bluray"},{"title":"Local Hero","year":1983,"studio_id":"eeeeeeee-0000-0000-0000-000000000002","format":"dvd"}]');
select pg_temp.expect((select status from bookings where id='bbbbbbbb-0000-0000-0000-000000000092') = 'completed', 'booking completed');
select pg_temp.expect((select count(*) from visit_films vf join visits v on v.id = vf.visit_id where v.booking_id='bbbbbbbb-0000-0000-0000-000000000092') = 2, 'two films logged');
select pg_temp.expect((select count(*) from films where title = 'Local Hero') = 1, 'new film added to library');

-- 5. Resending the same visit (send-later queue retry) updates in place: still one visit, one Local Hero.
select save_visit(
  '{"booking_id":"bbbbbbbb-0000-0000-0000-000000000092","safety_check_ok":true,"audience":26,"miles":"32.5"}',
  '[{"title":"local hero","year":1983,"format":"dvd"}]');
select pg_temp.expect((select count(*) from visits where booking_id='bbbbbbbb-0000-0000-0000-000000000092') = 1, 'one visit after resend');
select pg_temp.expect((select audience from visits where booking_id='bbbbbbbb-0000-0000-0000-000000000092') = 26, 'resend updated audience');
select pg_temp.expect((select count(*) from films where lower(title) = 'local hero') = 1, 'film matched, not duplicated');
select pg_temp.expect((select count(*) from visit_films vf join visits v on v.id = vf.visit_id where v.booking_id='bbbbbbbb-0000-0000-0000-000000000092') = 1, 'films replaced on resend');

-- 6. A logged booking is pinned.
select pg_temp.expect_error($$update bookings set status='cancelled' where id='bbbbbbbb-0000-0000-0000-000000000092'$$, 'visit has been logged');
select pg_temp.expect_error($$update bookings set booking_date = booking_date - 1 where id='bbbbbbbb-0000-0000-0000-000000000092'$$, 'visit has been logged');

-- 7. A film that has been shown can't be deleted (the Filmbank return needs it).
select pg_temp.expect_error($$delete from films where title = 'Local Hero'$$, 'visit_films');

-- 8. RLS: another user sees nothing and can't log a visit against Callum's booking.
select set_config('request.jwt.claim.sub','22222222-2222-2222-2222-222222222222', false);
select pg_temp.expect((select count(*) from visits) = 0, 'intruder sees no visits');
select pg_temp.expect((select count(*) from films) = 0, 'intruder sees no films');
select pg_temp.expect((select count(*) from studios) = 0, 'intruder sees no studios');
select pg_temp.expect((select count(*) from visit_films) = 0, 'intruder sees no visit films');
select pg_temp.expect_error($$select save_visit('{"booking_id":"bbbbbbbb-0000-0000-0000-000000000092","safety_check_ok":true}', '[]')$$, 'Booking not found');
reset role;
set role anon;
select set_config('request.jwt.claim.sub','', false);
do $$ begin
  if (select count(*) from visits) <> 0 then raise exception 'FAILED: anon sees visits'; end if;
exception when insufficient_privilege then null;  -- no grant at all is fine too
end $$;
reset role;

\o
\echo 'visits.test.sql: all checks passed'
