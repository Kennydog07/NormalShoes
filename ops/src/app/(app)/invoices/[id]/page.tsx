import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ActionButton, DraftForm } from '@/components/draft-form';
import { InvoiceBadge } from '@/components/status';
import { Alert, Card, Dl, Empty, Field, PageHeader } from '@/components/ui';
import { getSettings } from '@/lib/data';
import { fmtDate, fmtDateTime, todayLondon } from '@/lib/domain/dates';
import { invoiceEmail, invoiceView, methodLabel, PAYMENT_METHODS } from '@/lib/domain/invoicing';
import { fmtMoney, penceToInput } from '@/lib/domain/money';
import { emailConfigured } from '@/lib/email';
import { homeDirectory } from '@/lib/homes';
import { unbilled } from '@/lib/invoicing';
import { requireUser } from '@/lib/supabase/server';
import { invoiceCustomer, type Contact, type Home, type Invoice, type InvoiceLine, type Venue } from '@/lib/types';
import {
  addOtherLine, addUnbilled, deleteDraft, deleteLine, emailInvoice, issueInvoice, markSent, recordPayment,
  saveDraftDetails, undoPayment, updateLine, voidInvoice,
} from '../actions';

export const metadata = { title: 'Invoice' };

type Row = Invoice & { homes: Home | null; venues: Venue | null; invoice_lines: InvoiceLine[] };

