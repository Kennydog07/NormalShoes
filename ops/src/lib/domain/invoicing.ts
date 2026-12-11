import { addDays, daysBetween, endOfMonth, fmtDate, fmtMonth, isoDate, parts, startOfMonth, ukTaxYear, type ISODate } from './dates';
import { fmtMoney } from './money';

// ---------------------------------------------------------------------------
// Invoice status as Callum sees it
// ---------------------------------------------------------------------------
export type InvoiceStatus = 'draft' | 'issued' | 'paid' | 'void';
export type InvoiceView = 'draft' | 'unpaid' | 'overdue' | 'paid' | 'void';

export function invoiceView(inv: { status: InvoiceStatus; due_date: ISODate | null }, today: ISODate): { view: InvoiceView; daysOverdue: number } {
  if (inv.status !== 'issued') return { view: inv.status === 'draft' ? 'draft' : inv.status, daysOverdue: 0 };
  const over = inv.due_date ? daysBetween(inv.due_date, today) : 0;
  return over > 0 ? { view: 'overdue', daysOverdue: over } : { view: 'unpaid', daysOverdue: 0 };
}

export function dueDate(issue: ISODate, termsDays: number): ISODate {
  return addDays(issue, termsDays);
}

// ---------------------------------------------------------------------------
// Building a draft
// ---------------------------------------------------------------------------
export interface BillableVisit { id: string; booking_date: ISODate; type: 'paid' | 'taster'; status: string }
export interface DraftLine {
  kind: 'visit' | 'licence_recharge' | 'other';
  booking_id?: string;
  licence_id?: string;
  description: string;
  quantity: number;
  unit_pence: number;
}

export function monthPeriod(anyDay: ISODate) {
  return { start: startOfMonth(anyDay), end: endOfMonth(anyDay), label: fmtMonth(anyDay) };
}
export function previousMonth(today: ISODate) {
  const { y, m } = parts(today);
  return monthPeriod(m === 1 ? isoDate(y - 1, 12, 1) : isoDate(y, m - 1, 1));
}

/** Completed paid visits in the period that aren't on a live invoice. Free tasters are never billed. */
export function billableVisits<V extends BillableVisit>(visits: V[], alreadyBilled: Set<string>, period?: { start: ISODate; end: ISODate }): V[] {
  return visits
    .filter((v) => v.status === 'completed' && v.type === 'paid' && !alreadyBilled.has(v.id))
    .filter((v) => !period || (v.booking_date >= period.start && v.booking_date <= period.end))
    .sort((a, b) => a.booking_date.localeCompare(b.booking_date));
}

export function visitLine(v: BillableVisit, pricePence: number): DraftLine {
  return { kind: 'visit', booking_id: v.id, description: `Film afternoon, ${fmtDate(v.booking_date)}`, quantity: 1, unit_pence: pricePence };
}

export interface RechargeLicence {
  id: string; licence_number: string | null; start_date: ISODate; expiry_date: ISODate; amount: number;
}
export function rechargeLine(l: RechargeLicence): DraftLine {
  return {
    kind: 'licence_recharge', licence_id: l.id, quantity: 1, unit_pence: l.amount,
    description: `Public Video Screening Licence arranged on your behalf${l.licence_number ? ` (${l.licence_number})` : ''}, ${fmtDate(l.start_date)} – ${fmtDate(l.expiry_date)}`,
  };
}

export function lineAmount(l: { quantity: number; unit_pence: number }): number {
  return Math.round(l.quantity * l.unit_pence);
}
export function invoiceTotal(lines: { quantity: number; unit_pence: number }[]): number {
  return lines.reduce((s, l) => s + lineAmount(l), 0);
}

// ---------------------------------------------------------------------------
// Email
// ---------------------------------------------------------------------------
export function invoiceEmail(p: {
  businessName: string; number: string; homeName: string; totalPence: number; dueDate: ISODate; periodLabel: string | null;
  bank: { name: string | null; accountName: string | null; sortCode: string | null; accountNumber: string | null };
}): { subject: string; text: string } {
  const bankLines = [
    p.bank.accountName && `Account name: ${p.bank.accountName}`,
    p.bank.sortCode && `Sort code: ${p.bank.sortCode}`,
    p.bank.accountNumber && `Account number: ${p.bank.accountNumber}`,
    p.bank.name && `Bank: ${p.bank.name}`,
  ].filter(Boolean);
  return {
    subject: `Invoice ${p.number} from ${p.businessName}${p.periodLabel ? ` (${p.periodLabel})` : ''}`,
    text: [
      'Hello,',
      '',
      `Please find attached invoice ${p.number} for ${p.homeName}${p.periodLabel ? `, covering ${p.periodLabel}` : ''}.`,
      '',
      `Amount due: ${fmtMoney(p.totalPence)}`,
      `Due by: ${fmtDate(p.dueDate)}`,
      ...(bankLines.length ? ['', 'Payment by bank transfer to:', ...bankLines, `Reference: ${p.number}`] : []),
      '',
      'Thank you,',
      p.businessName,
    ].join('\n'),
  };
}

