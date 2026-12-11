import { addMonths, isoDate, parts, ukTaxYear, type ISODate } from './dates';
import { categoryLabel, type ExpenseCategory } from './invoicing';
import { licenceStatus, rechargeAmount, type LicenceManager, type LicenceStatus } from './licence';

// ---------------------------------------------------------------------------
// Profit and loss
// ---------------------------------------------------------------------------

/**
 * cash: income counts when an invoice is paid (paid date), the default for sole traders' Self Assessment.
 * invoiced: income counts when an invoice is issued (issue date), whether or not it has been paid.
 * Expenses always count on the date they were spent. Void and draft invoices never count.
 */
export type Basis = 'cash' | 'invoiced';

export interface PlInvoice {
  id: string;
  status: 'draft' | 'issued' | 'paid' | 'void';
  issue_date: ISODate | null;
  paid_on: ISODate | null;
  total_pence: number;
  is_demo?: boolean;
  /** Set when the invoice is to a venue (a hired pop-up screening). */
  venue_id?: string | null;
}
export interface PlLine { invoice_id: string; kind: 'visit' | 'licence_recharge' | 'other'; amount_pence: number }
export interface PlExpense {
  spent_on: ISODate; category: ExpenseCategory; amount_pence: number; is_demo?: boolean;
  booking_id?: string | null; licence_id?: string | null; event_id?: string | null;
}
/**
 * A pop-up ticket sale. Its income counts on the day of the sale under both bases (the buyer has
 * paid; the ticketing site holds the money until it pays out), and the site's fee is an expense.
 */
export interface PlSale { sold_on: ISODate; gross_pence: number; fees_pence: number; refunded?: boolean; is_demo?: boolean }

/** Which part of the business an item belongs to. Shared costs (insurance, phone…) belong to neither. */
export type Venture = 'all' | 'care' | 'popup';
const POPUP_CATEGORIES: readonly string[] = ['venue_hire', 'film_hire', 'ticketing_fees', 'advertising'];
const CARE_CATEGORIES: readonly string[] = ['licence'];
export function invoiceVenture(i: Pick<PlInvoice, 'venue_id'>): 'care' | 'popup' {
  return i.venue_id ? 'popup' : 'care';
}
export function expenseVenture(e: PlExpense): 'care' | 'popup' | 'shared' {
  if (e.event_id || POPUP_CATEGORIES.includes(e.category)) return 'popup';
  if (e.booking_id || e.licence_id || CARE_CATEGORIES.includes(e.category)) return 'care';
  return 'shared';
}

/** Keep one venture's income and direct costs. Shared costs are left out and totalled, so they can be shown alongside. */
export function forVenture<D extends { invoices: PlInvoice[]; lines: PlLine[]; expenses: PlExpense[]; sales: PlSale[] }>(d: D, venture: Venture): D & { sharedCosts: number } {
  if (venture === 'all') return { ...d, sharedCosts: 0 };
  const invoices = d.invoices.filter((i) => invoiceVenture(i) === venture);
  const ids = new Set(invoices.map((i) => i.id));
  return {
    ...d,
    invoices,
    lines: d.lines.filter((l) => ids.has(l.invoice_id)),
    expenses: d.expenses.filter((e) => expenseVenture(e) === venture),
    sales: venture === 'popup' ? d.sales : [],
    sharedCosts: d.expenses.filter((e) => expenseVenture(e) === 'shared').reduce((n, e) => n + e.amount_pence, 0),
  };
}

export interface PlMonth {
  start: ISODate;
  /** Income split by what was billed. */
  visits: number;
  recharges: number;
  otherIncome: number;
  /** Pop-up ticket sales (refunds left out). */
  tickets: number;
  income: number;
  /** Expenses by category. */
  byCategory: Partial<Record<ExpenseCategory, number>>;
  expenses: number;
  profit: number;
}

export interface ProfitAndLoss {
  taxYear: { start: ISODate; end: ISODate; label: string };
  basis: Basis;
  months: PlMonth[];
  total: PlMonth;
  /** Normal Shoes licence position: what was paid out for homes' licences, against recharges billed. */
  licenceCosts: number;
  includesDemo: boolean;
}

/** The date an invoice's income falls on under each basis, or null if it doesn't count. */
export function incomeDate(inv: PlInvoice, basis: Basis): ISODate | null {
  if (basis === 'cash') return inv.status === 'paid' ? inv.paid_on : null;
  return inv.status === 'issued' || inv.status === 'paid' ? inv.issue_date : null;
}

