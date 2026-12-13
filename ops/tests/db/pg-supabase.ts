// A tiny Supabase-shaped adapter over node-postgres, just enough for the demo
// loader (insert/select/update/delete/eq). Each query runs as the "authenticated" role
// with a test user id, so RLS, triggers and constraints all apply exactly as
// they would in Supabase. Test-only.
import pg_ from 'pg';
import type { Client } from 'pg';

// Like PostgREST, return `date` and `time` columns as plain strings, not JS Dates.
pg_.types.setTypeParser(1082, (v: string) => v);

type Res = { data: unknown; error: { message: string } | null; count?: number | null };

export function fakeSupabase(pg: Client) {
  return {
    from(table: string) {
      let op: 'insert' | 'delete' | 'select' | 'update' = 'select';
      let patch: Record<string, unknown> = {};
      let rows: Record<string, unknown>[] = [];
      let defaultToNull = true;
      let returning = '';
      const where: [string, unknown][] = [];
      const inList: [string, unknown[]][] = [];
      let orderBy = '';
      let page = '';
      const b = {
        insert(r: Record<string, unknown> | Record<string, unknown>[], opts?: { defaultToNull?: boolean }) {
          op = 'insert'; rows = Array.isArray(r) ? r : [r]; defaultToNull = opts?.defaultToNull ?? true; return b;
        },
        delete() { op = 'delete'; return b; },
        update(p: Record<string, unknown>) { op = 'update'; patch = p; return b; },
        select(cols = '*') { if (op === 'insert') returning = cols; return b; },
        eq(col: string, val: unknown) { where.push([col, val]); return b; },
        in(col: string, vals: unknown[]) { inList.push([col, vals]); return b; },
        order(col: string) { orderBy = orderBy ? `${orderBy}, ${col}` : ` order by ${col}`; return b; },
        range(from: number, to: number) { page = ` limit ${to - from + 1} offset ${from}`; return b; },
        then<T>(resolve: (r: Res) => T, reject?: (e: unknown) => T) { return run().then(resolve, reject); },
      };
      async function run(): Promise<Res> {
        try {
          if (op === 'insert') {
            const out: unknown[] = [];
            // Like PostgREST: in a bulk insert every row gets every column named in
            // any row, and a column a row leaves out becomes NULL unless
            // defaultToNull is false (then the column default applies).
            const union = [...new Set(rows.flatMap((r) => Object.keys(r)))];
            for (const original of rows) {
              const row = defaultToNull ? Object.fromEntries(union.map((k) => [k, original[k] ?? null])) : original;
              const keys = Object.keys(row);
              const sql = `insert into ${table} (${keys.join(',')}) values (${keys.map((_, i) => `$${i + 1}`).join(',')})${returning ? ` returning ${returning}` : ''}`;
              const r = await pg.query(sql, keys.map((k) => row[k]));
              out.push(...r.rows);
            }
            return { data: returning ? out : null, error: null };
          }
          const sets = op === 'update' ? Object.keys(patch) : [];
          const params: unknown[] = [...sets.map((k) => patch[k]), ...where.map(([, v]) => v)];
          const conds = where.map(([c], i) => `${c} = $${sets.length + i + 1}`);
          for (const [c, vals] of inList) { params.push(vals); conds.push(`${c} = any($${params.length})`); }
          const w = conds.length ? ` where ${conds.join(' and ')}` : '';
          if (op === 'update') { await pg.query(`update ${table} set ${sets.map((k, i) => `${k} = $${i + 1}`).join(', ')}${w}`, params); return { data: null, error: null }; }
          if (op === 'delete') { await pg.query(`delete from ${table}${w}`, params); return { data: null, error: null }; }
          const r = await pg.query(`select * from ${table}${w}${orderBy}${page}`, params);
          return { data: r.rows, error: null, count: r.rowCount };
        } catch (e) {
          return { data: null, error: { message: (e as Error).message } };
        }
      }
      return b;
    },
    /** rpc('fn', {p_a: ...}) -> select fn(p_a => $1, ...); objects are sent as JSON. */
    async rpc(fn: string, args: Record<string, unknown>): Promise<Res> {
      const keys = Object.keys(args);
      try {
        const r = await pg.query(`select ${fn}(${keys.map((k, i) => `${k} => $${i + 1}`).join(', ')}) as v`,
          keys.map((k) => (typeof args[k] === 'object' && args[k] !== null ? JSON.stringify(args[k]) : args[k])));
        return { data: r.rows[0]?.v ?? null, error: null };
      } catch (e) {
        return { data: null, error: { message: (e as Error).message } };
      }
    },
  };
}
