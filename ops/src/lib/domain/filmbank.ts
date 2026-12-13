import { addMonths, fmtDate, isoDate, parts, type ISODate } from './dates';

/**
 * Filmbank return quarters. Two schemes (Settings → Filmbank return quarters):
 *  - calendar:     Jan–Mar, Apr–Jun, Jul–Sep, Oct–Dec
 *  - licence_year: May–Jul, Aug–Oct, Nov–Jan, Feb–Apr (the PVSL year runs 1 May – 30 April)
 */
export type QuarterScheme = 'calendar' | 'licence_year';

export interface Quarter {
  start: ISODate;
  end: ISODate;
  label: string; // e.g. "Q4 2026 (Oct–Dec)" or "Q3 2026/27 (Nov–Jan)"
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function quarterFor(d: ISODate, scheme: QuarterScheme): Quarter {
  const { y, m } = parts(d);
  // First month of the scheme's year: January or May.
  const first = scheme === 'calendar' ? 1 : 5;
  const offset = (m - first + 12) % 12;          // months since the scheme year started
  const q = Math.floor(offset / 3);              // 0..3
  const yearStartY = m >= first ? y : y - 1;
  const startMonthIdx = first - 1 + q * 3;       // may exceed 11 (Nov–Jan wraps)
  const start = isoDate(yearStartY + Math.floor(startMonthIdx / 12), (startMonthIdx % 12) + 1, 1);
  const end = addDays1(addMonths(start, 3));
  const months = `${MONTHS[startMonthIdx % 12]}–${MONTHS[(startMonthIdx + 2) % 12]}`;
  const yearLabel = scheme === 'calendar' ? String(yearStartY) : `${yearStartY}/${String((yearStartY + 1) % 100).padStart(2, '0')}`;
  return { start, end, label: `Q${q + 1} ${yearLabel} (${months})` };
}

function addDays1(firstOfNext: ISODate): ISODate {
  // The day before the first of the next quarter.
  const dt = new Date(`${firstOfNext}T00:00:00Z`);
  dt.setUTCDate(dt.getUTCDate() - 1);
  return dt.toISOString().slice(0, 10);
}

/** The current quarter and the `count - 1` before it, newest first. */
export function recentQuarters(today: ISODate, scheme: QuarterScheme, count = 8): Quarter[] {
  const out: Quarter[] = [];
  let q = quarterFor(today, scheme);
  for (let i = 0; i < count; i++) {
    out.push(q);
    q = quarterFor(addMonths(q.start, -3), scheme);
  }
  return out;
}

/** The quarter starting on `start`, or null if `start` isn't a quarter start in this scheme. */
export function quarterStartingOn(start: string | undefined, scheme: QuarterScheme): Quarter | null {
  if (!start || !/^\d{4}-\d{2}-01$/.test(start)) return null;
  const q = quarterFor(start, scheme);
  return q.start === start ? q : null;
}

// ---------------------------------------------------------------------------
// Return rows
// ---------------------------------------------------------------------------

export interface Screening {
  date: ISODate;
  homeName: string;
  postcode: string | null;
  type: 'paid' | 'taster';
  audience: number | null;
  film: { title: string; year: number | null; certificate: string | null };
  studio: { name: string; pvsl_participating: boolean } | null;
  format: 'dvd' | 'bluray' | 'digital';
  /** The licence that covered the screening (counts as PVSL, dates cover the date). */
  licence: { holder_name: string; licence_number: string | null; type: string } | null;
}

export type ReturnIssue = 'no_licence' | 'no_licence_number' | 'no_studio' | 'studio_not_covered';

export interface ReturnRow extends Screening {
  issues: ReturnIssue[];
}

export const ISSUE_TEXT: Record<ReturnIssue, string> = {
  no_licence: 'No licence covering this date was on file',
  no_licence_number: 'Licence number missing',
  no_studio: 'Film has no studio set',
  studio_not_covered: 'Studio is not on the PVSL list',
};

export function returnRows(screenings: Screening[]): ReturnRow[] {
  return [...screenings]
    .sort((a, b) => a.date.localeCompare(b.date) || a.homeName.localeCompare(b.homeName) || a.film.title.localeCompare(b.film.title))
    .map((s) => {
      const issues: ReturnIssue[] = [];
      if (!s.licence) issues.push('no_licence');
      else if (!s.licence.licence_number) issues.push('no_licence_number');
      if (!s.studio) issues.push('no_studio');
      else if (!s.studio.pvsl_participating) issues.push('studio_not_covered');
      return { ...s, issues };
    });
}

export function returnSummary(rows: ReturnRow[]) {
  const visits = new Set(rows.map((r) => `${r.date}|${r.homeName}`)).size;
  const homes = new Set(rows.map((r) => r.homeName)).size;
  const titles = new Set(rows.map((r) => `${r.film.title.toLowerCase()}|${r.film.year ?? ''}`)).size;
  const byStudio = new Map<string, number>();
  for (const r of rows) byStudio.set(r.studio?.name ?? '(none)', (byStudio.get(r.studio?.name ?? '(none)') ?? 0) + 1);
  return {
    screenings: rows.length,
    visits,
    homes,
    titles,
    withIssues: rows.filter((r) => r.issues.length > 0).length,
    byStudio: [...byStudio.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])),
  };
}