const emptyMonth = (start: ISODate): PlMonth => ({ start, visits: 0, recharges: 0, otherIncome: 0, tickets: 0, income: 0, byCategory: {}, expenses: 0, profit: 0 });

/**
 * Monthly profit and loss for the UK tax year starting 6 April of startYear. Months run as calendar
 * months, except that the first holds 6-30 April and an extra row (April 1-5 of the next year) is
 * folded into the last, so the twelve rows add up to the tax year exactly.
 */
export function profitAndLoss(startYear: number, basis: Basis, invoices: PlInvoice[], lines: PlLine[], expenses: PlExpense[], sales: PlSale[] = []): ProfitAndLoss {
  const taxYear = ukTaxYear(isoDate(startYear, 4, 6));
  const months = Array.from({ length: 12 }, (_, i) => emptyMonth(addMonths(isoDate(startYear, 4, 1), i)));
  const monthIndex = (d: ISODate) => {
    if (d < taxYear.start || d > taxYear.end) return -1;
    const { y, m } = parts(d);
    const i = (y - startYear) * 12 + (m - 4);
    return Math.min(i, 11); // 1-5 April of the following year belongs to March's row
  };
  const linesBy = new Map<string, PlLine[]>();
  for (const l of lines) linesBy.set(l.invoice_id, [...(linesBy.get(l.invoice_id) ?? []), l]);

  let includesDemo = false;
  for (const inv of invoices) {
    const d = incomeDate(inv, basis);
    const i = d ? monthIndex(d) : -1;
    if (i < 0) continue;
    includesDemo ||= Boolean(inv.is_demo);
    const m = months[i];
    const ls = linesBy.get(inv.id) ?? [];
    const visits = ls.filter((l) => l.kind === 'visit').reduce((s, l) => s + l.amount_pence, 0);
    const recharges = ls.filter((l) => l.kind === 'licence_recharge').reduce((s, l) => s + l.amount_pence, 0);
    m.visits += visits;
    m.recharges += recharges;
    m.otherIncome += inv.total_pence - visits - recharges;
    m.income += inv.total_pence;
  }
  for (const e of expenses) {
    const i = monthIndex(e.spent_on);
    if (i < 0) continue;
    includesDemo ||= Boolean(e.is_demo);
    const m = months[i];
    m.byCategory[e.category] = (m.byCategory[e.category] ?? 0) + e.amount_pence;
    m.expenses += e.amount_pence;
  }
  for (const t of sales) {
    const i = t.refunded ? -1 : monthIndex(t.sold_on);
    if (i < 0) continue;
    includesDemo ||= Boolean(t.is_demo);
    const m = months[i];
    m.tickets += t.gross_pence;
    m.income += t.gross_pence;
    if (t.fees_pence) {
      m.byCategory.ticketing_fees = (m.byCategory.ticketing_fees ?? 0) + t.fees_pence;
      m.expenses += t.fees_pence;
    }
  }
  const total = emptyMonth(taxYear.start);
  for (const m of months) {
    m.profit = m.income - m.expenses;
    total.visits += m.visits; total.recharges += m.recharges; total.otherIncome += m.otherIncome; total.tickets += m.tickets; total.income += m.income;
    for (const [k, v] of Object.entries(m.byCategory) as [ExpenseCategory, number][]) total.byCategory[k] = (total.byCategory[k] ?? 0) + v;
    total.expenses += m.expenses;
  }
  total.profit = total.income - total.expenses;
  return { taxYear, basis, months, total, licenceCosts: total.byCategory.licence ?? 0, includesDemo };
}

// ---------------------------------------------------------------------------
// Self Assessment (SA103, self-employment) headings
// ---------------------------------------------------------------------------

/**
 * Which SA103 expense heading each category usually goes under. A guide, not tax advice: equipment
 * in particular is a capital allowance under traditional accounting, and an expense under the cash basis.
 */
export const SA103_HEADINGS: Record<ExpenseCategory, string> = {
  mileage: 'Car, van and travel expenses',
  travel_other: 'Car, van and travel expenses',
  insurance: 'Rent, rates, power and insurance costs',
  repairs: 'Repairs and maintenance of property and equipment',
  phone_internet: 'Phone, fax, stationery and other office costs',
  software: 'Phone, fax, stationery and other office costs',
  bank_fees: 'Bank, credit card and other financial charges',
  equipment: 'Equipment (cash basis expense, or capital allowances)',
  licence: 'Other allowable business expenses',
  venue_hire: 'Rent, rates, power and insurance costs',
  film_hire: 'Other allowable business expenses',
  advertising: 'Advertising costs',
  ticketing_fees: 'Bank, credit card and other financial charges',
  films_media: 'Other allowable business expenses',
  dbs: 'Other allowable business expenses',
  training: 'Other allowable business expenses',
  other: 'Other allowable business expenses',
};

