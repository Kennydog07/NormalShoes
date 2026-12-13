import { describe, expect, it } from 'vitest';
import { DEFAULT_PVSL_TARIFF, expiryAlerts, groupSize, licenceStatus, renewalsDue, suggestBand, type LicenceLike } from '@/lib/domain/licence';
import { licenceYearFor, renewalSeason } from '@/lib/domain/dates';

describe('PVSL band suggestion from residents + staff', () => {
  it.each([
    [1, '1–249'], [60, '1–249'], [249, '1–249'], [250, '250–749'], [749, '250–749'],
    [750, '750–1,249'], [1249, '750–1,249'], [1250, '1,250–1,999'], [1999, '1,250–1,999'], [2000, '2,000+'], [5000, '2,000+'],
  ])('%i people -> %s', (n, label) => {
    expect(suggestBand(n, DEFAULT_PVSL_TARIFF)?.label).toBe(label);
  });

  it('prices the bands from the tariff (2,000+ is a quotation)', () => {
    expect(suggestBand(100, DEFAULT_PVSL_TARIFF)?.price_pence).toBe(14667);
    expect(suggestBand(2500, DEFAULT_PVSL_TARIFF)?.price_pence).toBeNull();
  });

  it('adds residents and staff, falling back to beds', () => {
    expect(groupSize({ residents: 40, staff_count: 55 })).toBe(95);
    expect(groupSize({ beds: 60, staff_count: 70 })).toBe(130);
    expect(groupSize({})).toBeNull();
    expect(suggestBand(groupSize({ residents: 120, staff_count: 140 }), DEFAULT_PVSL_TARIFF)?.label).toBe('250–749');
  });

  it('uses an edited tariff', () => {
    const custom = [{ label: 'Small', min_size: 1, max_size: 99, price_pence: 1000 }, { label: 'Large', min_size: 100, max_size: null, price_pence: 2000 }];
    expect(suggestBand(150, custom)?.label).toBe('Large');
  });

  it('returns null for unknown size', () => {
    expect(suggestBand(null, DEFAULT_PVSL_TARIFF)).toBeNull();
  });
});

const lic = (over: Partial<LicenceLike>): LicenceLike => ({
  id: 'x', home_id: 'c', type: 'PVSL', counts_as_pvsl: true, start_date: '2026-05-01', expiry_date: '2027-04-30',
  copy_file_path: 'f', copy_received_on: null, managed_by: 'home', ...over,
});

describe('licence expiry alerts at 60, 30 and 7 days', () => {
  const expiry = '2027-04-30';
  it('no alert more than 60 days out', () => {
    expect(expiryAlerts([lic({ expiry_date: expiry })], '2027-02-28')).toHaveLength(0); // 61 days
  });
  it('60-day alert', () => {
    const [a] = expiryAlerts([lic({ expiry_date: expiry })], '2027-03-01'); // 60 days
    expect(a.days_left).toBe(60);
    expect(a.threshold).toBe(60);
    expect(a.severity).toBe('info');
  });
  it('30-day alert', () => {
    const [a] = expiryAlerts([lic({ expiry_date: expiry })], '2027-04-05'); // 25 days
    expect(a.threshold).toBe(30);
    expect(a.severity).toBe('warning');
  });
  it('7-day alert is urgent', () => {
    const [a] = expiryAlerts([lic({ expiry_date: expiry })], '2027-04-23');
    expect(a.threshold).toBe(7);
    expect(a.severity).toBe('urgent');
  });
  it('expired licences are urgent', () => {
    const [a] = expiryAlerts([lic({ expiry_date: expiry })], '2027-05-02');
    expect(a.days_left).toBe(-2);
    expect(a.threshold).toBeNull();
    expect(a.severity).toBe('urgent');
  });
  it('tells Callum to renew when Normal Shoes manages, and to chase the home otherwise', () => {
    const alerts = expiryAlerts([lic({ id: 'ns', managed_by: 'normal_shoes' }), lic({ id: 'h', home_id: 'd', managed_by: 'home' })], '2027-04-10');
    expect(alerts.find((a) => a.licence_id === 'ns')!.action).toMatch(/Renew with Filmbank/);
    expect(alerts.find((a) => a.licence_id === 'h')!.action).toMatch(/Chase the home/);
  });
  it('a renewed licence stops alerting', () => {
    const old = lic({ id: 'old' });
    const renewed = lic({ id: 'new', start_date: '2027-05-01', expiry_date: '2028-04-30' });
    expect(expiryAlerts([old, renewed], '2027-04-10')).toHaveLength(0);
  });
  it('respects custom lead times', () => {
    expect(expiryAlerts([lic({})], '2027-03-20', [14])).toHaveLength(0);
    expect(expiryAlerts([lic({})], '2027-04-20', [14])[0].threshold).toBe(14);
  });
  it('licence status', () => {
    expect(licenceStatus(lic({}), '2026-04-30')).toBe('not_started');
    expect(licenceStatus(lic({}), '2026-12-10')).toBe('valid');
    expect(licenceStatus(lic({}), '2027-04-01')).toBe('expiring');
    expect(licenceStatus(lic({}), '2027-05-01')).toBe('expired');
  });
});

describe('licence year and renewal season', () => {
  it('licence year runs 1 May to 30 April', () => {
    expect(licenceYearFor('2026-12-10')).toEqual({ start: '2026-05-01', end: '2027-04-30' });
    expect(licenceYearFor('2027-04-30')).toEqual({ start: '2026-05-01', end: '2027-04-30' });
    expect(licenceYearFor('2027-05-01')).toEqual({ start: '2027-05-01', end: '2028-04-30' });
  });
  it('renewal season opens on 1 March', () => {
    expect(renewalSeason('2027-02-28').open).toBe(false);
    expect(renewalSeason('2027-03-01')).toEqual({ open: true, expiry: '2027-04-30', opensOn: '2027-03-01' });
    expect(renewalSeason('2027-05-01').expiry).toBe('2028-04-30');
  });
  it('renewals view splits by manager', () => {
    const r = renewalsDue([
      lic({ id: 'a', managed_by: 'normal_shoes' }), lic({ id: 'b', home_id: 'b', managed_by: 'home' }),
      lic({ id: 'c', home_id: 'c2', expiry_date: '2027-01-31' }),
    ], '2027-03-02');
    expect(r.normal_shoes.map((l) => l.id)).toEqual(['a']);
    expect(r.home.map((l) => l.id)).toEqual(['b']);
  });
});

import { normalShoesSummary, rechargeAmount } from '@/lib/domain/licence';

describe('Normal Shoes recharges', () => {
  const base = { managed_by: 'normal_shoes' as const, amount_paid_pence: 17600, recharge_fee_pence: null, recharged_at: null };
  it('at cost recharges what was paid', () => expect(rechargeAmount({ ...base, recharge: 'at_cost' })).toBe(17600));
  it('fixed fee recharges the fee', () => expect(rechargeAmount({ ...base, recharge: 'fixed_fee', recharge_fee_pence: 20000 })).toBe(20000));
  it('home-managed licences never recharge', () => expect(rechargeAmount({ ...base, managed_by: 'home', recharge: 'at_cost' })).toBe(0));
  it('summary splits recharged and outstanding', () => {
    const s = normalShoesSummary([
      { ...base, recharge: 'at_cost', recharged_at: '2026-06-01T00:00:00Z' },
      { ...base, recharge: 'at_cost' },
      { ...base, recharge: 'none' },
      { ...base, managed_by: 'home', recharge: 'none' },
    ]);
    expect(s).toEqual({ count: 3, paid: 52800, recharged: 17600, outstanding: 17600 });
  });
});
