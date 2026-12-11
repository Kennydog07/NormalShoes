import 'server-only';
import { renderToBuffer } from '@react-pdf/renderer';
import type { SupabaseClient } from '@supabase/supabase-js';
import { createElement } from 'react';
import { getSettings } from './data';
import { loadLogo } from './logo';
import { InvoicePdf } from './pdf/invoice-pdf';
import { homeAddress, type Contact, type Home, type Invoice, type InvoiceLine } from './types';

/** Render an invoice (draft or issued) to a PDF buffer. */
export async function renderInvoicePdf(supabase: SupabaseClient, id: string): Promise<{ pdf: Buffer; invoice: Invoice & { homes: Home }; filename: string } | null> {
  const { data: inv } = await supabase.from('invoices').select('*, homes(*), invoice_lines(*)').eq('id', id)
    .maybeSingle<Invoice & { homes: Home; invoice_lines: InvoiceLine[] }>();
  if (!inv) return null;
  const settings = await getSettings(supabase);
  let billTo = { name: inv.bill_to_name ?? inv.homes.name, address: inv.bill_to_address ?? homeAddress(inv.homes), email: inv.bill_to_email };
  if (inv.status === 'draft' && !inv.bill_to_email) {
    const { data: c } = await supabase.from('contacts').select('*').eq('home_id', inv.home_id).order('is_billing', { ascending: false });
    const best = ((c ?? []) as Contact[]).find((x) => x.email) ?? null;
    billTo = { ...billTo, email: best?.email ?? inv.homes.email };
  }
  const doc = createElement(InvoicePdf, {
    i: {
      business: { name: settings.business_name, address: settings.business_address, email: settings.business_email, phone: settings.business_phone, logo: await loadLogo(supabase, settings.logo_path) },
      bank: { name: settings.bank_name, accountName: settings.bank_account_name, sortCode: settings.bank_sort_code, accountNumber: settings.bank_account_number },
      number: inv.number, issueDate: inv.issue_date, dueDate: inv.due_date, termsDays: inv.payment_terms_days, periodLabel: inv.period_label,
      billTo, lines: [...inv.invoice_lines].sort((a, b) => a.position - b.position).map((l) => ({ ...l, quantity: Number(l.quantity) })),
      totalPence: inv.total_pence, notes: inv.notes, status: inv.status,
    },
  });
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const pdf = await renderToBuffer(doc as any);
  const filename = `${inv.number ?? 'DRAFT'} - ${inv.homes.name}.pdf`.replace(/[^\w .-]/g, '');
  return { pdf, invoice: inv, filename };
}