export const FORMAT_LABEL = { dvd: 'DVD', bluray: 'Blu-ray', digital: 'Digital' } as const;

export const RETURN_COLUMNS = [
  'Date', 'Licence holder (premises)', 'Postcode', 'Licence type', 'Licence number',
  'Film title', 'Year', 'Certificate', 'Studio / distributor', 'On PVSL list', 'Format', 'Audience', 'Visit type', 'Notes',
];

export function returnRowCells(r: ReturnRow): string[] {
  return [
    fmtDate(r.date),
    r.licence?.holder_name ?? r.homeName,
    r.postcode ?? '',
    r.licence?.type ?? '',
    r.licence?.licence_number ?? '',
    r.film.title,
    r.film.year == null ? '' : String(r.film.year),
    r.film.certificate ?? '',
    r.studio?.name ?? '',
    r.studio ? (r.studio.pvsl_participating ? 'Yes' : 'No') : '',
    FORMAT_LABEL[r.format],
    r.audience == null ? '' : String(r.audience),
    r.type === 'taster' ? 'Free taster' : 'Paid visit',
    r.issues.map((i) => ISSUE_TEXT[i]).join('; '),
  ];
}

/** RFC 4180 CSV with a UTF-8 BOM so Excel shows £ and accents correctly. */
export function toCsv(header: string[], rows: string[][]): string {
  const cell = (v: string) => {
    // Neutralise spreadsheet formula injection from typed-in titles.
    const safe = /^[=+\-@\t\r]/.test(v) ? `'${v}` : v;
    return /[",\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
  };
  return '﻿' + [header, ...rows].map((r) => r.map(cell).join(',')).join('\r\n') + '\r\n';
}

export function quarterFileName(q: Quarter, ext: 'csv' | 'pdf'): string {
  return `filmbank-return-${q.start}-to-${q.end}.${ext}`;
}

// ---------------------------------------------------------------------------
// Visit-log helpers
// ---------------------------------------------------------------------------

export interface FilmHistoryEntry { film_id: string; date: ISODate }

/** The last date each film was shown at a home (newest first per film). */
export function lastShown(history: FilmHistoryEntry[]): Map<string, ISODate> {
  const m = new Map<string, ISODate>();
  for (const h of history) if (!m.has(h.film_id) || m.get(h.film_id)! < h.date) m.set(h.film_id, h.date);
  return m;
}

/** Library search: case-insensitive, ignores leading "The", matches any word start. */
export function matchesFilm(title: string, query: string): boolean {
  const norm = (s: string) => s.toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9 ]/g, '');
  const q = norm(query).trim();
  if (!q) return true;
  const t = norm(title);
  return t.includes(q) || t.replace(/^the /, '').startsWith(q);
}

export const MONTH_NAMES = MONTHS;

/** Studios seeded on first use: those whose films the Filmbank PVSL covers (per the brief). */
export const PVSL_STUDIOS = [
  'Warner Bros.', 'Sony Pictures', 'Entertainment Film', 'Icon Film', 'Pathé', 'Modern Films', 'StudioCanal',
  'Romulus Films', 'Verve Pictures', 'Trinity', 'DLN Films', 'Left Films', 'Miracle Communications', 'Vertigo Films',
];