export default async function InvoicePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { supabase } = await requireUser();
  const { data } = await supabase.from('invoices').select('*, homes(*), venues(*), invoice_lines(*)').eq('id', id).maybeSingle<Row>();
  if (!data) notFound();
  const inv = data;
  const today = todayLondon();
  const { view, daysOverdue } = invoiceView(inv, today);
  const lines = [...inv.invoice_lines].sort((a, b) => a.position - b.position);
  const homes = await homeDirectory(supabase);
  const homeRef = homes.find((h) => h.id === inv.home_id);
  const who = invoiceCustomer(inv);
  const whoHref = who.href ?? homeRef?.href ?? '/clients';
  const draft = inv.status === 'draft';

  return (
    <>
      <PageHeader
        back={{ href: draft ? '/invoices?view=draft' : '/invoices?view=all', label: 'Invoices' }}
        title={<span className="flex flex-wrap items-center gap-2">{inv.number ?? 'Draft invoice'} <InvoiceBadge view={view} daysOverdue={daysOverdue} /></span>}
        subtitle={<><Link href={whoHref} className="underline">{who.name}</Link>{inv.period_label ? ` · ${inv.period_label}` : ''} · {fmtMoney(inv.total_pence)}</>}
        actions={<a href={`/invoices/${inv.id}/pdf`} target="_blank" rel="noopener" className="inline-flex min-h-11 items-center rounded-lg border border-stone-300 bg-white px-4 text-sm font-semibold hover:bg-stone-50 md:min-h-9">{draft ? 'Preview PDF' : 'PDF'}</a>}
      />
      {inv.is_demo && <div className="mb-4"><Alert tone="blue">This is demo data. Clearing the demo removes it.</Alert></div>}
      {inv.status === 'void' && <div className="mb-4"><Alert tone="amber" title={`Voided ${fmtDateTime(inv.voided_at)}`}>{inv.void_reason}</Alert></div>}
      <div className="grid gap-5 lg:grid-cols-[1fr_22rem]">
        <div className="space-y-5">
          <Lines />
          {draft && <Waiting />}
          {!draft && <Details />}
        </div>
        <div className="space-y-5">
          {draft ? <><Issue /><DraftDetails /></> : <><Send /><Payment /><Void /><Log /></>}
        </div>
      </div>
    </>
  );

  function Lines() {
    return (
      <Card title="Lines">
        {lines.length === 0 ? <Empty>No lines yet. Add a visit, a licence recharge or another item.</Empty> : (
          <div className="-mx-4 overflow-x-auto">
            <table className="table">
              <thead><tr><th>Description</th><th className="text-right">Qty</th><th className="text-right">Unit</th><th className="text-right">Amount</th>{draft && <th><span className="sr-only">Actions</span></th>}</tr></thead>
              <tbody>
                {lines.map((l) => (
                  <tr key={l.id}>
                    <td>
                      {l.description}
                      {l.booking_id && <div><Link href={`/bookings/${l.booking_id}`} className="text-xs text-stone-500 underline">Booking</Link></div>}
                      {l.licence_id && <div><Link href={`/licences/${l.licence_id}`} className="text-xs text-stone-500 underline">Licence</Link></div>}
                      {l.event_id && <div><Link href={`/popups/${l.event_id}`} className="text-xs text-stone-500 underline">Pop-up screening</Link></div>}
                      {draft && (
                        <details className="mt-2">
                          <summary className="cursor-pointer text-xs font-semibold text-brand-700">Edit</summary>
                          <DraftForm action={updateLine.bind(null, l.id)} submitLabel="Save line" className="mt-2 space-y-2">
                            <input name="description" defaultValue={l.description} className="input" aria-label="Description" required />
                            <div className="grid grid-cols-2 gap-2">
                              <input name="quantity" defaultValue={String(l.quantity)} inputMode="decimal" className="input" aria-label="Quantity" />
                              <input name="unit" defaultValue={penceToInput(l.unit_pence)} inputMode="decimal" className="input" aria-label="Unit price (£)" />
                            </div>
                          </DraftForm>
                        </details>
                      )}
                    </td>
                    <td className="text-right tabular-nums">{Number(l.quantity)}</td>
                    <td className="text-right tabular-nums">{fmtMoney(l.unit_pence)}</td>
                    <td className="text-right tabular-nums">{fmtMoney(l.amount_pence)}</td>
                    {draft && <td className="text-right"><ActionButton action={deleteLine.bind(null, l.id)} variant="danger">Remove</ActionButton></td>}
                  </tr>
                ))}
              </tbody>
              <tfoot><tr><td colSpan={3} className="px-3 py-2 text-right font-semibold">Total (no VAT)</td><td className="px-3 py-2 text-right font-bold tabular-nums">{fmtMoney(inv.total_pence)}</td>{draft && <td />}</tr></tfoot>
            </table>
          </div>
        )}
        {draft && (
          <details className="mt-4">
            <summary className="cursor-pointer text-sm font-semibold text-brand-700">+ Add another item</summary>
            <DraftForm action={addOtherLine.bind(null, inv.id)} draftKey={`invoice:${inv.id}:line`} resetOnSuccess submitLabel="Add line" className="mt-3 space-y-3">
              <Field label="Description" name="description"><input id="description" name="description" className="input" placeholder="e.g. Extra screening, Christmas special" required /></Field>
              <div className="grid grid-cols-2 gap-3">
                <Field label="Quantity" name="quantity"><input id="quantity" name="quantity" defaultValue="1" inputMode="decimal" className="input" /></Field>
                <Field label="Unit price (£)" name="unit"><input id="unit" name="unit" inputMode="decimal" className="input" placeholder="149.00" required /></Field>
              </div>
            </DraftForm>
          </details>
        )}
      </Card>
    );
  }

  async function Waiting() {
    if (!inv.home_id) return null;
    const u = (await unbilled(supabase, inv.home_id)).get(inv.home_id);
    if (!u || (!u.visits.length && !u.recharges.length)) return null;
    return (
      <Card title="Not yet billed for this home">
        <ul className="divide-y divide-stone-100">
          {u.visits.map((v) => (
            <li key={v.id} className="flex items-center justify-between gap-2 py-2 text-sm">
              <span>Visit {fmtDate(v.booking_date)}</span>
              <ActionButton action={addUnbilled.bind(null, inv.id, { booking: v.id })}>Add</ActionButton>
            </li>
          ))}
          {u.recharges.map((r) => (
            <li key={r.id} className="flex items-center justify-between gap-2 py-2 text-sm">
              <span>Licence recharge {r.licence_number ?? ''} · {fmtMoney(r.amount)}</span>
              <ActionButton action={addUnbilled.bind(null, inv.id, { licence: r.id })}>Add</ActionButton>
            </li>
          ))}
        </ul>
      </Card>
    );
  }

  async function Issue() {
    return (
      <Card title="Issue">
        <p className="mb-3 text-sm text-stone-600">Issuing gives the invoice its number and locks the lines. Due {inv.payment_terms_days} days after the invoice date.</p>
        <DraftForm action={issueInvoice.bind(null, inv.id)} submitLabel="Issue invoice" confirm="Issue this invoice? It gets the next number and can no longer be edited.">
          <Field label="Invoice date" name="issue_date"><input id="issue_date" name="issue_date" type="date" defaultValue={today} max={today} className="input" /></Field>
        </DraftForm>
        <div className="mt-4 border-t border-stone-100 pt-4">
          <ActionButton action={deleteDraft.bind(null, inv.id)} variant="danger" confirm="Delete this draft? Its visits go back to “To bill”.">Delete draft</ActionButton>
        </div>
      </Card>
    );
  }

  async function DraftDetails() {
    const { data: c } = inv.home_id
      ? await supabase.from('contacts').select('*').eq('home_id', inv.home_id).order('is_billing', { ascending: false })
      : { data: who.email ? [{ name: inv.venues?.contact_name ?? who.name, email: who.email }] : [] };
    const contact = ((c ?? []) as Pick<Contact, 'name' | 'email'>[]).find((x) => x.email);
    return (
      <Card title="Details">
        <DraftForm action={saveDraftDetails.bind(null, inv.id)} draftKey={`invoice:${inv.id}:details`} className="space-y-3">
          <Field label="Bill to" name="bill_to_name" hint={`Leave blank for “${who.name}”.`}><input id="bill_to_name" name="bill_to_name" defaultValue={inv.bill_to_name ?? ''} className="input" /></Field>
          <Field label="Email to" name="bill_to_email" hint={contact?.email ? `Leave blank for ${contact.email} (${contact.name}).` : `No contact email on file for this ${who.kind}.`}><input id="bill_to_email" name="bill_to_email" type="email" defaultValue={inv.bill_to_email ?? ''} className="input" /></Field>
          <Field label="Address" name="bill_to_address" hint={`Leave blank for the ${who.kind}’s address.`}><textarea id="bill_to_address" name="bill_to_address" rows={2} defaultValue={inv.bill_to_address ?? ''} placeholder={who.address} className="input" /></Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Period" name="period_label"><input id="period_label" name="period_label" defaultValue={inv.period_label ?? ''} placeholder="e.g. November 2026" className="input" /></Field>
            <Field label="Terms (days)" name="payment_terms_days"><input id="payment_terms_days" name="payment_terms_days" type="number" min={0} max={120} defaultValue={inv.payment_terms_days} className="input" /></Field>
          </div>
          <Field label="Note on the invoice" name="notes"><textarea id="notes" name="notes" rows={2} defaultValue={inv.notes ?? ''} className="input" /></Field>
        </DraftForm>
      </Card>
    );
  }

  function Details() {
    return (
      <Card title="Details">
        <Dl items={[
          ['Invoice date', fmtDate(inv.issue_date)],
          ['Due', <>{fmtDate(inv.due_date)}{view === 'overdue' && <span className="text-red-700"> ({daysOverdue} days overdue)</span>}</>],
          ['Bill to', <>{inv.bill_to_name}<br /><span className="text-stone-500">{inv.bill_to_address}</span></>],
          ['Email', inv.bill_to_email],
          ['Sent', inv.sent_at ? `${fmtDateTime(inv.sent_at)}${inv.sent_to ? ` to ${inv.sent_to}` : ''}` : null],
          ['Paid', inv.paid_on ? `${fmtDate(inv.paid_on)}${inv.paid_method ? ` · ${methodLabel(inv.paid_method)}` : ''}` : null],
          ['Note', inv.notes],
        ]} />
      </Card>
    );
  }

  async function Send() {
    if (inv.status === 'void') return null;
    const settings = await getSettings(supabase);
    const mail = invoiceEmail({
      businessName: settings.business_name, number: inv.number!, homeName: who.name, totalPence: inv.total_pence,
      dueDate: inv.due_date!, periodLabel: inv.period_label,
      bank: { name: settings.bank_name, accountName: settings.bank_account_name, sortCode: settings.bank_sort_code, accountNumber: settings.bank_account_number },
    });
    return (
      <Card title={inv.sent_at ? 'Sent' : 'Send'}>
        {inv.sent_at && <p className="mb-3 text-sm text-stone-600">Sent {fmtDateTime(inv.sent_at)}{inv.sent_to ? ` to ${inv.sent_to}` : ''}.</p>}
        {emailConfigured() ? (
          <details open={!inv.sent_at}>
            <summary className="cursor-pointer text-sm font-semibold text-brand-700">{inv.sent_at ? 'Send again' : 'Email the invoice'}</summary>
            <DraftForm action={emailInvoice.bind(null, inv.id)} submitLabel="Send email" className="mt-3 space-y-3" confirm="Send this invoice now?">
              <Field label="To" name="to"><input id="to" name="to" type="email" multiple defaultValue={inv.bill_to_email ?? ''} className="input" required /></Field>
              <Field label="Cc" name="cc"><input id="cc" name="cc" type="email" multiple className="input" /></Field>
              <Field label="Subject" name="subject"><input id="subject" name="subject" defaultValue={mail.subject} className="input" /></Field>
              <Field label="Message" name="body" hint="The PDF is attached. A copy goes to your own inbox."><textarea id="body" name="body" rows={9} defaultValue={mail.text} className="input" /></Field>
            </DraftForm>
          </details>
        ) : (
          <>
            <p className="mb-3 text-sm text-stone-600">Email isn’t connected yet, so download the PDF, email it from your Normal Shoes inbox, then mark it as sent.</p>
            <a href={`/invoices/${inv.id}/pdf`} target="_blank" rel="noopener" className="mb-3 inline-flex min-h-11 items-center rounded-lg border border-stone-300 px-4 text-sm font-semibold md:min-h-9">Download PDF</a>
            <DraftForm action={markSent.bind(null, inv.id)} submitLabel="Mark as sent" className="space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <Field label="Sent on" name="sent_on"><input id="sent_on" name="sent_on" type="date" defaultValue={today} max={today} className="input" /></Field>
                <Field label="Sent to" name="sent_to"><input id="sent_to" name="sent_to" defaultValue={inv.bill_to_email ?? ''} className="input" /></Field>
              </div>
            </DraftForm>
          </>
        )}
      </Card>
    );
  }

  function Payment() {
    if (inv.status === 'paid') {
      return (
        <Card title="Payment">
          <p className="mb-3 text-sm">Paid {fmtDate(inv.paid_on)}{inv.paid_method ? ` by ${methodLabel(inv.paid_method).toLowerCase()}` : ''}.</p>
          <ActionButton action={undoPayment.bind(null, inv.id)} confirm="Mark this invoice as unpaid again?">Undo payment</ActionButton>
        </Card>
      );
    }
    if (inv.status !== 'issued') return null;
    return (
      <Card title="Record payment">
        <DraftForm action={recordPayment.bind(null, inv.id)} submitLabel={`Paid ${fmtMoney(inv.total_pence)}`} className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <Field label="Date paid" name="paid_on"><input id="paid_on" name="paid_on" type="date" defaultValue={today} max={today} className="input" required /></Field>
            <Field label="How" name="paid_method">
              <select id="paid_method" name="paid_method" defaultValue="bank_transfer" className="input">
                {PAYMENT_METHODS.filter((m) => m.value !== 'personal').map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}
              </select>
            </Field>
          </div>
        </DraftForm>
      </Card>
    );
  }

  function Void() {
    if (inv.status === 'void') return null;
    return (
      <details className="card p-4">
        <summary className="cursor-pointer text-sm font-semibold text-red-700">Void this invoice</summary>
        <p className="mt-2 text-sm text-stone-600">The number stays used, so there are no gaps. Its visits and recharges can then go on a new invoice.</p>
        <DraftForm action={voidInvoice.bind(null, inv.id)} submitLabel="Void invoice" submitClassName="!bg-red-600 hover:!bg-red-700" className="mt-3" confirm="Void this invoice? This can’t be undone.">
          <Field label="Reason" name="void_reason"><input id="void_reason" name="void_reason" className="input" placeholder="e.g. Wrong price, re-issued as INV-0012" required /></Field>
        </DraftForm>
      </details>
    );
  }

  async function Log() {
    const { data: log } = await supabase.from('email_log').select('*').eq('invoice_id', inv.id).order('created_at', { ascending: false });
    const rows = (log ?? []) as { id: string; created_at: string; to_address: string; ok: boolean; error: string | null }[];
    if (!rows.length) return null;
    return (
      <Card title="Emails">
        <ul className="space-y-2 text-sm">
          {rows.map((r) => (
            <li key={r.id}>{fmtDateTime(r.created_at)} · {r.to_address} · {r.ok ? <span className="text-emerald-700">sent</span> : <span className="text-red-700">failed: {r.error}</span>}</li>
          ))}
        </ul>
      </Card>
    );
  }
}
