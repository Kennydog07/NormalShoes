import { addDays, addMonths, daysBetween, type ISODate } from './dates';

// ---------------------------------------------------------------------------
// Labels
// ---------------------------------------------------------------------------
export const EQUIPMENT_CATEGORIES = [
  { value: 'projector', label: 'Projector', pat: true },
  { value: 'screen', label: 'Screen', pat: false },
  { value: 'audio', label: 'Speakers / PA', pat: true },
  { value: 'player', label: 'Blu-ray / DVD player', pat: true },
  { value: 'computer', label: 'Laptop / media player', pat: true },
  { value: 'cable', label: 'Cable', pat: false },
  { value: 'power', label: 'Extension lead / power', pat: true },
  { value: 'lighting', label: 'Lighting', pat: true },
  { value: 'other', label: 'Other', pat: true },
] as const;
export type EquipmentCategory = (typeof EQUIPMENT_CATEGORIES)[number]['value'];
export const equipmentCategoryLabel = (c: string) => EQUIPMENT_CATEGORIES.find((x) => x.value === c)?.label ?? c;

export const INSURANCE_KINDS = [
  { value: 'public_liability', label: 'Public liability' },
  { value: 'professional_indemnity', label: 'Professional indemnity' },
  { value: 'equipment', label: 'Equipment / business contents' },
  { value: 'employers_liability', label: 'Employers’ liability' },
  { value: 'other', label: 'Other' },
] as const;
export const insuranceKindLabel = (k: string) => INSURANCE_KINDS.find((x) => x.value === k)?.label ?? k;

export const DBS_LEVELS = [
  { value: 'basic', label: 'Basic' },
  { value: 'standard', label: 'Standard' },
  { value: 'enhanced', label: 'Enhanced' },
  { value: 'enhanced_barred', label: 'Enhanced with barred list' },
] as const;
export const dbsLevelLabel = (l: string) => DBS_LEVELS.find((x) => x.value === l)?.label ?? l;

// ---------------------------------------------------------------------------
// PAT testing
// ---------------------------------------------------------------------------
export interface PatTestLike { tested_on: ISODate; result: 'pass' | 'fail' }
export interface EquipmentLike {
  id: string;
  name: string;
  kit_id: string | null;
  needs_pat: boolean;
  pat_interval_months: number | null;
  status: 'in_service' | 'repair' | 'retired';
}

export type PatState = 'not_needed' | 'retired' | 'never_tested' | 'failed' | 'overdue' | 'due_soon' | 'ok';
export interface PatStatus {
  state: PatState;
  lastTest: PatTestLike | null;
  lastPass: ISODate | null;
  nextDue: ISODate | null;       // from the last pass
  daysLeft: number | null;       // to nextDue; negative = overdue
}

export const PAT_DUE_SOON_DAYS = 30;

/** Where an item stands: the newest test decides, and the next test is due a set number of months after the last pass. */
export function patStatus(item: EquipmentLike, tests: PatTestLike[], today: ISODate, defaultMonths = 12): PatStatus {
  const sorted = [...tests].sort((a, b) => b.tested_on.localeCompare(a.tested_on));
  const lastTest = sorted[0] ?? null;
  const lastPass = sorted.find((t) => t.result === 'pass')?.tested_on ?? null;
  const nextDue = lastPass ? addMonths(lastPass, item.pat_interval_months ?? defaultMonths) : null;
  const daysLeft = nextDue ? daysBetween(today, nextDue) : null;
  const base = { lastTest, lastPass, nextDue, daysLeft };
  if (item.status === 'retired') return { ...base, state: 'retired' };
  if (!item.needs_pat) return { ...base, state: 'not_needed' };
  if (lastTest?.result === 'fail' || item.status === 'repair') return { ...base, state: 'failed' };
  if (!lastPass) return { ...base, state: 'never_tested' };
  if (daysLeft! < 0) return { ...base, state: 'overdue' };
  if (daysLeft! <= PAT_DUE_SOON_DAYS) return { ...base, state: 'due_soon' };
  return { ...base, state: 'ok' };
}

/** Items that shouldn't go out to a visit: failed / in repair, overdue, or never tested. */
export function unsafeForVisit(s: PatStatus): boolean {
  return s.state === 'failed' || s.state === 'overdue' || s.state === 'never_tested';
}

// ---------------------------------------------------------------------------
// Insurance
// ---------------------------------------------------------------------------
export interface PolicyLike {
  id: string;
  kind: string;
  insurer: string;
  cover_pence: number | null;
  start_date: ISODate;
  end_date: ISODate;
  certificate_path: string | null;
}

