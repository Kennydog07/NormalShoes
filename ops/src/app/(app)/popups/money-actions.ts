'use server';

import { ok, type ActionResult } from '@/lib/actions';
import { fmtDate, todayLondon } from '@/lib/domain/dates';
import { filmFee, venueHire, type HireBasis } from '@/lib/domain/popups';
import { newOrders, parseTicketSheet, sourceLabel, TICKET_SOURCES, type TicketSource } from '@/lib/domain/ticket-import';
import { FormError, int, pence, reqDate, str } from '@/lib/form';
import { check, run } from '@/lib/safe-action';
import { readSpreadsheet } from '@/lib/sheet-reader';
import type { SupabaseClient } from '@supabase/supabase-js';

// Pop-up money: ticket sales, costs linked to a screening, and invoicing a venue for a hired screening.
// Ticket sales keep no buyer names or emails: only references, dates, numbers and amounts.

type EventMoneyRow = {
  id: string; kind: 'ticketed' | 'hired'; status: string; event_date: string; title: string | null; is_demo: boolean;
  hire_fee_pence: number | null; licence_min_fee_pence: number | null; licence_share_pct: number | null; licence_provider: string | null;
  venue_id: string; venues: { name: string; hire_basis: HireBasis; hire_fee_pence: number | null; hire_share_pct: number | null } | null;
  films: { title: string } | null;
};

async function loadEvent(supabase: SupabaseClient, id: string): Promise<EventMoneyRow> {
  return check(await supabase.from('events')
    .select('id, kind, status, event_date, title, is_demo, hire_fee_pence, licence_min_fee_pence, licence_share_pct, licence_provider, venue_id, venues(name, hire_basis, hire_fee_pence, hire_share_pct), films(title)')
    .eq('id', id).single<EventMoneyRow>());
}

const label = (e: EventMoneyRow) => `${e.title?.trim() || e.films?.title || 'Screening'}, ${fmtDate(e.event_date)}`;

/** A sale entered by hand: door takings or one order from a ticketing site. */
export async function addSale(eventId: string, fd: FormData): Promise<ActionResult> {
  return run(async ({ supabase }) => {
    const e = await loadEvent(supabase, eventId);
    const source = (str(fd, 'source') ?? 'door') as TicketSource;
    if (!TICKET_SOURCES.some((s) => s.value === source)) throw new FormError('Pick where the tickets were sold.');
    const sold_on = reqDate(fd, 'sold_on', 'Date sold');
    if (sold_on > todayLondon()) throw new FormError('The date sold can’t be in the future.');
    const quantity = int(fd, 'quantity');
    if (quantity == null || quantity < 1) throw new FormError('Enter how many tickets.');
    const gross = pence(fd, 'gross');
    if (gross == null) throw new FormError('Enter how much was paid (£0 for free tickets).');
    const fees = pence(fd, 'fees') ?? 0;
    const reference = str(fd, 'reference');
    check(await supabase.from('ticket_sales').insert({
      event_id: eventId, source, reference, sold_on, quantity, gross_pence: gross, fees_pence: fees, notes: str(fd, 'notes'), is_demo: e.is_demo,
    }));
    return ok(undefined, `Recorded ${quantity} ticket${quantity === 1 ? '' : 's'}.`);
  });
}

export async function setSaleRefunded(saleId: string, refunded: boolean): Promise<ActionResult> {
  return run(async ({ supabase }) => {
    check(await supabase.from('ticket_sales').update({ refunded }).eq('id', saleId));
    return ok();
  });
}

export async function deleteSale(saleId: string): Promise<ActionResult> {
  return run(async ({ supabase }) => {
    check(await supabase.from('ticket_sales').delete().eq('id', saleId));
    return ok();
  });
}

/** Read an orders export from TicketSource, Eventbrite or similar; add the orders not already recorded. */
export async function importSales(eventId: string, fd: FormData): Promise<ActionResult> {
  return run(async ({ supabase }) => {
    const e = await loadEvent(supabase, eventId);
    const file = fd.get('file');
    if (!(file instanceof File) || file.size === 0) throw new FormError('Choose the orders file (CSV or Excel).');
    if (file.size > 5 * 1024 * 1024) throw new FormError('That file is over 5 MB. Export just this screening’s orders.');
    let sheets;
    try { sheets = readSpreadsheet(file.name, new Uint8Array(await file.arrayBuffer())); } catch { throw new FormError('Couldn’t read that file. Save it as CSV or .xlsx and try again.'); }
    const parsed = parseTicketSheet(sheets, todayLondon());
    if ('error' in parsed) throw new FormError(parsed.error);
    const chosen = str(fd, 'source');
    const source: TicketSource = chosen && chosen !== 'auto' && TICKET_SOURCES.some((s) => s.value === chosen) ? chosen as TicketSource : parsed.source;
    if (parsed.events.length > 1 && fd.get('several') !== 'on') {
      throw new FormError(`This file has orders for ${parsed.events.length} events (${parsed.events.slice(0, 3).join('; ')}${parsed.events.length > 3 ? '…' : ''}). Export only this screening’s orders, or tick “The file is only this screening”.`);
    }
    if (!parsed.orders.length) throw new FormError('No orders found in that file.');

    // A reference is unique per ticketing site across all screenings, so look everywhere.
    const refs = parsed.orders.map((o) => o.reference);
    const existing = new Map<string, string>();
    for (let i = 0; i < refs.length; i += 200) {
      const { data } = await supabase.from('ticket_sales').select('reference, event_id').eq('source', source).in('reference', refs.slice(i, i + 200));
      for (const r of data ?? []) existing.set(r.reference as string, r.event_id as string);
    }
    const { fresh, already } = newOrders(parsed.orders, new Set(existing.keys()));
    const elsewhere = [...existing.values()].filter((id) => id !== eventId).length;
    if (fresh.length) {
      check(await supabase.from('ticket_sales').insert(fresh.map((o) => ({
        event_id: eventId, source, reference: o.reference, sold_on: o.sold_on, quantity: o.quantity,
        gross_pence: o.gross_pence, fees_pence: Math.min(o.fees_pence, o.gross_pence), refunded: o.refunded, notes: null, is_demo: e.is_demo,
      })), { defaultToNull: false }));
    }
    const tickets = fresh.filter((o) => !o.refunded).reduce((n, o) => n + o.quantity, 0);
    const bits = [`${fresh.length} new order${fresh.length === 1 ? '' : 's'} (${tickets} ticket${tickets === 1 ? '' : 's'}) from ${sourceLabel(source)}`];
    if (already) bits.push(`${already} already recorded${elsewhere ? `, ${elsewhere} of them on another screening` : ''}`);
    if (parsed.skippedRows) bits.push(`${parsed.skippedRows} row${parsed.skippedRows === 1 ? '' : 's'} skipped`);
    if (parsed.undatedRows) bits.push(`${parsed.undatedRows} without a date, dated today`);
    return ok(`/popups/${eventId}`, `${bits.join('; ')}.`);
  });
}

