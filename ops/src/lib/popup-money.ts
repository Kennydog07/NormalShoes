import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { ISODate } from './domain/dates';
import { eventMoney, type CostLike, type EventMoney, type SaleLike } from './domain/popups';
import { eventTitle } from './popups';
import { fetchAll } from './report-data';
import type { PopEvent } from './types';

/** Amount each screening is billed for on live (issued, paid or draft) invoices. Void invoices don't count. */
async function invoicedByEvent(supabase: SupabaseClient, eventIds: string[]): Promise<Map<string, number>> {
  const out = new Map<string, number>();
  for (let i = 0; i < eventIds.length; i += 200) {
    const chunk = eventIds.slice(i, i + 200);
    const rows = await fetchAll<{ event_id: string; amount_pence: number; invoices: { status: string } | null }>((a, b) =>
      supabase.from('invoice_lines').select('event_id, amount_pence, invoices!inner(status)').in('event_id', chunk).neq('invoices.status', 'void').order('id').range(a, b));
    for (const r of rows) out.set(r.event_id, (out.get(r.event_id) ?? 0) + r.amount_pence);
  }
  return out;
}

export type EventMoneyRow = Pick<PopEvent, 'id' | 'event_date' | 'kind' | 'status' | 'capacity' | 'venue_id' | 'film_id'> & {
  title: string; venueName: string; filmTitle: string; money: EventMoney;
};

/** Every screening in a date range with its money, oldest first. */
export async function eventMoneyRows(supabase: SupabaseClient, from: ISODate, to: ISODate): Promise<EventMoneyRow[]> {
  type Raw = Pick<PopEvent, 'id' | 'event_date' | 'kind' | 'status' | 'capacity' | 'venue_id' | 'film_id' | 'title' | 'hire_fee_pence'> & {
    venues: { name: string } | null; films: { title: string } | null;
    ticket_sales: SaleLike[]; expenses: CostLike[];
  };
  const events = await fetchAll<Raw>((a, b) => supabase.from('events')
    .select('id, event_date, kind, status, capacity, venue_id, film_id, title, hire_fee_pence, venues(name), films(title), ticket_sales(quantity, gross_pence, fees_pence, refunded), expenses(category, amount_pence)')
    .gte('event_date', from).lte('event_date', to).order('event_date').order('id').range(a, b));
  const invoiced = await invoicedByEvent(supabase, events.filter((e) => e.kind === 'hired').map((e) => e.id));
  return events.map((e) => ({
    id: e.id, event_date: e.event_date, kind: e.kind, status: e.status, capacity: e.capacity, venue_id: e.venue_id, film_id: e.film_id,
    title: eventTitle(e), venueName: e.venues?.name ?? '—', filmTitle: e.films?.title ?? '—',
    money: eventMoney(e, e.ticket_sales ?? [], e.expenses ?? [], invoiced.get(e.id) ?? null),
  }));
}

/** One screening's sales, linked expenses, invoice lines and money. */
export async function eventMoneyDetail(supabase: SupabaseClient, e: Pick<PopEvent, 'id' | 'kind' | 'hire_fee_pence'>) {
  const [{ data: sales }, { data: costs }, { data: lines }] = await Promise.all([
    supabase.from('ticket_sales').select('*').eq('event_id', e.id).order('sold_on', { ascending: false }).order('created_at', { ascending: false }),
    supabase.from('expenses').select('id, spent_on, category, description, amount_pence').eq('event_id', e.id).order('spent_on'),
    supabase.from('invoice_lines').select('amount_pence, invoices!inner(id, number, status)').eq('event_id', e.id).neq('invoices.status', 'void'),
  ]);
  const ls = (lines ?? []) as unknown as { amount_pence: number; invoices: { id: string; number: string | null; status: string } }[];
  const invoicedPence = ls.length ? ls.reduce((n, l) => n + l.amount_pence, 0) : null;
  const s = (sales ?? []) as TicketSaleRow[];
  const c = (costs ?? []) as { id: string; spent_on: string; category: string; description: string; amount_pence: number }[];
  return { sales: s, costs: c, invoices: ls.map((l) => l.invoices), money: eventMoney(e, s, c, invoicedPence) };
}

export interface TicketSaleRow {
  id: string; event_id: string; source: string; reference: string | null; sold_on: string;
  quantity: number; gross_pence: number; fees_pence: number; refunded: boolean; notes: string | null; is_demo: boolean;
}

/** Hired screenings that have happened but aren't on a live invoice yet. */
export async function unbilledScreenings(supabase: SupabaseClient) {
  const { data: ev, error } = await supabase.from('events').select('id, event_date, title, hire_fee_pence, venue_id, films(title), venues(name)')
    .eq('kind', 'hired').eq('status', 'done').order('event_date');
  if (error) throw new Error(error.message);
  const events = (ev ?? []) as unknown as (Pick<PopEvent, 'id' | 'event_date' | 'title' | 'hire_fee_pence' | 'venue_id'> & { films: { title: string } | null; venues: { name: string } | null })[];
  const billed = await invoicedByEvent(supabase, events.map((e) => e.id));
  return events.filter((e) => !billed.has(e.id)).map((e) => ({ id: e.id, date: e.event_date, title: eventTitle(e), fee: e.hire_fee_pence, venueId: e.venue_id, venueName: e.venues?.name ?? 'Venue' }));
}
