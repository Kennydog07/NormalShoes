import type { ISODate } from './dates';
import { countsAsPvsl, coversDate, hasCopy, type LicenceLike } from './licence';

// Mirrors the Postgres function booking_blockers(); the database trigger is the
// backstop and this module produces the friendly explanation in the UI.

export interface ContractLike {
  status: 'draft' | 'sent' | 'signed' | 'expired';
  term_start: ISODate;
  term_end: ISODate | null;
}

export type BlockerCode = 'no_signed_contract' | 'no_licence' | 'no_licence_copy';

export interface Blocker {
  code: BlockerCode;
  message: string;
  fix: string;
}

export interface BlockerInput {
  date: ISODate;
  contracts: ContractLike[];
  licences: LicenceLike[];
  /** Defaults to a paid visit. */
  type?: 'paid' | 'taster';
  /** Settings switch: do free tasters need a signed contract? Defaults to true. */
  tasterRequiresContract?: boolean;
}

export function bookingBlockers(input: BlockerInput): Blocker[] {
  const { date, contracts, licences } = input;
  const out: Blocker[] = [];
  const needsContract = input.type !== 'taster' || input.tasterRequiresContract !== false;

  const signed = !needsContract || contracts.some((c) => c.status === 'signed' && c.term_start <= date && (c.term_end == null || c.term_end >= date));
  if (!signed) {
    const anySigned = contracts.find((c) => c.status === 'signed');
    out.push({
      code: 'no_signed_contract',
      message: anySigned
        ? 'The signed contract does not cover this date.'
        : contracts.some((c) => c.status === 'sent')
          ? 'The contract has been sent but not yet signed.'
          : 'There is no signed contract for this client.',
      fix: 'Record the signed contract (with signed date and copy) on the client’s Contract tab.',
    });
  }

  const covering = licences.filter((l) => countsAsPvsl(l) && coversDate(l, date));
  if (covering.length === 0) {
    const latest = [...licences].filter(countsAsPvsl).sort((a, b) => b.expiry_date.localeCompare(a.expiry_date))[0];
    out.push({
      code: 'no_licence',
      message: latest
        ? latest.expiry_date < date
          ? `The PVSL on file expires before this visit.`
          : `The PVSL on file does not start until after this visit.`
        : 'There is no PVSL (or equivalent licence) on file for this home.',
      fix: 'Add a licence covering the visit date on the client’s Licence tab. Films may only be shown under a valid Public Video Screening Licence held by the home.',
    });
  } else if (!covering.some(hasCopy)) {
    out.push({
      code: 'no_licence_copy',
      message: 'A licence is recorded but no copy is on file.',
      fix: 'Upload the licence copy, or tick “copy received”, on the client’s Licence tab.',
    });
  }
  return out;
}

export function canConfirm(input: BlockerInput): boolean {
  return bookingBlockers(input).length === 0;
}
