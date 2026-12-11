import { describe, expect, it } from 'vitest';
import { bookingBlockers, canConfirm, type ContractLike } from '@/lib/domain/booking-rules';
import type { LicenceLike } from '@/lib/domain/licence';

const signed: ContractLike = { status: 'signed', term_start: '2026-12-01', term_end: '2027-11-30' };
const pvsl = (over: Partial<LicenceLike> = {}): LicenceLike => ({
  id: 'l1', home_id: 'h1', type: 'PVSL', counts_as_pvsl: true,
  start_date: '2026-05-01', expiry_date: '2027-04-30',
  copy_file_path: 'u/licence.pdf', copy_received_on: null, managed_by: 'home', ...over,
});

describe('booking rule: signed contract AND valid PVSL covering the visit date', () => {
  it('allows confirmation when both are on file', () => {
    expect(canConfirm({ date: '2027-01-15', contracts: [signed], licences: [pvsl()] })).toBe(true);
  });

  it('blocks with no contract and no licence, explaining both', () => {
    const b = bookingBlockers({ date: '2027-01-15', contracts: [], licences: [] });
    expect(b.map((x) => x.code)).toEqual(['no_signed_contract', 'no_licence']);
    expect(b[0].message).toMatch(/no signed contract/i);
  });

  it('blocks when the contract is only sent, not signed', () => {
    const b = bookingBlockers({ date: '2027-01-15', contracts: [{ ...signed, status: 'sent' }], licences: [pvsl()] });
    expect(b.map((x) => x.code)).toEqual(['no_signed_contract']);
    expect(b[0].message).toMatch(/not yet signed/);
  });

  it('blocks when the signed contract term does not cover the date', () => {
    const b = bookingBlockers({ date: '2027-12-15', contracts: [signed], licences: [pvsl({ expiry_date: '2028-04-30' })] });
    expect(b.map((x) => x.code)).toEqual(['no_signed_contract']);
  });

  it('blocks when the licence expires before the visit (30 April boundary)', () => {
    expect(canConfirm({ date: '2027-04-30', contracts: [signed], licences: [pvsl()] })).toBe(true);
    const b = bookingBlockers({ date: '2027-05-01', contracts: [signed], licences: [pvsl()] });
    expect(b.map((x) => x.code)).toEqual(['no_licence']);
    expect(b[0].message).toMatch(/expires before/);
  });

  it('blocks when a licence is recorded but no copy is on file', () => {
    const b = bookingBlockers({ date: '2027-01-15', contracts: [signed], licences: [pvsl({ copy_file_path: null })] });
    expect(b.map((x) => x.code)).toEqual(['no_licence_copy']);
  });

  it('accepts "copy received" without an upload', () => {
    expect(canConfirm({ date: '2027-01-15', contracts: [signed], licences: [pvsl({ copy_file_path: null, copy_received_on: '2026-05-03' })] })).toBe(true);
  });

  it('only counts MPLC/other licences when marked as PVSL-equivalent', () => {
    expect(canConfirm({ date: '2027-01-15', contracts: [signed], licences: [pvsl({ type: 'MPLC', counts_as_pvsl: false })] })).toBe(false);
    expect(canConfirm({ date: '2027-01-15', contracts: [signed], licences: [pvsl({ type: 'MPLC', counts_as_pvsl: true })] })).toBe(true);
  });

  it('free tasters need a contract by default, but not when the setting is off', () => {
    const lic = [pvsl()];
    expect(canConfirm({ date: '2027-01-15', contracts: [], licences: lic, type: 'taster' })).toBe(false);
    expect(canConfirm({ date: '2027-01-15', contracts: [], licences: lic, type: 'taster', tasterRequiresContract: false })).toBe(true);
    // a taster still needs the licence
    expect(bookingBlockers({ date: '2027-01-15', contracts: [], licences: [], type: 'taster', tasterRequiresContract: false }).map((b) => b.code)).toEqual(['no_licence']);
    // paid visits always need the contract
    expect(canConfirm({ date: '2027-01-15', contracts: [], licences: lic, type: 'paid', tasterRequiresContract: false })).toBe(false);
  });

  it('accepts an open-ended signed contract', () => {
    expect(canConfirm({ date: '2027-03-01', contracts: [{ ...signed, term_end: null }], licences: [pvsl()] })).toBe(true);
  });
});