export function policyCurrent(p: Pick<PolicyLike, 'start_date' | 'end_date'>, today: ISODate): boolean {
  return p.start_date <= today && p.end_date >= today;
}

/** The public liability policy in force today with the latest end date (or null). */
export function currentPublicLiability<P extends PolicyLike>(policies: P[], today: ISODate): P | null {
  return policies.filter((p) => p.kind === 'public_liability' && policyCurrent(p, today))
    .sort((a, b) => b.end_date.localeCompare(a.end_date))[0] ?? null;
}

/** A policy is renewed if another of the same kind starts by the day after it ends and runs past it. */
export function policyRenewed(p: PolicyLike, all: PolicyLike[]): boolean {
  return all.some((q) => q.id !== p.id && q.kind === p.kind && q.start_date <= addDays(p.end_date, 1) && q.end_date > p.end_date);
}

/** Cover as typed: "5m", "£5,000,000" or "5000000" -> pence (null if not a valid amount). */
export function parseCover(input: string | null | undefined): number | null {
  if (input == null || input.trim() === '') return null;
  const m = /^\s*£?\s*(\d+(?:\.\d+)?)\s*(m|million)\s*$/i.exec(input);
  if (m) return Math.round(Number(m[1]) * 100_000_000);
  const s = input.replace(/[£,\s]/g, '');
  return /^\d+(\.\d{1,2})?$/.test(s) ? Math.round(Number(s) * 100) : null;
}

export function fmtCover(pence: number | null | undefined): string {
  if (pence == null) return '';
  const pounds = pence / 100;
  return pounds >= 1_000_000 && pounds % 100_000 === 0 ? `£${pounds / 1_000_000}m` : `£${pounds.toLocaleString('en-GB')}`;
}

// ---------------------------------------------------------------------------
// DBS
// ---------------------------------------------------------------------------
export interface DbsLike {
  id: string;
  issued_on: ISODate;
  update_service: boolean;
  update_service_renews_on: ISODate | null;
  certificate_path: string | null;
}

export interface DbsStatus { validUntil: ISODate; daysLeft: number; viaUpdateService: boolean }

/**
 * Care homes usually accept a certificate for a set period (3 years by default,
 * in Settings). On the Update Service it stays current while the subscription
 * is renewed, so the renewal date is what matters.
 */
export function dbsStatus(d: DbsLike, today: ISODate, recheckMonths = 36): DbsStatus {
  if (d.update_service && d.update_service_renews_on) {
    return { validUntil: d.update_service_renews_on, daysLeft: daysBetween(today, d.update_service_renews_on), viaUpdateService: true };
  }
  const until = addMonths(d.issued_on, recheckMonths);
  return { validUntil: until, daysLeft: daysBetween(today, until), viaUpdateService: false };
}

/** The DBS check that is valid furthest into the future. */
export function bestDbs<D extends DbsLike>(checks: D[], today: ISODate, recheckMonths = 36): (D & { status: DbsStatus }) | null {
  return checks.map((d) => ({ ...d, status: dbsStatus(d, today, recheckMonths) }))
    .sort((a, b) => b.status.validUntil.localeCompare(a.status.validUntil))[0] ?? null;
}

// ---------------------------------------------------------------------------
// Alerts
// ---------------------------------------------------------------------------
export interface ComplianceAlert {
  key: string;
  severity: 'urgent' | 'warning' | 'info';
  title: string;
  detail: string;
  href: string;
}

function stepSeverity(days: number, alertDays: number[]): ComplianceAlert['severity'] | null {
  const steps = [...alertDays].filter((n) => n > 0).sort((a, b) => a - b);
  const max = steps[steps.length - 1] ?? 60;
  if (days > max) return null;
  return days < 0 || days <= (steps[0] ?? 7) ? 'urgent' : days <= (steps[1] ?? 30) ? 'warning' : 'info';
}

