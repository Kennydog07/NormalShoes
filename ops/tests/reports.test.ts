import { describe, expect, it } from 'vitest';
import { tableCsv } from '@/lib/backup';
import { imageFormat } from '@/lib/logo';
import { fmtMonth } from '@/lib/domain/dates';
import { fmtMoneyShort } from '@/lib/domain/money';
import {
  forVenture, incomeDate, licenceReport, monthlyMoney, moneyBetween, plCsv, profitAndLoss, saSummary, toCsv, visitsByHome, visitsByMonth,
  type PlExpense, type PlInvoice, type PlLine, type PlSale,
} from '@/lib/domain/reports';

const inv = (id: string, status: PlInvoice['status'], issue: string | null, paid: string | null, total: number, is_demo = false): PlInvoice =>
  ({ id, status, issue_date: issue, paid_on: paid, total_pence: total, is_demo });

const invoices: PlInvoice[] = [
  inv('a', 'paid', '2026-04-20', '2026-05-02', 14900 + 14667),  // visit + recharge, issued April, paid May
  inv('b', 'issued', '2026-06-10', null, 29800),                // unpaid
  inv('c', 'void', '2026-06-11', null, 14900),                  // never counts
  inv('d', 'paid', '2026-03-30', '2026-04-05', 14900),          // paid on 5 April: the previous tax year
  inv('e', 'paid', '2027-03-28', '2027-04-05', 14900),          // paid on 5 April 2027: last day of 2026-27
  inv('f', 'draft', null, null, 14900),
];
const lines: PlLine[] = [
  { invoice_id: 'a', kind: 'visit', amount_pence: 14900 },
  { invoice_id: 'a', kind: 'licence_recharge', amount_pence: 14667 },
  { invoice_id: 'b', kind: 'visit', amount_pence: 29800 },
  { invoice_id: 'e', kind: 'visit', amount_pence: 14900 },
];
const expenses: PlExpense[] = [
  { spent_on: '2026-04-06', category: 'mileage', amount_pence: 900 },
  { spent_on: '2026-04-05', category: 'mileage', amount_pence: 999 },      // previous tax year
  { spent_on: '2026-05-01', category: 'licence', amount_pence: 14667 },
  { spent_on: '2026-05-15', category: 'insurance', amount_pence: 12000 },
  { spent_on: '2026-07-01', category: 'phone_internet', amount_pence: 1500 },
  { spent_on: '2026-07-02', category: 'software', amount_pence: 500 },
];

describe('profit and loss', () => {
  it('counts income when paid on the cash basis', () => {
    const pl = profitAndLoss(2026, 'cash', invoices, lines, expenses);
    expect(pl.taxYear.label).toBe('2026-27');
    expect(pl.total.income).toBe(14900 + 14667 + 14900);
    expect(pl.months[1].income).toBe(14900 + 14667); // May
    expect(pl.months[1].visits).toBe(14900);
    expect(pl.months[1].recharges).toBe(14667);
    expect(pl.months[11].income).toBe(14900); // 5 April 2027 folds into March's row
  });

  it('counts income when issued on the invoiced basis, never drafts or voids', () => {
    const pl = profitAndLoss(2026, 'invoiced', invoices, lines, expenses);
    expect(pl.months[0].income).toBe(14900 + 14667); // April
    expect(pl.months[2].income).toBe(29800);         // June, unpaid but issued
    expect(pl.total.income).toBe(14900 + 14667 + 29800 + 14900);
  });

  it('keeps the 6 April boundary for expenses and works out profit', () => {
    const pl = profitAndLoss(2026, 'cash', invoices, lines, expenses);
    expect(pl.total.expenses).toBe(900 + 14667 + 12000 + 1500 + 500);
    expect(pl.total.byCategory.mileage).toBe(900);
    expect(pl.total.profit).toBe(pl.total.income - pl.total.expenses);
    expect(pl.licenceCosts).toBe(14667);
    expect(pl.months.reduce((s, m) => s + m.profit, 0)).toBe(pl.total.profit);
  });

  it('notices demo data', () => {
    expect(profitAndLoss(2026, 'cash', invoices, lines, expenses).includesDemo).toBe(false);
    expect(profitAndLoss(2026, 'cash', [inv('x', 'paid', '2026-05-01', '2026-05-01', 100, true)], [], []).includesDemo).toBe(true);
  });

  it('income date per basis', () => {
    expect(incomeDate(invoices[0], 'cash')).toBe('2026-05-02');
    expect(incomeDate(invoices[0], 'invoiced')).toBe('2026-04-20');
    expect(incomeDate(invoices[1], 'cash')).toBeNull();
    expect(incomeDate(invoices[2], 'invoiced')).toBeNull();
  });

  it('groups expenses under SA103 headings', () => {
    const sa = saSummary(profitAndLoss(2026, 'cash', invoices, lines, expenses));
    const office = sa.find((s) => s.heading.startsWith('Phone, fax'));
    expect(office).toMatchObject({ amount: 2000 });
    expect(office!.categories).toEqual(expect.arrayContaining(['Phone and internet', 'Software and subscriptions']));
    expect(sa[0].heading).toBe('Other allowable business expenses'); // the licence, largest
  });

  it('writes a P&L CSV with months, totals and the SA103 summary', () => {
    const csv = plCsv(profitAndLoss(2026, 'cash', invoices, lines, expenses), fmtMonth);
    expect(csv.startsWith('﻿')).toBe(true);
    expect(csv).toContain('Month,Visits,Licence recharges,Pop-up tickets,Other income,Total income,Mileage');
    expect(csv).toContain('May 2026,149,146.67,0,0,295.67');
    expect(csv).toContain('Turnover,444.67');
    expect(csv).toContain('Net profit,');
  });
});

