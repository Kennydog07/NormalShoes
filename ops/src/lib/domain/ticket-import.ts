import type { Sheet } from '../sheet-reader';
import { addDays, isoDate, type ISODate } from './dates';

// Reads an orders or attendees export from TicketSource, Eventbrite or another
// ticketing site. Only order references, dates, numbers of tickets and amounts
// are kept: never buyers' names or emails.

export type TicketSource = 'door' | 'ticketsource' | 'eventbrite' | 'other';
export const TICKET_SOURCES: { value: TicketSource; label: string }[] = [
  { value: 'door', label: 'On the door' },
  { value: 'ticketsource', label: 'TicketSource' },
  { value: 'eventbrite', label: 'Eventbrite' },
  { value: 'other', label: 'Other' },
];
export const sourceLabel = (s: string) => TICKET_SOURCES.find((x) => x.value === s)?.label ?? s;

export interface ImportedOrder {
  reference: string;
  sold_on: ISODate;
  quantity: number;
  gross_pence: number;
  fees_pence: number;
  refunded: boolean;
}

export interface ParsedTickets {
  source: TicketSource;
  orders: ImportedOrder[];
  /** Event names found in the file, if it has an event column. */
  events: string[];
  skippedRows: number;
  undatedRows: number;
}

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9#]+/g, ' ').trim();

const COLUMNS = {
  reference: ['order #', 'order no', 'order number', 'order id', 'booking reference', 'booking ref', 'booking id', 'order reference', 'reference', 'order'],
  date: ['order date', 'booking date', 'date booked', 'purchase date', 'date purchased', 'created', 'transaction date', 'date'],
  quantity: ['quantity', 'qty', 'tickets', 'no of tickets', 'number of tickets', 'ticket quantity', 'tickets booked'],
  gross: ['total paid', 'gross sales', 'gross', 'order total', 'total', 'amount paid', 'amount', 'price paid', 'ticket price', 'price'],
  fees: ['eventbrite fees', 'eventbrite payment processing', 'eventbrite fee', 'payment processing fee', 'booking fee', 'booking fees', 'service fee', 'service fees', 'fees', 'fee', 'commission'],
  status: ['order status', 'attendee status', 'booking status', 'status'],
  event: ['event name', 'event title', 'event'],
} as const;

/** A sheet's header row: the first row that has a reference column and an amount column. */
function findHeader(rows: string[][]): number {
  for (let i = 0; i < Math.min(rows.length, 15); i++) {
    const h = rows[i].map(norm);
    const has = (names: readonly string[]) => h.some((c) => names.includes(c));
    if (has(COLUMNS.reference) && (has(COLUMNS.gross) || has(COLUMNS.quantity))) return i;
  }
  return -1;
}

/** "£8.00", "8.00 GBP", "-7.50", "(7.50)" -> pence (absolute value), null if not money. */
export function moneyCell(s: string | undefined): number | null {
  if (s == null) return null;
  let t = s.trim();
  if (!t) return null;
  if (/^\(.*\)$/.test(t)) t = t.slice(1, -1);
  t = t.replace(/gbp|£|,|\s/gi, '').replace(/^-/, '');
  if (!/^\d+(\.\d+)?$/.test(t)) return null;
  return Math.round(Number(t) * 100);
}

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

/** 2026-12-01 14:03, 01/12/2026, 1 Dec 2026, "Tue, 1 December 2026", or an Excel serial number. UK day-first. */
export function dateCell(s: string | undefined): ISODate | null {
  if (!s) return null;
  const t = s.trim();
  let m = /^(\d{4})-(\d{2})-(\d{2})/.exec(t);
  if (m) return isoDate(+m[1], +m[2], +m[3]);
  m = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})/.exec(t);
  if (m) {
    const y = m[3].length === 2 ? 2000 + +m[3] : +m[3];
    if (+m[2] >= 1 && +m[2] <= 12 && +m[1] >= 1 && +m[1] <= 31) return isoDate(y, +m[2], +m[1]);
  }
  m = /(\d{1,2})(?:st|nd|rd|th)?\s+([a-z]{3})[a-z]*\.?,?\s+(\d{4})/i.exec(t);
  if (m && MONTHS.includes(m[2].toLowerCase())) return isoDate(+m[3], MONTHS.indexOf(m[2].toLowerCase()) + 1, +m[1]);
  m = /^([a-z]{3})[a-z]*\.?\s+(\d{1,2}),?\s+(\d{4})/i.exec(t);
  if (m && MONTHS.includes(m[1].toLowerCase())) return isoDate(+m[3], MONTHS.indexOf(m[1].toLowerCase()) + 1, +m[2]);
  if (/^\d{5}(\.\d+)?$/.test(t)) {
    const serial = Math.floor(Number(t));
    if (serial > 30000 && serial < 80000) return addDays('1899-12-30', serial);
  }
  return null;
}

