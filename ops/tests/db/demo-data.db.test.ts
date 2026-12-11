// Runs only via `npm run test:db` (needs DATABASE_URL to a migrated test database).
import { Client } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import { clearDemoData, loadDemoData } from '@/lib/demo';
import { fakeSupabase } from './pg-supabase';

const url = process.env.DATABASE_URL;
const USER = '33333333-3333-3333-3333-333333333333';

describe.skipIf(!url)('demo data against the real schema', () => {
  const pg = new Client({ connectionString: url });
  const sb = () => fakeSupabase(pg) as unknown as SupabaseClient;
  const count = async (sql: string) => Number((await pg.query(sql)).rows[0].n);

  beforeAll(async () => {
    await pg.connect();
    await pg.query(`insert into auth.users values ($1, 'demo@example.com') on conflict do nothing`, [USER]);
    await pg.query(`set role authenticated`);
    await pg.query(`select set_config('request.jwt.claim.sub', $1, false)`, [USER]);
    await pg.query(`insert into settings default values on conflict do nothing`);
    await pg.query(`insert into homes (name) values ('Callum''s own real home')`);
  });
  afterAll(async () => { await pg.end(); });

  it('loads without breaking any constraint, trigger or the booking rule', async () => {
    await loadDemoData(sb());
    expect(await count(`select count(*) n from clients where is_demo`)).toBe(3);
    expect(await count(`select count(*) n from leads where is_demo`)).toBe(6);
    expect(await count(`select count(distinct stage) n from leads where is_demo`)).toBe(6);
    expect(await count(`select count(*) n from licences where is_demo and managed_by = 'normal_shoes'`)).toBe(1);
    expect(await count(`select count(*) n from bookings where is_demo`)).toBeGreaterThanOrEqual(10);
    expect(await count(`select count(*) n from bookings where is_demo and status = 'confirmed'`)).toBeGreaterThan(0);
    expect(await count(`select count(*) n from bookings where is_demo and status = 'completed'`)).toBeGreaterThan(0);
    expect(await count(`select count(*) n from bookings where is_demo and status = 'provisional'`)).toBeGreaterThan(0);
    expect(await count(`select count(*) n from studios`)).toBe(14);
    expect(await count(`select count(*) n from films where is_demo`)).toBe(7);
    expect(await count(`select count(*) n from visits where is_demo`)).toBeGreaterThanOrEqual(3);
    expect(await count(`select count(*) n from visit_films`)).toBeGreaterThanOrEqual(3);
    // The most recent past visit is deliberately left unlogged.
    expect(await count(`select count(*) n from bookings b where is_demo and status = 'completed' and not exists (select 1 from visits v where v.booking_id = b.id)`)).toBe(1);
    // Money: one overdue (with the licence recharge) and one paid, numbered in the demo series.
    expect((await pg.query(`select string_agg(number || ':' || status, ',' order by number) s from invoices`)).rows[0].s).toBe('DEMO-0001:issued,DEMO-0002:paid');
    expect(await count(`select count(*) n from invoice_counter where last_number > 0`)).toBe(0);
    expect(await count(`select count(*) n from licences where recharged_at is not null`)).toBe(1);
    expect(await count(`select total_pence n from invoices where number = 'DEMO-0001'`)).toBe(13900 + 17600);
    expect(await count(`select count(*) n from expenses where is_demo`)).toBe(6);
    // Equipment: the failed extension reel went in for repair by itself.
    expect(await count(`select count(*) n from equipment where is_demo`)).toBe(6);
    expect((await pg.query(`select status from equipment where name = '4-way extension reel'`)).rows[0].status).toBe('repair');
    expect(await count(`select count(*) n from insurance_policies where is_demo`)).toBe(2);
    expect(await count(`select count(*) n from expenses where policy_id is not null`)).toBe(1);
    expect(await count(`select count(*) n from dbs_checks where is_demo`)).toBe(1);
    // Pop-ups: a hired screening done and waiting to be invoiced; one confirmed; one draft waiting on its licence and TEN.
    expect(await count(`select count(*) n from venues where is_demo`)).toBe(2);
    expect((await pg.query(`select string_agg(status::text, ',' order by event_date) s from events where is_demo`)).rows[0].s).toBe('done,confirmed,draft');
    expect(await count(`select count(*) n from events e where is_demo and status = 'draft' and array_length(event_blockers(e.id), 1) > 0`)).toBe(1);
    // Early ticket sales for the confirmed one: 14 sold, 1 refunded, no buyer details; posters linked as a cost.
    expect(await count(`select sum(quantity) n from ticket_sales where not refunded`)).toBe(14);
    expect(await count(`select count(*) n from ticket_sales where refunded`)).toBe(1);
    expect(await count(`select count(*) n from expenses where event_id is not null`)).toBe(1);
  });

  it('Downsview Court bookings cannot be confirmed (contract unsigned, no licence copy)', async () => {
    const r = await pg.query(`select b.id from bookings b join homes h on h.id = b.home_id where h.name = 'Downsview Court' and b.status = 'provisional' limit 1`);
    await expect(pg.query(`update bookings set status = 'confirmed' where id = $1`, [r.rows[0].id])).rejects.toThrow(/No signed contract.*Licence copy not on file/);
  });

  it('the backup zip has every table, with every row', async () => {
    const { buildBackup, BACKUP_TABLES } = await import('@/lib/backup');
    const { unzipSync, strFromU8 } = await import('fflate');
    const { zip, counts } = await buildBackup(sb(), new Date('2026-12-11T12:00:00Z'));
    const files = unzipSync(zip);
    expect(Object.keys(files).sort()).toEqual([...BACKUP_TABLES.map((t) => `${t}.csv`), 'README.txt'].sort());
    expect(counts.homes).toBe(await count(`select count(*) n from homes`));
    expect(counts.invoices).toBe(await count(`select count(*) n from invoices`));
    const homes = strFromU8(files['homes.csv']).replace(/^\uFEFF/, '').trim().split('\r\n');
    expect(homes[0].split(',')).toContain('contact_route');
    expect(homes).toHaveLength(counts.homes + 1);
    expect(strFromU8(files['README.txt'])).toContain(`homes: ${counts.homes}`);
  });

  it('clearing removes only demo records', async () => {
    await clearDemoData(sb());
    expect(await count(`select count(*) n from homes where is_demo`)).toBe(0);
    expect(await count(`select count(*) n from bookings`)).toBe(0);
    expect(await count(`select count(*) n from kits where is_demo`)).toBe(0);
    expect(await count(`select count(*) n from homes where name = 'Callum''s own real home'`)).toBe(1);
    expect(await count(`select count(*) n from films where is_demo`)).toBe(0);
    expect(await count(`select count(*) n from visits`)).toBe(0);
    expect(await count(`select count(*) n from studios`)).toBe(14); // studios are Callum's, not demo
    expect(await count(`select count(*) n from invoices`)).toBe(0);
    expect(await count(`select count(*) n from expenses`)).toBe(0);
    for (const t of ['equipment', 'pat_tests', 'insurance_policies', 'dbs_checks', 'venues', 'events', 'ticket_sales']) expect(await count(`select count(*) n from ${t}`)).toBe(0);
  });
});