describe('monthly figures for the dashboard', () => {
  it('splits by calendar month and sums a range', () => {
    const m = monthlyMoney(['2026-04-01', '2026-05-01', '2026-06-01'], 'cash', invoices, expenses);
    expect(m.map((x) => x.income)).toEqual([14900, 14900 + 14667, 0]);
    expect(m[0].expenses).toBe(900 + 999);
    expect(moneyBetween('2026-04-06', '2026-06-30', 'cash', invoices, expenses)).toEqual({ income: 14900 + 14667, expenses: 900 + 14667 + 12000, profit: 14900 + 14667 - (900 + 14667 + 12000) });
  });
});

describe('CSV', () => {
  it('quotes, escapes and guards against spreadsheet formulas', () => {
    expect(toCsv([['a,b', 'say "hi"', 'line\nbreak', 12.5, null, true]])).toBe('﻿"a,b","say ""hi""","line\nbreak",12.5,,true\r\n');
    expect(toCsv([['=SUM(A1)', '-1', '@x', -3]])).toBe("﻿'=SUM(A1),'-1,'@x,-3\r\n");
    expect(toCsv([['=SUM(A1)']], { guardFormulas: false })).toBe('﻿=SUM(A1)\r\n');
  });

  it('backs up every column exactly, with lists as JSON', () => {
    const csv = tableCsv([{ id: '1', alert_days: [60, 30, 7], notes: '=not a formula' }, { id: '2', extra: 'x' }]);
    expect(csv).toBe('﻿id,alert_days,notes,extra\r\n1,"[60,30,7]",=not a formula,\r\n2,,,x\r\n');
  });
});

describe('visits', () => {
  const rows = [
    { date: '2026-11-03', home: 'Seaview', type: 'paid' as const, audience: 20, films: 2 },
    { date: '2026-11-20', home: 'Laurels', type: 'taster' as const, audience: 10, films: 1 },
    { date: '2026-12-01', home: 'Seaview', type: 'paid' as const, audience: null, films: 1 },
  ];
  it('by month and by home', () => {
    expect(visitsByMonth(rows, ['2026-11-01', '2026-12-01']).map((m) => [m.visits, m.tasters, m.audience])).toEqual([[2, 1, 30], [1, 0, 0]]);
    expect(visitsByHome(rows)[0]).toEqual({ home: 'Seaview', visits: 2, tasters: 0, audience: 20, films: 3, last: '2026-12-01' });
  });
});