// ---------------------------------------------------------------------------
// Mileage (HMRC simplified rates: 45p for the first 10,000 business miles in
// the tax year, 25p after; the tax year runs 6 April to 5 April)
// ---------------------------------------------------------------------------
export const MILEAGE_THRESHOLD = 10_000;

/** Pence for `miles` when `before` business miles have already been claimed this tax year. */
export function mileageAmount(before: number, miles: number, rate: number, rateAfter: number, threshold = MILEAGE_THRESHOLD): number {
  const atFull = Math.max(0, Math.min(miles, threshold - before));
  const atLower = miles - atFull;
  return Math.round(atFull * rate + atLower * rateAfter);
}

export interface MileageTrip { booking_id: string; date: ISODate; miles: number }
export interface MileageClaim extends MileageTrip { amount_pence: number; taxYear: string; milesBefore: number }

/**
 * Price new trips in date order, carrying on from what's already claimed in
 * each tax year (`claimedByTaxYear`, keyed by label e.g. "2026-27").
 */
export function priceMileage(trips: MileageTrip[], claimedByTaxYear: Record<string, number>, rate: number, rateAfter: number): MileageClaim[] {
  const running = { ...claimedByTaxYear };
  return [...trips].sort((a, b) => a.date.localeCompare(b.date)).map((t) => {
    const ty = ukTaxYear(t.date).label;
    const before = running[ty] ?? 0;
    running[ty] = before + t.miles;
    return { ...t, taxYear: ty, milesBefore: before, amount_pence: mileageAmount(before, t.miles, rate, rateAfter) };
  });
}

// ---------------------------------------------------------------------------
// Expenses
// ---------------------------------------------------------------------------
export const EXPENSE_CATEGORIES = [
  { value: 'mileage', label: 'Mileage' },
  { value: 'licence', label: 'Normal Shoes – licence' },
  { value: 'films_media', label: 'Films and discs' },
  { value: 'equipment', label: 'Equipment' },
  { value: 'repairs', label: 'Repairs and PAT testing' },
  { value: 'insurance', label: 'Insurance' },
  { value: 'dbs', label: 'DBS checks' },
  { value: 'phone_internet', label: 'Phone and internet' },
  { value: 'software', label: 'Software and subscriptions' },
  { value: 'travel_other', label: 'Parking and other travel' },
  { value: 'training', label: 'Training' },
  { value: 'bank_fees', label: 'Bank fees' },
  { value: 'venue_hire', label: 'Pop-up: venue hire' },
  { value: 'film_hire', label: 'Pop-up: film licences' },
  { value: 'advertising', label: 'Advertising and posters' },
  { value: 'ticketing_fees', label: 'Ticketing fees' },
  { value: 'other', label: 'Other' },
] as const;
export type ExpenseCategory = (typeof EXPENSE_CATEGORIES)[number]['value'];
export const categoryLabel = (c: string) => EXPENSE_CATEGORIES.find((x) => x.value === c)?.label ?? c;

export const PAYMENT_METHODS = [
  { value: 'bank_transfer', label: 'Bank transfer' },
  { value: 'card', label: 'Card' },
  { value: 'cash', label: 'Cash' },
  { value: 'cheque', label: 'Cheque' },
  { value: 'personal', label: 'Paid personally' },
  { value: 'other', label: 'Other' },
] as const;
export const methodLabel = (m: string | null) => PAYMENT_METHODS.find((x) => x.value === m)?.label ?? '';

export function totalsByCategory(rows: { category: string; amount_pence: number }[]) {
  const m = new Map<string, number>();
  for (const r of rows) m.set(r.category, (m.get(r.category) ?? 0) + r.amount_pence);
  return [...m.entries()].map(([category, total]) => ({ category, label: categoryLabel(category), total })).sort((a, b) => b.total - a.total);
}
