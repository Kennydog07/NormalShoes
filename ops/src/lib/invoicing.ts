import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { billableVisits, rechargeLine, visitLine, type DraftLine } from './domain/invoicing';
import { rechargeAmount } from './domain/licence';
import type { ISODate } from './domain/dates';
import type { Booking, Client, Licence } from './types';

type Sb = SupabaseClient;

/** Booking ids already on a live (non-void) invoice. */
export async function billedBookingIds(supabase: Sb): Promise<Set<string>> {
  const { data, error } = await supabase.from('invoice_lines').select('booking_id, invoices!inner(status)')
    .not('booking_id', 'is', null).neq('invoices.status', 'void');
  if (error) throw new Error(error.message);
  return new Set(((data ?? []) as { booking_id: string }[]).map((r) => r.booking_id));
}

export interface Unbilled {
  homeId: string;
  visits: Pick<Booking, 'id' | 'booking_date' | 'type' | 'status'>[];
  recharges: { id: string; licence_number: string | null; start_date: ISODate; expiry_date: ISODate; amount: number }[];
}

/** What's waiting to be invoiced, per home (all homes, or one). */
export async function unbilled(supabase: Sb, homeId?: string): Promise<Map<string, Unbilled>> {
  let bq = supabase.from('bookings').select('id, home_id, booking_date, type, status').eq('status', 'completed').eq('type', 'paid');
  let lq = supabase.from('licences').select('*').eq('managed_by', 'normal_shoes').neq('recharge', 'none').is('recharged_at', null);
  if (homeId) { bq = bq.eq('home_id', homeId); lq = lq.eq('home_id', homeId); }
  const [{ data: b, error: be }, { data: l, error: le }, billed] = await Promise.all([bq, lq, billedBookingIds(supabase)]);
  if (be) throw new Error(be.message);
  if (le) throw new Error(le.message);
  const out = new Map<string, Unbilled>();
  const get = (h: string) => out.get(h) ?? out.set(h, { homeId: h, visits: [], recharges: [] }).get(h)!;
  for (const v of billableVisits((b ?? []) as (Booking & { home_id: string })[], billed)) get(v.home_id).visits.push(v);
  for (const x of (l ?? []) as Licence[]) {
    const amount = rechargeAmount(x);
    if (amount > 0) get(x.home_id).recharges.push({ id: x.id, licence_number: x.licence_number, start_date: x.start_date, expiry_date: x.expiry_date, amount });
  }
  return out;
}

/**
 * Create a draft for a client's home: completed visits (in the period, if
 * given) at the client's price, plus every licence recharge not yet billed.
 */
export async function createDraft(supabase: Sb, homeId: string, period?: { start: ISODate; end: ISODate; label: string }, isDemo = false): Promise<string> {
  const { data: client, error: ce } = await supabase.from('clients').select('*').eq('home_id', homeId).maybeSingle<Client>();
  if (ce) throw new Error(ce.message);
  if (!client) throw new Error('Only clients can be invoiced. Convert the lead first.');
  const u = (await unbilled(supabase, homeId)).get(homeId) ?? { visits: [], recharges: [] };
  const visits = period ? u.visits.filter((v) => v.booking_date >= period.start && v.booking_date <= period.end) : u.visits;
  const lines: DraftLine[] = [...visits.map((v) => visitLine(v, client.price_pence)), ...u.recharges.map(rechargeLine)];
  // An invoice for a demo home is demo data too: it's numbered DEMO-… and goes when the demo is cleared.
  const { data: home } = await supabase.from('homes').select('is_demo').eq('id', homeId).maybeSingle<{ is_demo: boolean }>();
  const { data: inv, error } = await supabase.from('invoices')
    .insert({ home_id: homeId, payment_terms_days: client.payment_terms_days, period_label: period?.label ?? null, is_demo: isDemo || Boolean(home?.is_demo) })
    .select('id').single();
  if (error) throw new Error(error.message);
  if (lines.length) {
    const { error: le } = await supabase.from('invoice_lines')
      .insert(lines.map((l, i) => ({ ...l, invoice_id: inv.id, position: i + 1 })), { defaultToNull: false });
    if (le) {
      await supabase.from('invoices').delete().eq('id', inv.id);
      throw new Error(le.message);
    }
  }
  return inv.id as string;
}

/** Add any unbilled licence recharges for a home to its open draft, if it has one. Returns how many. */
export async function addPendingRecharges(supabase: Sb, homeId: string): Promise<number> {
  const { data: draft } = await supabase.from('invoices').select('id').eq('home_id', homeId).eq('status', 'draft')
    .order('created_at', { ascending: false }).limit(1).maybeSingle();
  if (!draft) return 0;
  const u = (await unbilled(supabase, homeId)).get(homeId);
  if (!u?.recharges.length) return 0;
  const { data: last } = await supabase.from('invoice_lines').select('position').eq('invoice_id', draft.id).order('position', { ascending: false }).limit(1).maybeSingle();
  const start = (last?.position ?? 0) + 1;
  const { error } = await supabase.from('invoice_lines')
    .insert(u.recharges.map((r, i) => ({ ...rechargeLine(r), invoice_id: draft.id, position: start + i })), { defaultToNull: false });
  if (error) throw new Error(error.message);
  return u.recharges.length;
}
