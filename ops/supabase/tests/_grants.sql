-- Supabase grants table privileges to "anon" and "authenticated" by default; mimic
-- that so the tests prove RLS (not missing grants) is what keeps data private.
grant usage on schema public to authenticated, anon;
grant all on all tables in schema public to authenticated, anon;