const REFUNDED = /refund|cancel|void|declined|not attending|deleted/i;

export function guessSource(headers: string[]): TicketSource {
  const h = headers.map(norm).join('|');
  if (h.includes('eventbrite')) return 'eventbrite';
  if (h.includes('booking reference') || h.includes('booking ref')) return 'ticketsource';
  return 'other';
}

/**
 * One order per reference: an attendee export has a row per ticket, so rows
 * with the same reference are added together. Fee columns are added together.
 */
export function parseTicketSheet(sheets: Sheet[], today: ISODate): ParsedTickets | { error: string } {
  for (const sheet of sheets) {
    const hi = findHeader(sheet.rows);
    if (hi < 0) continue;
    const headers = sheet.rows[hi];
    const h = headers.map(norm);
    const col = (names: readonly string[]) => { for (const n of names) { const i = h.indexOf(n); if (i >= 0) return i; } return -1; };
    const ref = col(COLUMNS.reference);
    const date = col(COLUMNS.date);
    const qty = col(COLUMNS.quantity);
    const gross = col(COLUMNS.gross);
    const status = col(COLUMNS.status);
    const event = col(COLUMNS.event);
    const fees = h.map((c, i) => ((COLUMNS.fees as readonly string[]).includes(c) ? i : -1)).filter((i) => i >= 0);

    const byRef = new Map<string, ImportedOrder>();
    const events = new Set<string>();
    let skippedRows = 0;
    let undatedRows = 0;
    for (const row of sheet.rows.slice(hi + 1)) {
      if (row.every((c) => !c?.trim())) continue;
      const reference = row[ref]?.trim();
      if (!reference || /^(total|totals|grand total)$/i.test(reference)) { skippedRows++; continue; }
      const q = qty >= 0 ? Number((row[qty] ?? '').replace(/[^\d.-]/g, '')) : 1;
      const amount = gross >= 0 ? moneyCell(row[gross]) : 0;
      if (!Number.isFinite(q) || q === 0 || amount == null) { skippedRows++; continue; }
      let sold = date >= 0 ? dateCell(row[date]) : null;
      if (!sold) { undatedRows++; sold = today; }
      const fee = fees.reduce((s, i) => s + (moneyCell(row[i]) ?? 0), 0);
      const refunded = (status >= 0 && REFUNDED.test(row[status] ?? '')) || q < 0;
      if (event >= 0 && row[event]?.trim()) events.add(row[event].trim());
      const prev = byRef.get(reference);
      if (prev) {
        prev.quantity += Math.abs(q);
        prev.gross_pence += amount;
        prev.fees_pence += fee;
        prev.refunded ||= refunded;
        if (sold < prev.sold_on) prev.sold_on = sold;
      } else {
        byRef.set(reference, { reference, sold_on: sold, quantity: Math.abs(q), gross_pence: amount, fees_pence: fee, refunded });
      }
    }
    const orders = [...byRef.values()].map((o) => ({ ...o, fees_pence: Math.min(o.fees_pence, o.gross_pence) }));
    if (!orders.length) return { error: 'No orders found in the file. Export the orders (or attendees) for one screening, as .csv or .xlsx.' };
    return { source: guessSource(headers), orders, events: [...events], skippedRows, undatedRows };
  }
  return { error: 'Couldn’t find the columns. The file needs an order or booking reference column and an amount or quantity column.' };
}

/** Orders not already recorded (by reference), and how many were. */
export function newOrders(orders: ImportedOrder[], existingRefs: Set<string>) {
  const fresh = orders.filter((o) => !existingRefs.has(o.reference));
  return { fresh, already: orders.length - fresh.length };
}