/** Expense totals grouped by SA103 heading, largest first. */
export function saSummary(pl: ProfitAndLoss): { heading: string; amount: number; categories: string[] }[] {
  const by = new Map<string, { amount: number; categories: string[] }>();
  for (const [cat, amount] of Object.entries(pl.total.byCategory) as [ExpenseCategory, number][]) {
    if (!amount) continue;
    const h = SA103_HEADINGS[cat] ?? 'Other allowable business expenses';
    const row = by.get(h) ?? { amount: 0, categories: [] };
    row.amount += amount;
    row.categories.push(categoryLabel(cat));
    by.set(h, row);
  }
  return [...by.entries()].map(([heading, r]) => ({ heading, ...r })).sort((a, b) => b.amount - a.amount);
}

// ---------------------------------------------------------------------------
// CSV
// ---------------------------------------------------------------------------

export type Cell = string | number | boolean | null | undefined;

/**
 * RFC 4180 CSV with a UTF-8 byte-order mark (so Excel reads £ and accents), CRLF line ends, and text
 * that a spreadsheet would run as a formula (starting = + - @ or a tab) made safe with a leading quote.
 */
export function toCsv(rows: Cell[][], { guardFormulas = true }: { guardFormulas?: boolean } = {}): string {
  const cell = (v: Cell): string => {
    if (v === null || v === undefined) return '';
    if (typeof v === 'number') return Number.isFinite(v) ? String(v) : '';
    if (typeof v === 'boolean') return v ? 'true' : 'false';
    let s = String(v);
    if (guardFormulas && /^[=+\-@\t\r]/.test(s)) s = `'${s}`;
    return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return '﻿' + rows.map((r) => r.map(cell).join(',')).join('\r\n') + '\r\n';
}

/** Pence as pounds for a CSV: 14900 → 149.00 (a number, so spreadsheets can sum it). */
export const pounds = (pence: number | null | undefined): number | null => (pence == null ? null : Math.round(pence) / 100);

export function plCsv(pl: ProfitAndLoss, monthLabel: (d: ISODate) => string, ventureLabel?: string): string {
  const cats = (Object.keys(SA103_HEADINGS) as ExpenseCategory[]).filter((c) => pl.total.byCategory[c]);
  const row = (label: string, m: PlMonth): Cell[] => [
    label, pounds(m.visits), pounds(m.recharges), pounds(m.tickets), pounds(m.otherIncome), pounds(m.income),
    ...cats.map((c) => pounds(m.byCategory[c] ?? 0)), pounds(m.expenses), pounds(m.profit),
  ];
  return toCsv([
    [`Profit and loss, tax year ${pl.taxYear.label} (${pl.basis === 'cash' ? 'cash basis: income when paid' : 'invoiced basis: income when issued'}; ticket sales count on the day sold)${ventureLabel ? `. ${ventureLabel} only, without shared costs: not for your tax return` : ''}`],
    ['Month', 'Visits', 'Licence recharges', 'Pop-up tickets', 'Other income', 'Total income', ...cats.map(categoryLabel), 'Total expenses', 'Profit'],
    ...pl.months.map((m) => row(monthLabel(m.start), m)),
    row('Total', pl.total),
    [],
    ['Self Assessment (SA103) summary. A guide only: check with your accountant or HMRC.'],
    ['Turnover', pounds(pl.total.income)],
    ...saSummary(pl).map((s) => [s.heading, pounds(s.amount), s.categories.join('; ')]),
    ['Total allowable expenses', pounds(pl.total.expenses)],
    ['Net profit', pounds(pl.total.profit)],
  ]);
}

// ---------------------------------------------------------------------------
// Visits
// ---------------------------------------------------------------------------

export interface VisitRow { date: ISODate; home: string; type: 'taster' | 'paid'; audience: number | null; films: number }

export function visitsByMonth(rows: VisitRow[], months: ISODate[]) {
  return months.map((start) => {
    const end = addMonths(start, 1);
    const inMonth = rows.filter((r) => r.date >= start && r.date < end);
    return { start, visits: inMonth.length, tasters: inMonth.filter((r) => r.type === 'taster').length, audience: inMonth.reduce((s, r) => s + (r.audience ?? 0), 0) };
  });
}

export function visitsByHome(rows: VisitRow[]) {
  const by = new Map<string, { home: string; visits: number; tasters: number; audience: number; films: number; last: ISODate }>();
  for (const r of rows) {
    const h = by.get(r.home) ?? { home: r.home, visits: 0, tasters: 0, audience: 0, films: 0, last: r.date };
    h.visits++; if (r.type === 'taster') h.tasters++;
    h.audience += r.audience ?? 0; h.films += r.films;
    if (r.date > h.last) h.last = r.date;
    by.set(r.home, h);
  }
  return [...by.values()].sort((a, b) => b.visits - a.visits || a.home.localeCompare(b.home));
}

// ---------------------------------------------------------------------------
// Licences
// ---------------------------------------------------------------------------

export interface ReportLicence {
  managed_by: LicenceManager;
  start_date: ISODate;
  expiry_date: ISODate;
  cost_pence: number | null;
  amount_paid_pence: number | null;
  recharge: 'none' | 'at_cost' | 'fixed_fee';
  recharge_fee_pence: number | null;
  recharged_at: string | null;
}

export const LICENCE_STATUSES: { value: LicenceStatus; label: string }[] = [
  { value: 'valid', label: 'Valid' },
  { value: 'expiring', label: 'Expiring soon' },
  { value: 'expired', label: 'Expired' },
  { value: 'not_started', label: 'Not started yet' },
];

/** Counts by status and manager, and money paid and recharged, for the licence report. */
export function licenceReport(licences: ReportLicence[], today: ISODate, warnDays: number) {
  const managers: LicenceManager[] = ['home', 'normal_shoes'];
  const counts = Object.fromEntries(LICENCE_STATUSES.map((s) => [s.value, { home: 0, normal_shoes: 0 }])) as Record<LicenceStatus, Record<LicenceManager, number>>;
  const money = Object.fromEntries(managers.map((m) => [m, { cost: 0, paid: 0, recharge: 0, recharged: 0, toRecharge: 0 }])) as Record<LicenceManager, { cost: number; paid: number; recharge: number; recharged: number; toRecharge: number }>;
  for (const l of licences) {
    counts[licenceStatus(l, today, warnDays)][l.managed_by]++;
    const m = money[l.managed_by];
    m.cost += l.cost_pence ?? 0;
    m.paid += l.amount_paid_pence ?? 0;
    const r = rechargeAmount(l);
    m.recharge += r;
    if (l.recharged_at) m.recharged += r; else m.toRecharge += r;
  }
  return { counts, money };
}

/** Income and expenses for each calendar month starting at the given month starts, on the chosen basis. */
export function monthlyMoney(monthStarts: ISODate[], basis: Basis, invoices: PlInvoice[], expenses: PlExpense[], sales: PlSale[] = []) {
  const idx = (d: ISODate | null) => {
    if (!d) return -1;
    for (let i = monthStarts.length - 1; i >= 0; i--) if (d >= monthStarts[i]) return d < addMonths(monthStarts[i], 1) ? i : -1;
    return -1;
  };
  const out = monthStarts.map((start) => ({ start, income: 0, expenses: 0, profit: 0 }));
  for (const inv of invoices) { const i = idx(incomeDate(inv, basis)); if (i >= 0) out[i].income += inv.total_pence; }
  for (const e of expenses) { const i = idx(e.spent_on); if (i >= 0) out[i].expenses += e.amount_pence; }
  for (const t of sales) { const i = t.refunded ? -1 : idx(t.sold_on); if (i >= 0) { out[i].income += t.gross_pence; out[i].expenses += t.fees_pence; } }
  for (const m of out) m.profit = m.income - m.expenses;
  return out;
}

/** Sums income and expenses over a date range (inclusive) on the chosen basis. */
export function moneyBetween(start: ISODate, end: ISODate, basis: Basis, invoices: PlInvoice[], expenses: PlExpense[], sales: PlSale[] = []) {
  const inR = (d: ISODate | null) => Boolean(d && d >= start && d <= end);
  const sold = sales.filter((t) => !t.refunded && inR(t.sold_on));
  const income = invoices.filter((i) => inR(incomeDate(i, basis))).reduce((s, i) => s + i.total_pence, 0) + sold.reduce((s, t) => s + t.gross_pence, 0);
  const spent = expenses.filter((e) => inR(e.spent_on)).reduce((s, e) => s + e.amount_pence, 0) + sold.reduce((s, t) => s + t.fees_pence, 0);
  return { income, expenses: spent, profit: income - spent };
}