const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`;

export function complianceAlerts(p: {
  today: ISODate;
  alertDays: number[];
  patMonths: number;
  dbsMonths: number;
  requiredCoverPence: number;
  equipment: (EquipmentLike & { tests: PatTestLike[] })[];
  kitsInUseSoon: Set<string>;     // kits on confirmed/provisional bookings in the next 14 days
  policies: PolicyLike[];
  dbs: DbsLike[];
}): ComplianceAlert[] {
  const out: ComplianceAlert[] = [];
  const { today } = p;

  // PAT
  for (const e of p.equipment) {
    const s = patStatus(e, e.tests, today, p.patMonths);
    const soon = e.kit_id != null && p.kitsInUseSoon.has(e.kit_id);
    const href = `/equipment/${e.id}`;
    if (s.state === 'failed') {
      out.push({ key: `pat-fail-${e.id}`, severity: soon ? 'urgent' : 'warning', href, title: `${e.name}: failed PAT / in repair`, detail: soon ? 'It’s in a kit booked for a visit in the next fortnight. Swap it out or retest it.' : 'Don’t use it until it’s repaired and passes a retest.' });
    } else if (s.state === 'overdue') {
      out.push({ key: `pat-over-${e.id}`, severity: soon ? 'urgent' : 'warning', href, title: `${e.name}: PAT test overdue`, detail: `Was due ${plural(-s.daysLeft!, 'day')} ago.${soon ? ' Its kit is booked for a visit in the next fortnight.' : ''}` });
    } else if (s.state === 'never_tested') {
      out.push({ key: `pat-none-${e.id}`, severity: soon ? 'urgent' : 'warning', href, title: `${e.name}: no PAT test on record`, detail: 'Record its PAT test, or untick “Needs PAT” if it isn’t electrical.' });
    } else if (s.state === 'due_soon') {
      out.push({ key: `pat-soon-${e.id}`, severity: 'info', href, title: `${e.name}: PAT due in ${plural(s.daysLeft!, 'day')}`, detail: 'Book a retest.' });
    }
  }

  // Insurance
  const pl = currentPublicLiability(p.policies, today);
  if (!pl) {
    out.push({ key: 'ins-none', severity: 'urgent', href: '/compliance?tab=insurance', title: 'No current public liability insurance', detail: 'Care homes will ask for it. Add your policy and certificate.' });
  } else {
    if (pl.cover_pence != null && pl.cover_pence < p.requiredCoverPence) {
      out.push({ key: `ins-cover-${pl.id}`, severity: 'warning', href: '/compliance?tab=insurance', title: 'Public liability cover is below what homes usually ask for', detail: `Required in Settings: £${(p.requiredCoverPence / 100).toLocaleString('en-GB')}.` });
    }
    if (!pl.certificate_path) {
      out.push({ key: `ins-cert-${pl.id}`, severity: 'warning', href: '/compliance?tab=insurance', title: 'Public liability certificate not uploaded', detail: 'Upload it so it goes in the compliance pack.' });
    }
  }
  for (const pol of p.policies) {
    if (!policyCurrent(pol, today) || policyRenewed(pol, p.policies)) continue;
    const days = daysBetween(today, pol.end_date);
    const sev = stepSeverity(days, p.alertDays);
    if (sev) out.push({ key: `ins-exp-${pol.id}`, severity: sev, href: '/compliance?tab=insurance', title: `${pol.insurer} insurance ends in ${plural(days, 'day')}`, detail: 'Renew it, then add the new policy and certificate.' });
  }

  // DBS
  const best = bestDbs(p.dbs, today, p.dbsMonths);
  if (!best) {
    out.push({ key: 'dbs-none', severity: 'warning', href: '/compliance?tab=dbs', title: 'No DBS check on record', detail: 'Care homes usually ask to see an enhanced DBS certificate.' });
  } else {
    const days = best.status.daysLeft;
    if (days < 0) {
      out.push({ key: `dbs-exp-${best.id}`, severity: 'urgent', href: '/compliance?tab=dbs', title: best.status.viaUpdateService ? 'DBS Update Service subscription has lapsed' : 'DBS check is out of date', detail: best.status.viaUpdateService ? 'Renew the subscription or apply for a new certificate.' : 'Apply for a new enhanced DBS check.' });
    } else {
      const sev = stepSeverity(days, p.alertDays);
      if (sev) out.push({ key: `dbs-soon-${best.id}`, severity: sev, href: '/compliance?tab=dbs', title: best.status.viaUpdateService ? `DBS Update Service renews in ${plural(days, 'day')}` : `DBS check due for renewal in ${plural(days, 'day')}`, detail: best.status.viaUpdateService ? 'Make sure the annual subscription renews.' : 'Apply for a new check, or join the Update Service.' });
    }
    if (!best.certificate_path) {
      out.push({ key: `dbs-cert-${best.id}`, severity: 'info', href: '/compliance?tab=dbs', title: 'DBS certificate copy not uploaded', detail: 'Optional: homes can see the certificate number in the compliance pack.' });
    }
  }
  return out;
}
