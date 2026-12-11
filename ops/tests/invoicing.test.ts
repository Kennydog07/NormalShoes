import { describe, expect, it } from 'vitest';
import {
  billableVisits, dueDate, invoiceEmail, invoiceTotal, invoiceView, mileageAmount, monthPeriod, previousMonth, priceMileage,
  rechargeLine, totalsByCategory, visitLine,
} from '@/lib/domain/invoicing';

describe('invoice status', () => {
  it('drafts, unpaid, overdue, paid, void', () => {
    expect(invoiceView({ status: 'draft', due_date: null }, '2026-12-10').view).toBe('draft');
    expect(invoiceView({ status: 'issued', due_date: '2026-12-10' }, '2026-12-10')).toEqual({ view: 'unpaid', daysOverdue: 0 });
    expect(invoiceView({ status: 'issued', due_date: '2026-12-09' }, '2026-12-10')).toEqual({ view: 'overdue', daysOverdue: 1 });
    expect(invoiceView({ status: 'paid', due_date: '2026-01-01' }, '2026-12-10').view).toBe('paid');
    expect(invoiceView({ status: 'void', due_date: '2026-01-01' }, '2026-12-10').view).toBe('void');
  });
  it('is due 14 days after issue by default', () => {
    expect(dueDate('2026-12-10', 14)).toBe('2026-12-24');
    expect(dueDate('2026-12-25', 14)).toBe('2027-01-08');
  });
});

describe('building a draft', () => {
  const visits = [
    { id: 'a', booking_date: '2026-11-03', type: 'paid' as const, status: 'completed' },
    { id: 'b', booking_date: '2026-11-17', type: 'taster' as const, status: 'completed' },
    { id: 'c', booking_date: '2026-11-24', type: 'paid' as const, status: 'confirmed' },
    { id: 'd', booking_date: '2026-11-10', type: 'paid' as const, status: 'completed' },
    { id: 'e', booking_date: '2026-12-01', type: 'paid' as const, status: 'completed' },
  ];
  it('bills completed paid visits in the month, not tasters, not unfinished, not already billed', () => {
    expect(billableVisits(visits, new Set(['d']), monthPeriod('2026-11-15')).map((v) => v.id)).toEqual(['a']);
    expect(billableVisits(visits, new Set()).map((v) => v.id)).toEqual(['a', 'd', 'e']);
  });
  it('periods', () => {
    expect(monthPeriod('2026-11-15')).toEqual({ start: '2026-11-01', end: '2026-11-30', label: 'November 2026' });
    expect(previousMonth('2027-01-05').label).toBe('December 2026');
    expect(previousMonth('2027-01-05').start).toBe('2026-12-01');
  });
  it('describes lines in UK format and totals in pence', () => {
    const l1 = visitLine(visits[0], 14900);
    expect(l1).toMatchObject({ kind: 'visit', booking_id: 'a', description: 'Film afternoon, 03/11/2026', unit_pence: 14900 });
    const l2 = rechargeLine({ id: 'L', licence_number: 'PVSL-1', start_date: '2026-05-01', expiry_date: '2027-04-30', amount: 17600 });
    expect(l2.description).toBe('Public Video Screening Licence arranged on your behalf (PVSL-1), 01/05/2026 – 30/04/2027');
    expect(invoiceTotal([l1, l2, { quantity: 1.5, unit_pence: 1001 }])).toBe(14900 + 17600 + 1502);
  });
});

describe('invoice email', () => {
  it('has the number, amount, due date and bank details with the number as reference', () => {
    const e = invoiceEmail({
      businessName: 'Normal Shoes', number: 'INV-0007', homeName: 'The Laurels', totalPence: 47400, dueDate: '2026-12-24', periodLabel: 'November 2026',
      bank: { name: 'Starling', accountName: 'Normal Shoes', sortCode: '60-83-71', accountNumber: '12345678' },
    });
    expect(e.subject).toBe('Invoice INV-0007 from Normal Shoes (November 2026)');
    expect(e.text).toContain('Amount due: £474.00');
    expect(e.text).toContain('Due by: 24/12/2026');
    expect(e.text).toContain('Reference: INV-0007');
  });
  it('leaves out bank details that are not set', () => {
    const e = invoiceEmail({ businessName: 'NS', number: 'INV-0001', homeName: 'H', totalPence: 100, dueDate: '2026-12-24', periodLabel: null, bank: { name: null, accountName: null, sortCode: null, accountNumber: null } });
    expect(e.text).not.toContain('bank transfer');
  });
});

describe('mileage at HMRC rates', () => {
  it('45p up to 10,000 miles, 25p after, split across the threshold', () => {
    expect(mileageAmount(0, 46, 45, 25)).toBe(2070);
    expect(mileageAmount(9990, 20, 45, 25)).toBe(10 * 45 + 10 * 25);
    expect(mileageAmount(12000, 10, 45, 25)).toBe(250);
    expect(mileageAmount(0, 18.5, 45, 25)).toBe(833); // 832.5 rounds half up
  });
  it('resets on 6 April and carries on from what is already claimed', () => {
    const claims = priceMileage([
      { booking_id: 'y2', date: '2027-04-06', miles: 20 },
      { booking_id: 'y1b', date: '2027-04-05', miles: 20 },
      { booking_id: 'y1a', date: '2027-04-01', miles: 20 },
    ], { '2026-27': 9980 }, 45, 25);
    expect(claims.map((c) => [c.booking_id, c.taxYear, c.milesBefore, c.amount_pence])).toEqual([
      ['y1a', '2026-27', 9980, 20 * 45],
      ['y1b', '2026-27', 10000, 20 * 25],
      ['y2', '2027-28', 0, 20 * 45],
    ]);
  });
});

describe('expense totals', () => {
  it('groups by category, biggest first, with labels', () => {
    expect(totalsByCategory([{ category: 'mileage', amount_pence: 100 }, { category: 'licence', amount_pence: 17600 }, { category: 'mileage', amount_pence: 50 }]))
      .toEqual([{ category: 'licence', label: 'Normal Shoes – licence', total: 17600 }, { category: 'mileage', label: 'Mileage', total: 150 }]);
  });
});
