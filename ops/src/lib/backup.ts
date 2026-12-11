import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { strToU8, zipSync } from 'fflate';
import { toCsv, type Cell } from './domain/reports';
import { fetchAll } from './report-data';

/** Every table, parents before children. */
export const BACKUP_TABLES = [
  'settings', 'invoice_counter', 'licence_tariff', 'studios', 'homes', 'contacts', 'leads', 'activities', 'clients', 'contracts',
  'licences', 'kits', 'equipment', 'pat_tests', 'insurance_policies', 'dbs_checks', 'bookings', 'films', 'visits', 'visit_films',
  'venues', 'events', 'ticket_sales', 'invoices', 'invoice_lines', 'email_log', 'expenses',
] as const;

const KEYED_BY_OWNER = new Set(['settings', 'invoice_counter']);

/** A value as it should appear in a backup CSV: arrays and objects as JSON, everything else as is. */
function backupCell(v: unknown): Cell {
  if (v === null || v === undefined) return null;
  if (typeof v === 'object') return JSON.stringify(v);
  return v as Cell;
}

/** One table's rows as CSV, with every column. Values are written exactly (no spreadsheet guards), so the file can be restored. */
export function tableCsv(rows: Record<string, unknown>[]): string {
  const cols = [...new Set(rows.flatMap((r) => Object.keys(r)))];
  return toCsv([cols, ...rows.map((r) => cols.map((c) => backupCell(r[c])))], { guardFormulas: false });
}

export async function buildBackup(supabase: SupabaseClient, now: Date = new Date()): Promise<{ zip: Uint8Array; counts: Record<string, number> }> {
  const files: Record<string, Uint8Array> = {};
  const counts: Record<string, number> = {};
  for (const t of BACKUP_TABLES) {
    const rows = await fetchAll<Record<string, unknown>>((a, b) => supabase.from(t).select('*').order(KEYED_BY_OWNER.has(t) ? 'owner_id' : 'id').range(a, b));
    counts[t] = rows.length;
    files[`${t}.csv`] = strToU8(rows.length ? tableCsv(rows) : '﻿');
  }
  const readme = [
    'Care Home Cinema Club Management System: data backup',
    `Made: ${now.toISOString()}`,
    '',
    'One CSV file per database table, every row and every column, in UTF-8.',
    'Money is in pence (149.00 is stored as 14900). Dates are YYYY-MM-DD. Lists are JSON.',
    'Uploaded files (signed contracts, licence copies, receipts, certificates) are NOT in this zip:',
    'their storage paths are in the *_path columns. Download them from Supabase -> Storage -> documents.',
    '',
    'Rows per table:',
    ...BACKUP_TABLES.map((t) => `  ${t}: ${counts[t]}`),
    '',
    'This is a readable copy of everything, for your records and your accountant. For a full restore,',
    'keep a database dump as well (README, "Backups"): the dump restores exactly, including the',
    'invoice-number counter and the rules that protect issued invoices.',
  ].join('\n');
  files['README.txt'] = strToU8(readme);
  return { zip: zipSync(files, { level: 6 }), counts };
}
