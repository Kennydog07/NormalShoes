// UK calendar helpers. Business dates are plain ISO "YYYY-MM-DD" strings so they
// never drift across time zones; "today" is always computed in Europe/London.

export const TZ = 'Europe/London';
export type ISODate = string; // YYYY-MM-DD

const ISO_RE = /^\d{4}-\d{2}-\d{2}$/;

export function isISODate(s: unknown): s is ISODate {
  if (typeof s !== 'string' || !ISO_RE.test(s)) return false;
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

/** Today's date in London, as YYYY-MM-DD. */
export function todayLondon(now: Date = new Date()): ISODate {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(now);
  const get = (t: string) => parts.find((p) => p.type === t)!.value;
  return `${get('year')}-${get('month')}-${get('day')}`;
}

/** Current London wall-clock time as HH:MM. */
export function nowTimeLondon(now: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-GB', { timeZone: TZ, hour: '2-digit', minute: '2-digit', hour12: false }).format(now);
}

function toUTC(d: ISODate): Date {
  return new Date(`${d}T00:00:00Z`);
}
function fromUTC(d: Date): ISODate {
  return d.toISOString().slice(0, 10);
}

export function addDays(d: ISODate, n: number): ISODate {
  const x = toUTC(d);
  x.setUTCDate(x.getUTCDate() + n);
  return fromUTC(x);
}

export function addMonths(d: ISODate, n: number): ISODate {
  const x = toUTC(d);
  const day = x.getUTCDate();
  x.setUTCDate(1);
  x.setUTCMonth(x.getUTCMonth() + n);
  const lastDay = new Date(Date.UTC(x.getUTCFullYear(), x.getUTCMonth() + 1, 0)).getUTCDate();
  x.setUTCDate(Math.min(day, lastDay));
  return fromUTC(x);
}

/** Whole days from a to b (b - a). */
export function daysBetween(a: ISODate, b: ISODate): number {
  return Math.round((toUTC(b).getTime() - toUTC(a).getTime()) / 86_400_000);
}

export function isoDate(y: number, m: number, d: number): ISODate {
  return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

export function parts(d: ISODate) {
  const [y, m, day] = d.split('-').map(Number);
  return { y, m, d: day };
}

/** Day of week, Monday = 0 ... Sunday = 6. */
export function weekdayMon0(d: ISODate): number {
  return (toUTC(d).getUTCDay() + 6) % 7;
}

export function startOfWeek(d: ISODate): ISODate {
  return addDays(d, -weekdayMon0(d));
}

export function startOfMonth(d: ISODate): ISODate {
  const { y, m } = parts(d);
  return isoDate(y, m, 1);
}

export function endOfMonth(d: ISODate): ISODate {
  return addDays(addMonths(startOfMonth(d), 1), -1);
}

/** Filmbank PVSL licence year: 1 May to 30 April. */
export function licenceYearFor(d: ISODate): { start: ISODate; end: ISODate } {
  const { y, m } = parts(d);
  const startYear = m >= 5 ? y : y - 1;
  return { start: isoDate(startYear, 5, 1), end: isoDate(startYear + 1, 4, 30) };
}

/**
 * PVSL renewal season: from 1 March until 30 April, every licence ending
 * 30 April this year needs renewing. Returns the target expiry date and whether
 * the season is open (the view is always available, but highlighted in season).
 */
export function renewalSeason(today: ISODate): { open: boolean; expiry: ISODate; opensOn: ISODate } {
  const { y, m } = parts(today);
  const targetYear = m <= 4 ? y : y + 1;
  const expiry = isoDate(targetYear, 4, 30);
  const opensOn = isoDate(targetYear, 3, 1);
  return { open: today >= opensOn && today <= expiry, expiry, opensOn };
}

/** UK tax year (6 April - 5 April) containing d, labelled e.g. "2026-27". */
export function ukTaxYear(d: ISODate): { start: ISODate; end: ISODate; label: string } {
  const { y } = parts(d);
  const startYear = d >= isoDate(y, 4, 6) ? y : y - 1;
  return {
    start: isoDate(startYear, 4, 6),
    end: isoDate(startYear + 1, 4, 5),
    label: `${startYear}-${String((startYear + 1) % 100).padStart(2, '0')}`,
  };
}

// ---------------------------------------------------------------------------
// Display (UK formats)
// ---------------------------------------------------------------------------
export function fmtDate(d: ISODate | null | undefined): string {
  if (!d) return '';
  const { y, m, d: day } = parts(d.slice(0, 10));
  return `${String(day).padStart(2, '0')}/${String(m).padStart(2, '0')}/${y}`;
}

const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

export function fmtDateLong(d: ISODate): string {
  const { y, m, d: day } = parts(d);
  return `${WEEKDAYS[weekdayMon0(d)]} ${day} ${MONTHS[m - 1].slice(0, 3)} ${y}`;
}
export function fmtMonth(d: ISODate): string {
  const { y, m } = parts(d);
  return `${MONTHS[m - 1]} ${y}`;
}
export function weekdayShort(d: ISODate): string {
  return WEEKDAYS[weekdayMon0(d)];
}
export function fmtTime(t: string | null | undefined): string {
  return t ? t.slice(0, 5) : '';
}
export function fmtDateTime(ts: string | null | undefined): string {
  if (!ts) return '';
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: TZ, day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit',
  }).format(new Date(ts));
}

/** Parse a user-typed UK date (DD/MM/YYYY or D/M/YY) or ISO date. */
export function parseUKDate(s: string): ISODate | null {
  const t = s.trim();
  if (isISODate(t)) return t;
  const m = (t as string).match(/^(\d{1,2})[\/.\-](\d{1,2})[\/.\-](\d{2}|\d{4})$/);
  if (!m) return null;
  let y = Number(m[3]);
  if (y < 100) y += 2000;
  const iso = isoDate(y, Number(m[2]), Number(m[1]));
  return isISODate(iso) ? iso : null;
}

/** Add minutes to an HH:MM time, clamped to 23:59. */
export function addMinutesToTime(t: string, mins: number): string {
  const [h, m] = t.split(':').map(Number);
  const total = Math.min(h * 60 + m + mins, 23 * 60 + 59);
  return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
}

/** "Apr", or "Apr 27" when the year needs saying. */
export function fmtMonthShort(d: ISODate, withYear = false): string {
  const { y, m } = parts(d);
  return withYear ? `${MONTHS[m - 1].slice(0, 3)} ${String(y % 100).padStart(2, '0')}` : MONTHS[m - 1].slice(0, 3);
}
