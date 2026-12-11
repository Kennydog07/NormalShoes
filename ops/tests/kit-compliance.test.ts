import { describe, expect, it } from 'vitest';
import { bestDbs, fmtCover, parseCover, complianceAlerts, currentPublicLiability, dbsStatus, patStatus, policyRenewed, unsafeForVisit, type EquipmentLike } from '@/lib/domain/kit-compliance';

const T = '2026-12-11';
const item = (o: Partial<EquipmentLike> = {}): EquipmentLike => ({ id: 'e1', name: 'Projector', kit_id: 'k1', needs_pat: true, pat_interval_months: null, status: 'in_service', ...o });

describe('PAT status', () => {
  it('is due 12 months after the last pass by default', () => {
    const s = patStatus(item(), [{ tested_on: '2026-01-20', result: 'pass' }], T);
    expect(s.nextDue).toBe('2027-01-20');
    expect(s.state).toBe('ok');
    expect(s.daysLeft).toBe(40);
  });
  it('is due soon within 30 days, overdue after, on the item’s own interval', () => {
    expect(patStatus(item(), [{ tested_on: '2026-01-05', result: 'pass' }], T).state).toBe('due_soon');
    expect(patStatus(item(), [{ tested_on: '2025-12-10', result: 'pass' }], T).state).toBe('overdue');
    expect(patStatus(item({ pat_interval_months: 24 }), [{ tested_on: '2025-12-10', result: 'pass' }], T).state).toBe('ok');
    expect(patStatus(item(), [{ tested_on: '2026-06-10', result: 'pass' }], T, 6).state).toBe('overdue');
  });
  it('the newest test decides: a fail after a pass is failed; a pass after a fail is fine', () => {
    expect(patStatus(item(), [{ tested_on: '2026-06-01', result: 'pass' }, { tested_on: '2026-11-01', result: 'fail' }], T).state).toBe('failed');
    expect(patStatus(item(), [{ tested_on: '2026-11-01', result: 'fail' }, { tested_on: '2026-11-20', result: 'pass' }], T).state).toBe('ok');
  });
  it('handles untested, not-needed, repair and retired items', () => {
    expect(patStatus(item(), [], T).state).toBe('never_tested');
    expect(patStatus(item({ needs_pat: false }), [], T).state).toBe('not_needed');
    expect(patStatus(item({ status: 'repair' }), [{ tested_on: '2026-11-20', result: 'pass' }], T).state).toBe('failed');
    expect(patStatus(item({ status: 'retired' }), [], T).state).toBe('retired');
    expect(unsafeForVisit(patStatus(item(), [], T))).toBe(true);
    expect(unsafeForVisit(patStatus(item({ needs_pat: false }), [], T))).toBe(false);
  });
});

const pol = (o: Record<string, unknown> = {}) => ({ id: 'p1', kind: 'public_liability', insurer: 'Acme', cover_pence: 500000000, start_date: '2026-03-01', end_date: '2027-02-28', certificate_path: 'x', ...o });

describe('insurance', () => {
  it('finds the current public liability policy', () => {
    expect(currentPublicLiability([pol({ end_date: '2026-12-01' }), pol({ id: 'p2' })], T)?.id).toBe('p2');
    expect(currentPublicLiability([pol({ kind: 'equipment' })], T)).toBeNull();
  });
  it('treats a policy starting the day after as its renewal', () => {
    const old = pol();
    expect(policyRenewed(old, [old, pol({ id: 'p2', start_date: '2027-03-01', end_date: '2028-02-29' })])).toBe(true);
    expect(policyRenewed(old, [old, pol({ id: 'p2', kind: 'equipment', start_date: '2027-03-01', end_date: '2028-02-29' })])).toBe(false);
  });
});

describe('DBS', () => {
  it('lasts 3 years from issue by default, or to the Update Service renewal', () => {
    expect(dbsStatus({ id: 'd', issued_on: '2024-06-01', update_service: false, update_service_renews_on: null, certificate_path: null }, T).validUntil).toBe('2027-06-01');
    expect(dbsStatus({ id: 'd', issued_on: '2020-06-01', update_service: true, update_service_renews_on: '2027-03-01', certificate_path: null }, T)).toMatchObject({ validUntil: '2027-03-01', viaUpdateService: true });
    expect(bestDbs([
      { id: 'a', issued_on: '2023-01-01', update_service: false, update_service_renews_on: null, certificate_path: null },
      { id: 'b', issued_on: '2025-01-01', update_service: false, update_service_renews_on: null, certificate_path: null },
    ], T)?.id).toBe('b');
  });
});

describe('compliance alerts', () => {
  const base = { today: T, alertDays: [60, 30, 7], patMonths: 12, dbsMonths: 36, requiredCoverPence: 500000000, kitsInUseSoon: new Set<string>(), equipment: [], policies: [pol()], dbs: [{ id: 'd', issued_on: '2025-01-01', update_service: false, update_service_renews_on: null, certificate_path: 'y' }] };
  it('is quiet when everything is in order', () => {
    expect(complianceAlerts(base)).toEqual([]);
  });
  it('makes a failed or overdue item urgent when its kit is booked soon', () => {
    const equipment = [{ ...item(), tests: [{ tested_on: '2025-11-01', result: 'pass' as const }] }];
    expect(complianceAlerts({ ...base, equipment })[0].severity).toBe('warning');
    expect(complianceAlerts({ ...base, equipment, kitsInUseSoon: new Set(['k1']) })[0]).toMatchObject({ severity: 'urgent', key: 'pat-over-e1' });
  });
  it('flags missing, thin, uncertified and expiring insurance', () => {
    expect(complianceAlerts({ ...base, policies: [] }).map((a) => a.key)).toContain('ins-none');
    const keys = complianceAlerts({ ...base, policies: [pol({ cover_pence: 200000000, certificate_path: null, end_date: '2027-01-05' })] }).map((a) => `${a.key}:${a.severity}`);
    expect(keys).toEqual(['ins-cover-p1:warning', 'ins-cert-p1:warning', 'ins-exp-p1:warning']);
  });
  it('flags DBS that is missing, expiring or lapsed', () => {
    expect(complianceAlerts({ ...base, dbs: [] }).map((a) => a.key)).toEqual(['dbs-none']);
    expect(complianceAlerts({ ...base, dbs: [{ ...base.dbs[0], issued_on: '2024-01-01' }] })[0]).toMatchObject({ key: 'dbs-soon-d', severity: 'warning' });
    expect(complianceAlerts({ ...base, dbs: [{ ...base.dbs[0], issued_on: '2023-01-01' }] })[0]).toMatchObject({ key: 'dbs-exp-d', severity: 'urgent' });
  });
});

describe('insurance cover', () => {
  it('reads 5m, £5,000,000 and 2.5 million', () => {
    expect(parseCover('5m')).toBe(500000000);
    expect(parseCover('£5,000,000')).toBe(500000000);
    expect(parseCover('2.5 million')).toBe(250000000);
    expect(parseCover('lots')).toBeNull();
    expect(fmtCover(500000000)).toBe('£5m');
    expect(fmtCover(250000000)).toBe('£2.5m');
    expect(fmtCover(1234500)).toBe('£12,345');
  });
});