describe('licence report', () => {
  it('counts by status and manager and adds up money', () => {
    const base = { cost_pence: 14667, amount_paid_pence: null, recharge: 'none' as const, recharge_fee_pence: null, recharged_at: null };
    const r = licenceReport([
      { ...base, managed_by: 'home', start_date: '2026-05-01', expiry_date: '2027-04-30' },
      { ...base, managed_by: 'home', start_date: '2025-05-01', expiry_date: '2026-04-30' },
      { ...base, managed_by: 'normal_shoes', start_date: '2026-05-01', expiry_date: '2027-04-30', amount_paid_pence: 14667, recharge: 'at_cost', recharged_at: '2026-06-01T00:00:00Z' },
      { ...base, managed_by: 'normal_shoes', start_date: '2026-05-01', expiry_date: '2026-12-31', amount_paid_pence: 25000, recharge: 'fixed_fee', recharge_fee_pence: 5000 },
    ], '2026-12-11', 60);
    expect(r.counts.valid).toEqual({ home: 1, normal_shoes: 1 });
    expect(r.counts.expired).toEqual({ home: 1, normal_shoes: 0 });
    expect(r.counts.expiring).toEqual({ home: 0, normal_shoes: 1 });
    expect(r.money.normal_shoes).toMatchObject({ paid: 39667, recharged: 14667, toRecharge: 5000 });
  });
});

describe('logo and formatting', () => {
  it('recognises PNG and JPEG by their bytes', () => {
    expect(imageFormat(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d]))).toBe('png');
    expect(imageFormat(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]))).toBe('jpg');
    expect(imageFormat(new Uint8Array([0x47, 0x49, 0x46]))).toBeNull();
  });
  it('short money for chart axes', () => {
    expect(fmtMoneyShort(0)).toBe('£0');
    expect(fmtMoneyShort(95000)).toBe('£950');
    expect(fmtMoneyShort(120000)).toBe('£1.2k');
    expect(fmtMoneyShort(1500000)).toBe('£15k');
    expect(fmtMoneyShort(200000)).toBe('£2k');
  });
});

describe('pop-up money in the accounts', () => {
  const hired: PlInvoice = { ...inv('h', 'paid', '2026-08-01', '2026-08-10', 25000), venue_id: 'venue-1' };
  const allInvoices = [...invoices, hired];
  const allLines: PlLine[] = [...lines, { invoice_id: 'h', kind: 'other', amount_pence: 25000 }];
  const popCosts: PlExpense[] = [
    { spent_on: '2026-08-02', category: 'venue_hire', amount_pence: 9000 },
    { spent_on: '2026-08-03', category: 'equipment', amount_pence: 3000, event_id: 'ev-1' }, // linked to a screening
  ];
  const allExpenses = [...expenses, ...popCosts];
  const sales: PlSale[] = [
    { sold_on: '2026-09-01', gross_pence: 1600, fees_pence: 80 },
    { sold_on: '2026-09-02', gross_pence: 800, fees_pence: 40, refunded: true },     // refunded: not counted
    { sold_on: '2026-03-01', gross_pence: 800, fees_pence: 40 },                     // previous tax year
  ];
  const d = { invoices: allInvoices, lines: allLines, expenses: allExpenses, sales };

  it('counts ticket income on the day sold and ticketing fees as a cost', () => {
    const pl = profitAndLoss(2026, 'cash', allInvoices, allLines, allExpenses, sales);
    const sep = pl.months.find((m) => m.start.startsWith('2026-09'))!;
    expect(sep.tickets).toBe(1600);
    expect(sep.byCategory.ticketing_fees).toBe(80);
    expect(pl.total.tickets).toBe(1600);
  });

  it('splits the business by venture, leaving shared costs out of both', () => {
    const pop = forVenture(d, 'popup');
    expect(pop.invoices.map((i) => i.id)).toEqual(['h']);
    expect(pop.expenses.map((e) => e.category)).toEqual(['venue_hire', 'equipment']);
    expect(pop.sales).toHaveLength(3);
    const care = forVenture(d, 'care');
    expect(care.invoices.map((i) => i.id)).not.toContain('h');
    expect(care.expenses.map((e) => e.category)).toEqual(['licence']);
    expect(care.sales).toHaveLength(0);
    expect(care.sharedCosts).toBe(900 + 999 + 12000 + 1500 + 500);
    // The whole business is everything: what the Self Assessment uses.
    const all = forVenture(d, 'all');
    expect(all.expenses).toHaveLength(allExpenses.length);
    expect(all.sharedCosts).toBe(0);
  });

  it('labels a venture P&L CSV as not for the tax return', () => {
    const p = forVenture(d, 'popup');
    const csv = plCsv(profitAndLoss(2026, 'cash', p.invoices, p.lines, p.expenses, p.sales), fmtMonth, 'Pop-up cinema');
    expect(csv).toContain('Pop-up cinema only, without shared costs: not for your tax return');
  });
});
