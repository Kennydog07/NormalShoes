-- Care Home Cinema Club: lead import upgrade (contact route, website, CQC details on care homes).
-- For a project that already has Phases 1 to 4. Paste into Supabase -> SQL Editor -> New query, then Run. Run it once.

-- Lead import: extra care-home details from the CQC list, and how each home may be contacted.
-- contact_route: 'any' = phone or email; 'phone_only' = phone or letter only (sole trader or
-- partnership, so no marketing emails under PECR); 'check_first' = check before emailing
-- (charity, council, dissolved or striking-off company).

create type contact_route as enum ('any','phone_only','check_first');

alter table homes
  add column contact_route contact_route not null default 'any',
  add column website text,
  add column care_type text,
  add column cqc_rating text,
  add column cqc_location_id text;

-- One home per CQC location per owner, so importing the same list twice adds nothing.
create unique index homes_one_per_cqc_location on homes (owner_id, cqc_location_id)
  where cqc_location_id is not null;
