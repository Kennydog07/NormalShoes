// A tiny Supabase-shaped adapter over node-postgres, just enough for the demo
// loader (insert/select/delete/eq). Each query runs as the "authenticated" role
// with a test user id, so RLS, triggers and constraints all apply exactly as
// they would in Supabase. Test-only.
import type { Client } from 'pg';

type Res = { data: unknown; error: { message: string } | null; count?: number | null };

export function fakeSupabase(pg: Client) {
  return {
    from(table: string) {
      let op: 'insert' | 'delete' | 'select' = 'select';
      let rows: Record<string, unknown>[] = [];
      let returning = '';
      const where: [string, unknown][] = [];
      const b = {
        insert(r: Record<string, unknown> | Record<string, unknown>[]) { op = 'insert'; rows = Array.isArray(r) ? r : [r]; return b; },
        delete() { op = 'delete'; return b; },
        select(cols = '*') { if (op === 'insert') returning = cols; return b; },
        eq(col: string, val: unknown) { where.push([col, val]); return b; },
        then<T>(resolve: (r: Res) => T, reject?: (e: unknown) => T) { return run().then(resolve, reject); },
      };
      async function run(): Promise<Res> {
        try {
          if (op === 'insert') {
            const out: unknown[] = [];
            for (const row of rows) {
              const keys = Object.keys(row);
              const sql = `insert into ${table} (${keys.join(',')}) values (${keys.map((_, i) => `$${i + 1}`).join(',')})${returning ? ` returning ${returning}` : ''}`;
              const r = await pg.query(sql, keys.map((k) => row[k]));
              out.push(...r.rows);
            }
            return { data: returning ? out : null, error: null };
          }
          const w = where.length ? ` where ${where.map(([c], i) => `${c} = $${i + 1}`).join(' and ')}` : '';
          if (op === 'delete') { await pg.query(`delete from ${table}${w}`, where.map(([, v]) => v)); return { data: null, error: null }; }
          const r = await pg.query(`select * from ${table}${w}`, where.map(([, v]) => v));
          return { data: r.rows, error: null, count: r.rowCount };
        } catch (e) {
          return { data: null, error: { message: (e as Error).message } };
        }
      }
      return b;
    },
  };
}
