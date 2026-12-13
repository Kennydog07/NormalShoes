'use server';

import { ok, type ActionResult } from '@/lib/actions';
import { fmtDate, todayLondon } from '@/lib/domain/dates';
import { emailConfigured, sendEmail, validEmails } from '@/lib/email';
import { FormError, date, int, pence, reqDate, reqStr, str } from '@/lib/form';
import { renderInvoicePdf } from '@/lib/invoice-pdf-data';
import { createDraft, unbilled } from '@/lib/invoicing';
import { getSettings } from '@/lib/data';
import { previousMonth, rechargeLine, visitLine } from '@/lib/domain/invoicing';
import { check, run } from '@/lib/safe-action';
import type { Client } from '@/lib/types';
import type { SupabaseClient } from '@supabase/supabase-js';

export async function newDraft(homeId: string, period: 'all' | 'last_month'): Promise<ActionResult> {
  return run(async ({ supabase }) => {
    const p = period === 'last_month' ? previousMonth(todayLondon()) : undefined;
    const id = await createDraft(supabase, homeId, p);
    return ok(`/invoices/${id}`);
  });
}

/** One draft per client with completed visits last month (or recharges waiting). */
export async function draftAllLastMonth(): Promise<ActionResult> {
  return run(async ({ supabase }) => {
    const p = previousMonth(todayLondon());
    const waiting = await unbilled(supabase);
    const { data: drafts } = await supabase.from('invoices').select('home_id').eq('status', 'draft');
    const hasDraft = new Set((drafts ?? []).map((d) => d.home_id as string));
    let n = 0;
    for (const u of waiting.values()) {
      if (hasDraft.has(u.homeId)) continue;
      const inPeriod = u.visits.some((v) => v.booking_date >= p.start && v.booking_date <= p.end);
      if (!inPeriod && !u.recharges.length) continue;
      await createDraft(supabase, u.homeId, p);
      n++;
    }
    return ok('/invoices?view=draft', n ? `${n} draft${n === 1 ? '' : 's'} created for ${p.label}.` : `Nothing to bill for ${p.label} (homes that already have a draft were skipped).`);
  });
}

export async function saveDraftDetails(id: string, fd: FormData): Promise<ActionResult> {
  return run(async ({ supabase }) => {
    const terms = int(fd, 'payment_terms_days') ?? 14;
    if (terms < 0 || terms > 120) throw new FormError('Payment terms are between 0 and 120 days.');
    const email = str(fd, 'bill_to_email');
    if (email && !validEmails(email)) throw new FormError('That email address doesn’t look right.');
    check(await supabase.from('invoices').update({
      payment_terms_days: terms, period_label: str(fd, 'period_label'), notes: str(fd, 'notes'),
      bill_to_name: str(fd, 'bill_to_name'), bill_to_email: email, bill_to_address: str(fd, 'bill_to_address'),
    }).eq('id', id).eq('status', 'draft'));
    return ok(undefined, 'Saved.');
  });
}

async function nextPosition(supabase: SupabaseClient, id: string) {
  const { data } = await supabase.from('invoice_lines').select('position').eq('invoice_id', id).order('position', { ascending: false }).limit(1).maybeSingle();
  return (data?.position ?? 0) + 1;
}

export async function addOtherLine(id: string, fd: FormData): Promise<ActionResult> {
  return run(async ({ supabase }) => {
    const qty = Number(str(fd, 'quantity') ?? '1');
    if (!Number.isFinite(qty) || qty <= 0) throw new FormError('Quantity must be more than 0.');
    const unit = pence(fd, 'unit');
    if (unit == null) throw new FormError('Enter the price.');
    check(await supabase.from('invoice_lines').insert({
      invoice_id: id, kind: 'other', description: reqStr(fd, 'description', 'Description'), quantity: qty, unit_pence: unit,
      position: await nextPosition(supabase, id),
    }));
    return ok(undefined, 'Line added.');
  });
}

export async function updateLine(lineId: string, fd: FormData): Promise<ActionResult> {
  return run(async ({ supabase }) => {
    const qty = Number(str(fd, 'quantity') ?? '1');
    if (!Number.isFinite(qty) || qty <= 0) throw new FormError('Quantity must be more than 0.');
    const unit = pence(fd, 'unit');
    if (unit == null) throw new FormError('Enter the price.');
    check(await supabase.from('invoice_lines').update({ description: reqStr(fd, 'description', 'Description'), quantity: qty, unit_pence: unit }).eq('id', lineId));
    return ok();
  });
}

export async function deleteLine(lineId: string): Promise<ActionResult> {
  return run(async ({ supabase }) => {
    check(await supabase.from('invoice_lines').delete().eq('id', lineId));
    return ok();
  });
}