/** Record the film licence fee or the venue hire as an expense linked to this screening, worked out from the takings. */
export async function recordEventCost(eventId: string, which: 'film' | 'hire'): Promise<ActionResult> {
  return run(async ({ supabase }) => {
    const e = await loadEvent(supabase, eventId);
    const category = which === 'film' ? 'film_hire' : 'venue_hire';
    const { count } = await supabase.from('expenses').select('id', { count: 'exact', head: true }).eq('event_id', eventId).eq('category', category);
    if (count) throw new FormError(which === 'film' ? 'The film fee is already recorded for this screening. Edit it under Expenses.' : 'The venue hire is already recorded for this screening. Edit it under Expenses.');
    const { data: sales } = await supabase.from('ticket_sales').select('gross_pence, refunded').eq('event_id', eventId);
    const takings = e.kind === 'hired' ? (e.hire_fee_pence ?? 0) : (sales ?? []).filter((s) => !s.refunded).reduce((n, s) => n + (s.gross_pence as number), 0);
    let amount: number;
    let supplier: string | null;
    if (which === 'film') {
      amount = filmFee(takings, e.licence_min_fee_pence, e.licence_share_pct);
      supplier = e.licence_provider;
    } else {
      if (e.kind === 'hired') throw new FormError('The venue hired you for this one, so there’s no venue hire to pay.');
      const v = e.venues!;
      amount = venueHire(takings, v.hire_basis, v.hire_fee_pence, v.hire_share_pct);
      supplier = v.name;
    }
    if (amount <= 0) throw new FormError(which === 'film' ? 'No film fee to record: add the licence minimum or share on the screening first.' : 'No venue hire to record: the venue’s terms are free or not set.');
    const today = todayLondon();
    check(await supabase.from('expenses').insert({
      spent_on: e.event_date < today ? e.event_date : today, category, amount_pence: amount, supplier, method: 'bank_transfer', event_id: eventId, is_demo: e.is_demo,
      description: `${which === 'film' ? 'Film licence' : 'Venue hire'}: ${label(e)}`,
    }));
    return ok(undefined, `Recorded ${which === 'film' ? 'the film fee' : 'the venue hire'}. Check the amount under Expenses once you have the bill.`);
  });
}

/** A draft invoice to the venue for a hired screening that has happened, at the agreed fee. Adds to the venue's open draft if it has one. */
export async function invoiceVenue(eventId: string): Promise<ActionResult> {
  return run(async ({ supabase }) => {
    const e = await loadEvent(supabase, eventId);
    if (e.kind !== 'hired') throw new FormError('Only a screening the venue hired you for is invoiced. Ticketed screenings are paid by buyers.');
    if (e.status !== 'done') throw new FormError('Mark the screening as done first.');
    if (e.hire_fee_pence == null) throw new FormError('Add the fee the venue agreed to pay on the screening first.');
    let { data: draft } = await supabase.from('invoices').select('id').eq('venue_id', e.venue_id).eq('status', 'draft')
      .order('created_at', { ascending: false }).limit(1).maybeSingle();
    if (!draft) {
      draft = check(await supabase.from('invoices').insert({ venue_id: e.venue_id, home_id: null, is_demo: e.is_demo }).select('id').single());
    }
    const { data: last } = await supabase.from('invoice_lines').select('position').eq('invoice_id', draft!.id).order('position', { ascending: false }).limit(1).maybeSingle();
    const { error } = await supabase.from('invoice_lines').insert({
      invoice_id: draft!.id, kind: 'other', event_id: eventId, description: `Pop-up cinema screening: ${label(e)}`,
      quantity: 1, unit_pence: e.hire_fee_pence, position: (last?.position ?? 0) + 1,
    });
    if (error) {
      // Don't leave an empty draft behind.
      const { count } = await supabase.from('invoice_lines').select('id', { count: 'exact', head: true }).eq('invoice_id', draft!.id);
      if (!count) await supabase.from('invoices').delete().eq('id', draft!.id).eq('status', 'draft');
      check({ data: null, error });
    }
    return ok(`/invoices/${draft!.id}`, 'Added to a draft invoice for the venue. Check it, then issue it.');
  });
}
