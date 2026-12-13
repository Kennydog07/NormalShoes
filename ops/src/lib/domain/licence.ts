import { addDays, daysBetween, type ISODate, renewalSeason } from './dates';

export type LicenceManager = 'home' | 'normal_shoes';
export type LicenceType = 'PVSL' | 'MPLC' | 'other';

export interface TariffBand {
  label: string;
  min_size: number;
  max_size: number | null; // null = no upper limit
  price_pence: number | null; // null = quotation
  sort_order?: number;
}

/** Filmbank PVSL care home tariff (excl. VAT), used to seed the editable table. */
export const DEFAULT_PVSL_TARIFF: TariffBand[] = [
  { label: '1–249', min_size: 1, max_size: 249, price_pence: 14667, sort_order: 1 },
  { label: '250–749', min_size: 250, max_size: 749, price_pence: 25000, sort_order: 2 },
  { label: '750–1,249', min_size: 750, max_size: 1249, price_pence: 35000, sort_order: 3 },
  { label: '1,250–1,999', min_size: 1250, max_size: 1999, price_pence: 59667, sort_order: 4 },
  { label: '2,000+', min_size: 2000, max_size: null, price_pence: null, sort_order: 5 },
];

/** Group size for the PVSL band = residents (or beds if unknown) + staff. */
export function groupSize(home: { residents?: number | null; beds?: number | null; staff_count?: number | null }): number | null {
  const residents = home.residents ?? home.beds ?? null;
  const staff = home.staff_count ?? null;
  if (residents == null && staff == null) return null;
  return (residents ?? 0) + (staff ?? 0);
}

export function suggestBand(size: number | null | undefined, tariff: TariffBand[]): TariffBand | null {
  if (size == null || !Number.isFinite(size) || size < 0) return null;
  const n = Math.max(1, Math.round(size));
  const sorted = [...tariff].sort((a, b) => a.min_size - b.min_size);
  return sorted.find((b) => n >= b.min_size && (b.max_size == null || n <= b.max_size)) ?? null;
}

export interface LicenceLike {
  id: string;
  home_id: string;
  type: LicenceType;
  counts_as_pvsl: boolean;
  start_date: ISODate;
  expiry_date: ISODate;
  copy_file_path?: string | null;
  copy_received_on?: ISODate | null;
  managed_by: LicenceManager;
}

export function countsAsPvsl(l: Pick<LicenceLike, 'type' | 'counts_as_pvsl'>): boolean {
  return l.type === 'PVSL' || l.counts_as_pvsl;
}

export function coversDate(l: Pick<LicenceLike, 'start_date' | 'expiry_date'>, d: ISODate): boolean {
  return l.start_date <= d && d <= l.expiry_date;
}

export function hasCopy(l: Pick<LicenceLike, 'copy_file_path' | 'copy_received_on'>): boolean {
  return Boolean(l.copy_file_path || l.copy_received_on);
}

export type LicenceStatus = 'not_started' | 'valid' | 'expiring' | 'expired';

export function licenceStatus(l: Pick<LicenceLike, 'start_date' | 'expiry_date'>, today: ISODate, warnDays = 60): LicenceStatus {
  if (today < l.start_date) return 'not_started';
  if (today > l.expiry_date) return 'expired';
  return daysBetween(today, l.expiry_date) <= warnDays ? 'expiring' : 'valid';
}

/** True if another licence for the same client takes over when this one ends. */
export function isRenewed(l: LicenceLike, all: LicenceLike[]): boolean {
  return all.some(
    (o) => o.id !== l.id && o.home_id === l.home_id && countsAsPvsl(o) &&
      o.expiry_date > l.expiry_date && o.start_date <= addDays(l.expiry_date, 1),
  );
}

export interface ExpiryAlert {
  licence_id: string;
  home_id: string;
  managed_by: LicenceManager;
  days_left: number; // negative = expired
  threshold: number | null; // which alert step (60/30/7) has been reached; null when expired
  severity: 'info' | 'warning' | 'urgent';
  action: string;
}

/**
 * Licence expiry alerts at the configured lead times (default 60, 30, 7 days).
 * A licence is alerted from the largest threshold it has crossed; the reported
 * threshold is the smallest one reached (so 25 days left -> the 30-day alert).
 * Licences already superseded by a renewal are ignored.
 */
export function expiryAlerts(licences: LicenceLike[], today: ISODate, alertDays: number[] = [60, 30, 7]): ExpiryAlert[] {
  const steps = [...alertDays].filter((n) => n > 0).sort((a, b) => a - b);
  const max = steps[steps.length - 1] ?? 60;
  const out: ExpiryAlert[] = [];
  for (const l of licences) {
    if (!countsAsPvsl(l) || isRenewed(l, licences)) continue;
    const days = daysBetween(today, l.expiry_date);
    if (days > max) continue;
    // Expired licences stay on the list for 30 days, then drop off (a client without
    // a current licence is reported separately by missingLicenceAlerts).
    if (days < -30) continue;
    const threshold = days < 0 ? null : steps.find((s) => days <= s) ?? null;
    const severity: ExpiryAlert['severity'] = days < 0 || days <= (steps[0] ?? 7) ? 'urgent' : days <= (steps[1] ?? 30) ? 'warning' : 'info';
    const action = l.managed_by === 'normal_shoes'
      ? days < 0 ? 'Expired – renew with Filmbank now (Normal Shoes manages this licence)' : 'Renew with Filmbank (Normal Shoes manages this licence)'
      : days < 0 ? 'Expired – chase the home for their renewed licence' : 'Chase the home for a copy of their renewed licence';
    out.push({ licence_id: l.id, home_id: l.home_id, managed_by: l.managed_by, days_left: days, threshold, severity, action });
  }
  return out.sort((a, b) => a.days_left - b.days_left);
}

/** Licences ending on 30 April of the coming renewal season, split by manager. */
export function renewalsDue<L extends LicenceLike>(licences: L[], today: ISODate) {
  const season = renewalSeason(today);
  const due = licences.filter((l) => countsAsPvsl(l) && l.expiry_date === season.expiry && !isRenewed(l, licences));
  return {
    ...season,
    normal_shoes: due.filter((l) => l.managed_by === 'normal_shoes'),
    home: due.filter((l) => l.managed_by === 'home'),
  };
}

/** What a Normal Shoes-managed licence recharges to the home (pence), or 0. */
export function rechargeAmount(l: { managed_by: LicenceManager; recharge: 'none' | 'at_cost' | 'fixed_fee'; amount_paid_pence: number | null; cost_pence?: number | null; recharge_fee_pence: number | null }): number {
  if (l.managed_by !== 'normal_shoes') return 0;
  if (l.recharge === 'at_cost') return l.amount_paid_pence ?? l.cost_pence ?? 0;
  if (l.recharge === 'fixed_fee') return l.recharge_fee_pence ?? 0;
  return 0;
}

/** Normal Shoes licence summary: totals paid, recharged (invoiced) and still to recharge. */
export function normalShoesSummary(licences: Array<Parameters<typeof rechargeAmount>[0] & { recharged_at: string | null }>) {
  const ns = licences.filter((l) => l.managed_by === 'normal_shoes');
  return {
    count: ns.length,
    paid: ns.reduce((s, l) => s + (l.amount_paid_pence ?? 0), 0),
    recharged: ns.filter((l) => l.recharged_at).reduce((s, l) => s + rechargeAmount(l), 0),
    outstanding: ns.filter((l) => !l.recharged_at).reduce((s, l) => s + rechargeAmount(l), 0),
  };
}
