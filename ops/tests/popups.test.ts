import { describe, expect, it } from 'vitest';
import {
  clearWorkingDaysBetween, estimateEvent, eventBlockers, filmFee, listingText, riskAssessmentCovers, tenDeadline, tenTiming,
  type EventLike, type VenueLike,
} from '@/lib/domain/popups';

const ready: EventLike = {
  event_date: '2027-06-12', film_id: 'f1', capacity: 60, age_rating: 'PG', licence_status: 'confirmed', licence_reference: 'FB-1',
  agreement_path: null, agreement_terms: '£50 hire', permission: 'venue_licence', ten_sent_on: null, ten_accepted_on: null,
};
const hall: VenueLike = { capacity: 80, premises_licence_films: true, risk_assessed_on: '2027-05-01' };
const pl = [{ kind: 'public_liability', start_date: '2027-01-01', end_date: '2027-12-31' }];
const codes = (e: EventLike, v: VenueLike = hall, p = pl) => eventBlockers(e, v, p).map((b) => b.code);

describe('event checklist', () => {
  it('clears when everything is in place', () => {
    expect(codes(ready)).toEqual([]);
  });
  it('lists every missing item for a bare draft', () => {
    const bare: EventLike = { ...ready, film_id: null, age_rating: null, licence_status: 'none', licence_reference: null, agreement_terms: null };
    expect(codes(bare, { capacity: 80, premises_licence_films: false, risk_assessed_on: null }, [])).toEqual([
      'no_film', 'no_licence', 'no_agreement', 'no_premises_licence', 'no_age_rating', 'no_risk_assessment', 'no_insurance',
    ]);
  });
  it('needs the licence confirmed with a reference', () => {
    expect(codes({ ...ready, licence_status: 'applied' })).toEqual(['no_licence']);
    expect(codes({ ...ready, licence_reference: ' ' })).toEqual(['no_licence']);
  });
  it('accepts an uploaded agreement instead of written terms', () => {
    expect(codes({ ...ready, agreement_terms: null, agreement_path: 'u/x.pdf' })).toEqual([]);
  });
  it('TEN: needs acknowledging and caps people at 499', () => {
    const ten = { ...ready, permission: 'ten' as const };
    expect(codes(ten, { ...hall, premises_licence_films: false })).toEqual(['ten_not_acknowledged']);
    expect(codes({ ...ten, ten_accepted_on: '2027-05-20' }, { ...hall, premises_licence_films: false })).toEqual([]);
    expect(codes({ ...ten, ten_accepted_on: '2027-05-20', capacity: 500 }, { ...hall, capacity: 600 })).toEqual(['ten_over_499']);
    // No ticket number set: the venue's capacity counts.
    expect(codes({ ...ten, ten_accepted_on: '2027-05-20', capacity: null }, { ...hall, capacity: 600 })).toEqual(['ten_over_499']);
  });
  it('flags more tickets than the venue holds', () => {
    expect(codes({ ...ready, capacity: 81 })).toEqual(['over_capacity']);
  });
  it('risk assessment must be in the year up to the event', () => {
    expect(riskAssessmentCovers('2026-06-12', '2027-06-12')).toBe(true);
    expect(riskAssessmentCovers('2026-06-11', '2027-06-12')).toBe(false);
    expect(riskAssessmentCovers('2027-06-13', '2027-06-12')).toBe(false);
    expect(riskAssessmentCovers(null, '2027-06-12')).toBe(false);
  });
  it('insurance must cover the event date and be public liability', () => {
    expect(codes(ready, hall, [{ kind: 'public_liability', start_date: '2026-06-13', end_date: '2027-06-11' }])).toEqual(['no_insurance']);
    expect(codes(ready, hall, [{ kind: 'equipment', start_date: '2027-01-01', end_date: '2027-12-31' }])).toEqual(['no_insurance']);
  });
});

