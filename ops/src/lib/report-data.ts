import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { addDays, type ISODate } from './domain/dates';
import type { PlExpense, PlInvoice, PlLine, PlSale, ReportLicence, VisitRow } from './domain/reports';
import type { Licence } from './types';

/** PostgREST returns at most 1,000 rows a request, so read in pages until a short page comes back. */
export async function fetchAll<T>(
  build: (from: number, to: number) => PromiseLike<{ data: unknown; error: { message: string } | null }>,
  pageSize = 1000,
): Promise<T[]> {
  const out: T[] = [];
  for (let from = 0; ; from += pageSize) {
    const res = await build(from, from + pageSize - 1);
    if (res.error) throw new Error(res.error.message);
    const data = res.data as T[] | null;
    out.push(...(data ?? []));
    if (!data || data.length < pageSize) return out;
  }
}

/** Invoices issued or paid in the range, their lines, and expenses: profitAndLoss picks the date for the basis. */
export async function plData(supabase: SupabaseClient, start: ISODate, end: ISODate) {
  const [invoices, expenses, sales] = await Promise.all([
    fetchAll<PlInvoice>((a, b) => supabase.from('invoices').select('id, status, issue_date, paid_on, total_pence, is_demo, venue_id')
      .in('status', ['issued', 'paid'])
      .or(`and(issue_date.gte.${start},issue_date.lte.${end}),and(paid_on.gte.${start},paid_on.lte.${end})`)
      .order('id').range(a, b)),
    fetchAll<PlExpense>((a, b) => supabase.from('expenses').select('spent_on, category, amount_pence, is_demo, booking_id, licence_id, event_id')
      .gte('spent_on', start).lte('spent_on', end).order('spent_on').order('id').range(a, b)),
    fetchAll<PlSale>((a, b) => supabase.from('ticket_sales').select('sold_on, gross_pence, fees_pence, refunded, is_demo')
      .gte('sold_on', start).lte('sold_on', end).order('sold_on').order('id').range(a, b)),
  ]);
  const ids = invoices.map((i) => i.id);
  const lines: PlLine[] = [];
  for (let i = 0; i < ids.length; i += 200) {
    const chunk = ids.slice(i, i + 200);
    lines.push(...await fetchAll<PlLine>((a, b) => supabase.from('invoice_lines').select('invoice_id, kind, amount_pence')
      .in('invoice_id', chunk).order('id').range(a, b)));
  }
  return { invoices, lines, expenses, sales };
}

/** Every income and expense item in a range, one per row, for the transactions CSV. */
export async function transactions(supabase: SupabaseClient, start: ISODate, end: ISODate) {
  const [invoices, expenses, sales] = await Promise.all([
    fetchAll<PlInvoice & { number: string | null; homes: { name: string } | null; venues: { name: string } | null; paid_method: string | null; is_demo: boolean }>((a, b) =>
      supabase.from('invoices').select('id, number, status, issue_date, paid_on, paid_method, total_pence, is_demo, homes(name), venues(name)')
        .in('status', ['issued', 'paid'])
        .or(`and(issue_date.gte.${start},issue_date.lte.${end}),and(paid_on.gte.${start},paid_on.lte.${end})`)
        .order('issue_date').order('id').range(a, b)),
    fetchAll<PlExpense & { description: string; supplier: string | null; method: string | null; miles: number | null; is_demo: boolean }>((a, b) =>
      supabase.from('expenses').select('spent_on, category, description, supplier, method, miles, amount_pence, is_demo')
        .gte('spent_on', start).lte('spent_on', end).order('spent_on').order('id').range(a, b)),
    fetchAll<PlSale & { source: string; reference: string | null; quantity: number; events: { event_date: string; title: string | null; films: { title: string } | null; venues: { name: string } | null } | null }>((a, b) =>
      supabase.from('ticket_sales').select('sold_on, source, reference, quantity, gross_pence, fees_pence, refunded, is_demo, events(event_date, title, films(title), venues(name))')
        .gte('sold_on', start).lte('sold_on', end).order('sold_on').order('id').range(a, b)),
  ]);
  return { invoices, expenses, sales };
}

export async function visitRows(supabase: SupabaseClient, start: ISODate, end: ISODate): Promise<VisitRow[]> {
  type Raw = { audience: number | null; bookings: { booking_date: ISODate; type: 'taster' | 'paid'; homes: { name: string } | null } | null; visit_films: { id: string }[] };
  const raw = await fetchAll<Raw>((a, b) => supabase.from('visits')
    .select('audience, bookings!inner(booking_date, type, homes(name)), visit_films(id)')
    .gte('bookings.booking_date', start).lt('bookings.booking_date', addDays(end, 1))
    .order('id').range(a, b));
  return raw.filter((r) => r.bookings).map((r) => ({
    date: r.bookings!.booking_date, home: r.bookings!.homes?.name ?? '—', type: r.bookings!.type,
    audience: r.audience, films: r.visit_films?.length ?? 0,
  }));
}

export type LicenceReportRow = ReportLicence & Pick<Licence, 'id' | 'type' | 'licence_number' | 'band_label' | 'payment_reference' | 'application_date'> & { is_demo: boolean; homes: { name: string } | null };

export async function licenceRows(supabase: SupabaseClient): Promise<LicenceReportRow[]> {
  return fetchAll<LicenceReportRow>((a, b) => supabase.from('licences')
    .select('id, type, licence_number, band_label, managed_by, start_date, expiry_date, cost_pence, amount_paid_pence, application_date, payment_reference, recharge, recharge_fee_pence, recharged_at, is_demo, homes(name)')
    .order('expiry_date', { ascending: false }).order('id').range(a, b));
}
