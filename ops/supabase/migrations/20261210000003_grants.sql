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
