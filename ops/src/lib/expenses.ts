import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { ukTaxYear, type ISODate } from './domain/dates';
import type { Booking, Home, Licence } from './types';

/** Business miles already claimed, by UK tax year label ("2026-27"). */
export async function claimedMiles(supabase: SupabaseClient): Promise<Record<string, number>> {
  const { data, error } = await supabase.from('expenses').select('spent_on, miles').eq('category', 'mileage');
  if (error) throw new Error(error.message);
  const out: Record<string, number> = {};
  for (const r of (data ?? []) as { spent_on: ISODate; miles: number | string }[]) {
    const ty = ukTaxYear(r.spent_on).label;
    out[ty] = (out[ty] ?? 0) + Number(r.miles);
  }
  return out;
}

export interface UnclaimedTrip { booking_id: string; date: ISODate; miles: number; home: string; is_demo: boolean }

/** Logged visits with miles that haven't been claimed as mileage yet. */
export async function unclaimedTrips(supabase: SupabaseClient): Promise<UnclaimedTrip[]> {
  const [{ data: v, error }, { data: claimed, error: ce }] = await Promise.all([
    supabase.from('visits').select('booking_id, miles, bookings!inner(booking_date, is_demo, homes(name))').not('miles', 'is', null).gt('miles', 0),
    supabase.from('expenses').select('booking_id').eq('category', 'mileage').not('booking_id', 'is', null),
  ]);
  if (error) throw new Error(error.message);
  if (ce) throw new Error(ce.message);
  const done = new Set((claimed ?? []).map((r) => r.booking_id as string));
  return ((v ?? []) as unknown as { booking_id: string; miles: number | string; bookings: Pick<Booking, 'booking_date'> & { is_demo: boolean } & { homes: Pick<Home, 'name'> | null } }[])
    .filter((r) => !done.has(r.booking_id))
    .map((r) => ({ booking_id: r.booking_id, date: r.bookings.booking_date, miles: Number(r.miles), home: r.bookings.homes?.name ?? 'Visit', is_demo: Boolean(r.bookings.is_demo) }))
    .sort((a, b) => a.date.localeCompare(b.date));
}

export type UnrecordedLicence = Licence & { homes: Pick<Home, 'name'> | null };

/** Licences Normal Shoes paid Filmbank for that aren't in the expenses yet. */
export async function unrecordedLicencePayments(supabase: SupabaseClient): Promise<UnrecordedLicence[]> {
  const [{ data: l, error }, { data: rec, error: re }] = await Promise.all([
    supabase.from('licences').select('*, homes(name)').eq('managed_by', 'normal_shoes').not('amount_paid_pence', 'is', null).gt('amount_paid_pence', 0).order('start_date'),
    supabase.from('expenses').select('licence_id').not('licence_id', 'is', null),
  ]);
  if (error) throw new Error(error.message);
  if (re) throw new Error(re.message);
  const done = new Set((rec ?? []).map((r) => r.licence_id as string));
  return ((l ?? []) as UnrecordedLicence[]).filter((x) => !done.has(x.id));
}