/** Add one unbilled visit or licence recharge for this home to the draft. */
export async function addUnbilled(id: string, what: { booking?: string; licence?: string }): Promise<ActionResult> {
  return run(async ({ supabase }) => {
    const inv = check(await supabase.from('invoices').select('home_id').eq('id', id).single());
    if (!inv.home_id) throw new FormError('Visits and licence recharges only go on a care home’s invoice.');
    const u = (await unbilled(supabase, inv.home_id)).get(inv.home_id);
    let line;
    if (what.booking) {
      const v = u?.visits.find((x) => x.id === what.booking);
      if (!v) throw new FormError('That visit is no longer waiting to be billed.');
      const client = check(await supabase.from('clients').select('*').eq('home_id', inv.home_id).single<Client>());
      line = visitLine(v, client.price_pence);
    } else {
      const r = u?.recharges.find((x) => x.id === what.licence);
      if (!r) throw new FormError('That licence recharge is no longer waiting to be billed.');
      line = rechargeLine(r);
    }
    check(await supabase.from('invoice_lines').insert({ ...line, invoice_id: id, position: await nextPosition(supabase, id) }, { defaultToNull: false }));
    return ok();
  });
}

export async function deleteDraft(id: string): Promise<ActionResult> {
  return run(async ({ supabase }) => {
    check(await supabase.from('invoices').delete().eq('id', id).eq('status', 'draft'));
    return ok('/invoices');
  });
}

export async function issueInvoice(id: string, fd: FormData): Promise<ActionResult> {
  return run(async ({ supabase }) => {
    const issueOn = date(fd, 'issue_date') ?? todayLondon();
    const number = check(await supabase.rpc('issue_invoice', { p_invoice: id, p_issue_date: issueOn })) as string;
    return ok(`/invoices/${id}`, `Issued as ${number}.`);
  });
}

export async function emailInvoice(id: string, fd: FormData): Promise<ActionResult> {
  return run(async ({ supabase }) => {
    if (!emailConfigured()) throw new FormError('Email isn’t set up yet. Download the PDF, send it yourself, then press “Mark as sent”.');
    const to = reqStr(fd, 'to', 'To');
    const cc = str(fd, 'cc');
    if (!validEmails(to) || (cc && !validEmails(cc))) throw new FormError('Check the email addresses.');
    const r = await renderInvoicePdf(supabase, id);
    if (!r) throw new FormError('Invoice not found.');
    if (r.invoice.status === 'draft' || !r.invoice.number) throw new FormError('Issue the invoice before emailing it.');
    if (r.invoice.status === 'void') throw new FormError('This invoice has been voided.');
    const subject = reqStr(fd, 'subject', 'Subject');
    const text = reqStr(fd, 'body', 'Message');
    const settings = await getSettings(supabase);
    try {
      const sent = await sendEmail({ to, cc, replyTo: settings.business_email, subject, text, attachments: [{ filename: r.filename, content: r.pdf, contentType: 'application/pdf' }] });
      await supabase.from('email_log').insert({ invoice_id: id, to_address: to, cc_address: cc, subject, ok: true, provider_id: sent.id });
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      await supabase.from('email_log').insert({ invoice_id: id, to_address: to, cc_address: cc, subject, ok: false, error: msg.slice(0, 500) });
      throw new FormError(`The email didn’t send: ${msg}. Nothing has been marked as sent.`);
    }
    check(await supabase.from('invoices').update({ sent_at: new Date().toISOString(), sent_to: [to, cc].filter(Boolean).join(', ') }).eq('id', id));
    return ok(undefined, `Sent to ${to}.`);
  });
}

export async function markSent(id: string, fd: FormData): Promise<ActionResult> {
  return run(async ({ supabase }) => {
    const to = str(fd, 'sent_to');
    const on = date(fd, 'sent_on') ?? todayLondon();
    check(await supabase.from('invoices').update({ sent_at: `${on}T12:00:00Z`, sent_to: to }).eq('id', id).neq('status', 'draft'));
    return ok(undefined, 'Marked as sent.');
  });
}

export async function recordPayment(id: string, fd: FormData): Promise<ActionResult> {
  return run(async ({ supabase }) => {
    const on = reqDate(fd, 'paid_on', 'Date paid');
    if (on > todayLondon()) throw new FormError('The payment date can’t be in the future.');
    check(await supabase.from('invoices').update({ status: 'paid', paid_on: on, paid_method: str(fd, 'paid_method') ?? 'bank_transfer' }).eq('id', id));
    return ok(undefined, `Payment recorded for ${fmtDate(on)}.`);
  });
}

export async function undoPayment(id: string): Promise<ActionResult> {
  return run(async ({ supabase }) => {
    check(await supabase.from('invoices').update({ status: 'issued', paid_on: null, paid_method: null }).eq('id', id).eq('status', 'paid'));
    return ok();
  });
}

export async function voidInvoice(id: string, fd: FormData): Promise<ActionResult> {
  return run(async ({ supabase }) => {
    check(await supabase.from('invoices').update({ status: 'void', void_reason: reqStr(fd, 'void_reason', 'Reason') }).eq('id', id));
    return ok(undefined, 'Voided. Its visits and licence recharges can now go on a new invoice.');
  });
}
