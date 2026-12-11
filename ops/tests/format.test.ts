import { describe, expect, it } from 'vitest';
import { addMonths, fmtDate, parseUKDate, todayLondon, ukTaxYear, addMinutesToTime } from '@/lib/domain/dates';
import { fmtMoney, parsePounds } from '@/lib/domain/money';
import { contractSections, HOME_LICENCE_CLAUSE } from '@/lib/domain/contract';

describe('UK formats', () => {
  it('formats dates as DD/MM/YYYY', () => expect(fmtDate('2026-12-03')).toBe('03/12/2026'));
  it('parses UK typed dates', () => {
    expect(parseUKDate('3/12/26')).toBe('2026-12-03');
    expect(parseUKDate('31/02/2027')).toBeNull();
  });
  it('today is London time (BST evening is still the same UK day)', () => {
    expect(todayLondon(new Date('2026-07-01T23:30:00Z'))).toBe('2026-07-02');
    expect(todayLondon(new Date('2026-12-31T23:30:00Z'))).toBe('2026-12-31');
  });
  it('money in pence', () => {
    expect(fmtMoney(14900)).toBe('£149.00');
    expect(parsePounds('£1,250.5')).toBe(125050);
    expect(parsePounds('abc')).toBeNull();
  });
  it('tax year 6 April - 5 April', () => {
    expect(ukTaxYear('2027-04-05').label).toBe('2026-27');
    expect(ukTaxYear('2027-04-06').label).toBe('2027-28');
  });
  it('month arithmetic clamps', () => expect(addMonths('2027-01-31', 1)).toBe('2027-02-28'));
  it('adds visit duration', () => expect(addMinutesToTime('14:00', 180)).toBe('17:00'));
});

describe('contract template', () => {
  const base = {
    businessName: 'Normal Shoes', homeName: 'Seaview House', homeAddress: '1 Marine Parade',
    termStart: '2026-12-01', termEnd: '2027-11-30', pricePence: 14900, paymentTermsDays: 14, cancellationTerms: 'Seven days.',
  };
  it('uses the home-held licence clause by default', () => {
    const s = contractSections({ ...base, licenceVariant: 'home' });
    expect(s.find((x) => x.heading.includes('Licensing'))!.body).toBe(HOME_LICENCE_CLAUSE);
  });
  it('swaps in the Normal Shoes clause with recharge terms', () => {
    const s = contractSections({ ...base, licenceVariant: 'normal_shoes', rechargeTerms: 'Recharged at cost.' });
    const body = s.find((x) => x.heading.includes('Licensing'))!.body;
    expect(body).toMatch(/Normal Shoes will arrange a Filmbank Public Video Screening Licence/);
    expect(body).toMatch(/in the Client’s name/);
    expect(body).toMatch(/Recharged at cost\./);
    expect(body).not.toBe(HOME_LICENCE_CLAUSE);
  });
  it('states price and not VAT registered', () => {
    const s = contractSections({ ...base, licenceVariant: 'home' });
    expect(s[2].body).toMatch(/£149\.00/);
    expect(s[2].body).toMatch(/not VAT registered/);
  });
});