describe('Temporary Event Notice timing', () => {
  it('counts clear working days, skipping weekends, bank holidays and both end days', () => {
    // Mon 7 June to Mon 21 June 2027: 8–18 June minus the weekend = 9 clear days.
    expect(clearWorkingDaysBetween('2027-06-07', '2027-06-21')).toBe(9);
    expect(clearWorkingDaysBetween('2027-06-04', '2027-06-21')).toBe(10);
    // Easter 2027: Good Friday 26 March and Easter Monday 29 March don't count.
    expect(clearWorkingDaysBetween('2027-03-24', '2027-04-01')).toBe(3); // 25, 30 and 31 March
  });
  it('gives the last day a standard notice can be given', () => {
    expect(tenDeadline('2027-06-21')).toBe('2027-06-04');
    expect(clearWorkingDaysBetween(tenDeadline('2027-06-21'), '2027-06-21')).toBe(10);
    expect(clearWorkingDaysBetween(tenDeadline('2027-06-21', 5), '2027-06-21')).toBe(5);
    expect(clearWorkingDaysBetween(tenDeadline('2027-04-02'), '2027-04-02')).toBe(10);
  });
  const base = { permission: 'ten' as const, event_date: '2027-06-21', ten_sent_on: null, ten_accepted_on: null };
  it('says what to do, by date', () => {
    expect(tenTiming({ ...base, permission: 'venue_licence' }, '2027-06-01')).toEqual({ state: 'not_needed' });
    expect(tenTiming(base, '2027-06-01')).toMatchObject({ state: 'to_send', deadline: '2027-06-04', daysLeft: 3 });
    expect(tenTiming(base, '2027-06-04')).toMatchObject({ state: 'to_send', daysLeft: 0 });
    expect(tenTiming(base, '2027-06-07')).toMatchObject({ state: 'late_only' });
    expect(tenTiming(base, '2027-06-18')).toEqual({ state: 'too_late' });
  });
  it('rates a notice already given', () => {
    expect(tenTiming({ ...base, ten_sent_on: '2027-06-04' }, '2027-06-10')).toEqual({ state: 'sent_standard', clearDays: 10 });
    expect(tenTiming({ ...base, ten_sent_on: '2027-06-10' }, '2027-06-10')).toEqual({ state: 'sent_late', clearDays: 6 });
    expect(tenTiming({ ...base, ten_sent_on: '2027-06-16' }, '2027-06-16')).toEqual({ state: 'sent_too_late', clearDays: 2 });
    expect(tenTiming({ ...base, ten_sent_on: '2027-06-04', ten_accepted_on: '2027-06-08' }, '2027-06-10')).toEqual({ state: 'acknowledged' });
  });
});

describe('money estimates', () => {
  it('film fee is the share or the minimum, whichever is more', () => {
    expect(filmFee(48000, 10000, 35)).toBe(16800);
    expect(filmFee(20000, 10000, 35)).toBe(10000);
    expect(filmFee(20000, null, null)).toBe(0);
  });
  it('ticketed: takings less film fee and venue hire', () => {
    const e = { kind: 'ticketed' as const, ticket_price_pence: 800, capacity: 60, hire_fee_pence: null, licence_min_fee_pence: 10000, licence_share_pct: 35 };
    expect(estimateEvent(e, { hire_basis: 'fixed', hire_fee_pence: 5000, hire_share_pct: null })).toEqual({ takings: 48000, filmFee: 16800, venueHire: 5000, net: 26200 });
    expect(estimateEvent(e, { hire_basis: 'share', hire_fee_pence: null, hire_share_pct: 20 }, 0.5)).toEqual({ takings: 24000, filmFee: 10000, venueHire: 4800, net: 9200 });
  });
  it('hired: the venue’s fee, less any film fee recorded', () => {
    const e = { kind: 'hired' as const, ticket_price_pence: null, capacity: 100, hire_fee_pence: 35000, licence_min_fee_pence: 9500, licence_share_pct: null };
    expect(estimateEvent(e, { hire_basis: 'fixed', hire_fee_pence: 5000, hire_share_pct: null })).toEqual({ takings: 35000, filmFee: 9500, venueHire: 0, net: 25500 });
  });
});

describe('listing text', () => {
  it('includes the rating note', () => {
    const t = listingText({ filmTitle: 'Test Film', year: 1999, rating: '15', runtime: 120, venueName: 'Village Hall', venueAddress: 'High St, Steyning', date: 'Saturday 12 June 2027', doors: '19:00', start: '19:30', price: '£8', access: null });
    expect(t).toContain('Test Film (1999) [15]');
    expect(t).toContain('check ID');
    expect(t.split('\n')[1]).toBe('Saturday 12 June 2027, film starts 19:30 (doors 19:00)');
  });
});
