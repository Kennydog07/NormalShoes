'use server';

import { ok, type ActionResult } from '@/lib/actions';
import { getSettings } from '@/lib/data';
import { fmtDate, todayLondon, ukTaxYear } from '@/lib/domain/dates';
import { EXPENSE_CATEGORIES, PAYMENT_METHODS, mileageAmount, priceMileage } from '@/lib/domain/invoicing';
import { claimedMiles, unclaimedTrips, unrecordedLicencePayments } from '@/lib/expenses';
import { uploadDocument } from '@/lib/files';
import { FormError, pence, reqDate, reqStr, str } from '@/lib/form';
import { check, run } from '@/lib/safe-action';
import type { Expense } from '@/lib/types';
import type { SupabaseClient } from '@supabase/supabase-js';

async function expenseRow(supabase: SupabaseClient, fd: FormData, existing?: Expense) {
  const category = str(fd, 'category') ?? 'other';
  if (!EXPENSE_CATEGORIES.some((c) => c.value === category)) throw new FormError('Pick a category.');
  const method = str(fd, 'method');
  if (method && !PAYMENT_METHODS.some((m) => m.value === method)) throw new FormError('Pick how it was paid.');
  const spent_on = reqDate(fd, 'spent_on', 'Date');
  if (spent_on > todayLondon()) throw new FormError('The date can’t be in the future.');
  let amount = pence(fd, 'amount');
  let miles: number | null = null;
  if (category === 'mileage') {
    miles = Number(str(fd, 'miles') ?? '');
    if (!Number.isFinite(miles) || miles <= 0) throw new FormError('Enter the miles driven.');
    miles = Math.round(miles * 10) / 10;
    if (amount == null) {
      // Price it from the HMRC rates, carrying on from what's already claimed this tax year.
      const s = await getSettings(supabase);
      const claimed = await claimedMiles(supabase);
      let before = claimed[ukTaxYear(spent_on).label] ?? 0;
      if (existing?.category === 'mileage' && existing.miles && ukTaxYear(existing.spent_on).label === ukTaxYear(spent_on).label) before -= Number(existing.miles);
      amount = mileageAmount(before, miles, s.mileage_rate_pence, s.mileage_rate_after_10k_pence);
    }
  }
  if (amount == null) throw new FormError('Enter the amount.');
  return {
    spent_on, category, miles, amount_pence: amount, method,
    description: reqStr(fd, 'description', 'Description'),
    supplier: str(fd, 'supplier'), notes: str(fd, 'notes'),
    // Only touch the screening link when the form offered it (it isn't shown for visit mileage or licences).
    ...(fd.has('event_id') ? { event_id: str(fd, 'event_id') } : {}),
  };
}

export async function createExpense(fd: FormData): Promise<ActionResult> {
  return run(async ({ supabase, user }) => {
    const row = await expenseRow(supabase, fd);
    const receipt_path = await uploadDocument(supabase, user.id, 'receipts', fd.get('receipt'));
    check(await supabase.from('expenses').insert({ ...row, receipt_path }));
    return ok(undefined, `Saved: ${row.description}.`);
  });
}

export async function updateExpense(id: string, fd: FormData): Promise<ActionResult> {
  return run(async ({ supabase, user }) => {
    const existing = check(await supabase.from('expenses').select('*').eq('id', id).single<Expense>());
    // Keep the claimed amount unless it's changed, so editing a note doesn't reprice old mileage.
    const row = await expenseRow(supabase, fd, existing);
    const receipt_path = await uploadDocument(supabase, user.id, 'receipts', fd.get('receipt'));
    check(await supabase.from('expenses').update({ ...row, ...(receipt_path ? { receipt_path } : {}) }).eq('id', id));
    if (receipt_path && existing.receipt_path) await supabase.storage.from('documents').remove([existing.receipt_path]);
    return ok('/expenses', 'Saved.');
  });
}

export async function deleteExpense(id: string): Promise<ActionResult> {
  return run(async ({ supabase }) => {
    const existing = check(await supabase.from('expenses').select('receipt_path').eq('id', id).single());
    check(await supabase.from('expenses').delete().eq('id', id));
    if (existing.receipt_path) await supabase.storage.from('documents').remove([existing.receipt_path]);
    return ok('/expenses');
  });
}

/** Claim mileage for logged visits (all waiting, or the ones given). */
export async function claimMileage(bookingIds: string[] | null): Promise<ActionResult> {
  return run(async ({ supabase }) => {
    const trips = (await unclaimedTrips(supabase)).filter((t) => !bookingIds || bookingIds.includes(t.booking_id));
    if (!trips.length) return ok(undefined, 'No mileage waiting to be claimed.');
    const s = await getSettings(supabase);
    const priced = priceMileage(trips, await claimedMiles(supabase), s.mileage_rate_pence, s.mileage_rate_after_10k_pence);
    const home = new Map(trips.map((t) => [t.booking_id, t.home]));
    const demo = new Set(trips.filter((t) => t.is_demo).map((t) => t.booking_id));
    // A claim for a demo visit is demo data too, so clearing the demo removes it.
    check(await supabase.from('expenses').insert(priced.map((p) => ({
      spent_on: p.date, category: 'mileage', miles: p.miles, amount_pence: p.amount_pence, booking_id: p.booking_id, method: 'personal', is_demo: demo.has(p.booking_id),
      description: `${home.get(p.booking_id)} visit, ${fmtDate(p.date)} (${p.miles} miles round trip)`,
    })), { defaultToNull: false }));
    const total = priced.reduce((x, p) => x + p.amount_pence, 0);
    return ok(undefined, `Claimed ${priced.length} trip${priced.length === 1 ? '' : 's'}: £${(total / 100).toFixed(2)}.`);
  });
}

/** Put what Normal Shoes paid Filmbank for a licence into the expenses. */
export async function recordLicencePayment(licenceId: string): Promise<ActionResult> {
  return run(async ({ supabase }) => {
    const l = (await unrecordedLicencePayments(supabase)).find((x) => x.id === licenceId);
    if (!l) throw new FormError('That licence payment is already recorded.');
    check(await supabase.from('expenses').insert({
      spent_on: l.application_date ?? l.start_date, category: 'licence', licence_id: l.id, amount_pence: l.amount_paid_pence, supplier: 'Filmbank', is_demo: Boolean((l as { is_demo?: boolean }).is_demo),
      method: 'bank_transfer', description: `PVSL for ${l.homes?.name ?? 'care home'}${l.licence_number ? ` (${l.licence_number})` : ''}, ${fmtDate(l.start_date)} – ${fmtDate(l.expiry_date)}`,
      notes: l.payment_reference ? `Payment reference ${l.payment_reference}` : null,
    }));
    return ok(undefined, 'Licence payment recorded.');
  });
}
