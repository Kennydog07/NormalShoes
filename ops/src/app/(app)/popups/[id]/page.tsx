import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ActionButton, DraftForm } from '@/components/draft-form';
import { Alert, Card, Dl, Empty, Field, PageHeader } from '@/components/ui';
import { getSettings } from '@/lib/data';
import { fmtDate, fmtDateLong, fmtTime, todayLondon } from '@/lib/domain/dates';
import { unsafeForVisit } from '@/lib/domain/kit-compliance';
import { fmtMoney } from '@/lib/domain/money';
import { ageCheckNote, estimateEvent, eventBlockers, listingText, salesWarnings, tenTiming } from '@/lib/domain/popups';
import { categoryLabel } from '@/lib/domain/invoicing';
import { sourceLabel, TICKET_SOURCES } from '@/lib/domain/ticket-import';
import { eventMoneyDetail } from '@/lib/popup-money';
import { equipmentList } from '@/lib/kit';
import { eventFormData, eventTitle, publicLiabilityDates } from '@/lib/popups';
import { requireUser } from '@/lib/supabase/server';
import { mapsUrl, venueAddress, type Film, type Kit, type PopEvent, type Venue } from '@/lib/types';
import { cancelEvent, deleteEvent, removeEventFile, saveEvent, setEventStatus, uploadEventFile } from '../actions';
import { addSale, deleteSale, invoiceVenue, recordEventCost, setSaleRefunded } from '../money-actions';
import { EventBadge } from '../event-badge';
import { EventForm, TenTimingText } from '../event-form';

export const metadata = { title: 'Pop-up screening' };

type Row = PopEvent & { venues: Venue; films: Pick<Film, 'id' | 'title' | 'year' | 'certificate' | 'runtime_minutes'> | null; kits: Pick<Kit, 'name'> | null };

const fileLink = (path: string, label: string) => <a className="link" href={`/files?path=${encodeURIComponent(path)}`} target="_blank" rel="noreferrer">{label}</a>;

export default async function EventPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ edit?: string }> }) {
  const { id } = await params;
  const { edit } = await searchParams;
  const { supabase } = await requireUser();
  const { data: e } = await supabase.from('events').select('*, venues(*), films(id, title, year, certificate, runtime_minutes), kits(name)').eq('id', id).maybeSingle<Row>();
  if (!e) notFound();
  const today = todayLondon();
  const title = eventTitle(e);

  if (edit) {
    const data = await eventFormData(supabase);
    return (
      <>
        <PageHeader title={`Edit ${title}`} back={{ href: `/popups/${id}`, label: title }} />
        <Card><EventForm action={saveEvent.bind(null, id)} {...data} event={e} defaults={{ date: e.event_date }} /></Card>
      </>
    );
  }

  const settings = await getSettings(supabase);
  const [policies, equipment] = await Promise.all([
    publicLiabilityDates(supabase),
    e.kit_id && ['draft', 'confirmed', 'on_sale'].includes(e.status) ? equipmentList(supabase, today, settings.pat_interval_months) : Promise.resolve([]),
  ]);
  const v = e.venues;
  const blockers = eventBlockers(e, v, policies);
  const unsafeKit = equipment.filter((x) => x.kit_id === e.kit_id && x.status !== 'retired' && unsafeForVisit(x.pat));
  const ten = tenTiming(e, today);
  const est = estimateEvent(e, v);
  const live = e.status === 'confirmed' || e.status === 'on_sale';
  const past = e.event_date <= today;

  const checklist: [string, boolean, React.ReactNode][] = [
    ['Film chosen', Boolean(e.film_id), e.films ? `${e.films.title}${e.films.year ? ` (${e.films.year})` : ''}` : 'Not chosen'],
    ['Film licence confirmed', e.licence_status === 'confirmed' && Boolean(e.licence_reference?.trim()),
      e.licence_status === 'none' ? 'Not applied for' : <>{e.licence_status === 'applied' ? 'Applied for' : 'Confirmed'}{e.licence_provider ? ` with ${e.licence_provider}` : ''}{e.licence_reference ? `, ref ${e.licence_reference}` : ''}{e.licence_copy_path && <> · {fileLink(e.licence_copy_path, 'copy')}</>}</>],
    ['Venue agreement', Boolean(e.agreement_path || e.agreement_terms?.trim()), e.agreement_path ? fileLink(e.agreement_path, 'Signed agreement') : e.agreement_terms ? 'Terms written down' : 'None yet'],
    e.permission === 'ten'
      ? ['Temporary Event Notice', Boolean(e.ten_accepted_on) && (e.capacity ?? v.capacity ?? 0) <= 499,
        <TenTimingText key="t" t={ten} eventDate={e.event_date} />]
      : ['Venue licensed for films', v.premises_licence_films, v.premises_licence_films ? `Premises licence${v.premises_licence_number ? ` ${v.premises_licence_number}` : ''}` : 'Not recorded on the venue'],
    ['Age rating', Boolean(e.age_rating), e.age_rating ? `${e.age_rating}${ageCheckNote(e.age_rating) ? `: ${ageCheckNote(e.age_rating)}` : ''}` : 'Not set'],
    ['Tickets within capacity', !blockers.some((b) => b.code === 'over_capacity' || b.code === 'ten_over_499'), `${e.capacity ?? '?'} of ${v.capacity ?? '?'} seats`],
    ['Venue risk assessment', !blockers.some((b) => b.code === 'no_risk_assessment'), v.risk_assessed_on ? <>Done {fmtDate(v.risk_assessed_on)} · <Link className="link" href={`/popups/venues/${v.id}`}>venue</Link></> : <Link className="link" href={`/popups/venues/${v.id}`}>Do it on the venue page</Link>],
    ['Public liability insurance', !blockers.some((b) => b.code === 'no_insurance'), blockers.some((b) => b.code === 'no_insurance') ? <Link className="link" href="/compliance">Add or renew under Compliance</Link> : 'Covers this date'],
  ];

  const listing = e.film_id && (e.status === 'confirmed' || e.status === 'on_sale') && e.kind === 'ticketed' ? listingText({
    filmTitle: e.films!.title, year: e.films!.year, rating: e.age_rating, runtime: e.films!.runtime_minutes,
    venueName: v.name, venueAddress: [v.address_line1, v.town, v.postcode].filter(Boolean).join(', '), date: fmtDateLong(e.event_date),
    doors: null, start: e.start_time ? fmtTime(e.start_time) : null, price: e.ticket_price_pence != null ? fmtMoney(e.ticket_price_pence) : null,
    access: v.step_free ? 'Step-free access.' : null,
  }) : null;

  return (
    <>
      <PageHeader back={{ href: '/popups', label: 'Pop-up cinema' }} title={title}
        subtitle={<span className="flex flex-wrap items-center gap-2"><EventBadge status={e.status} /> {fmtDateLong(e.event_date)} · get-in {fmtTime(e.arrival_time)}{e.start_time ? `, film ${fmtTime(e.start_time)}` : ''}, out by {fmtTime(e.end_time)} · <Link className="link" href={`/popups/venues/${v.id}`}>{v.name}</Link></span>}
        actions={e.status !== 'cancelled' ? <Link href={`/popups/${id}?edit=1`} className="link text-sm">Edit</Link> : undefined} />

      {e.status === 'cancelled' && <div className="mb-4"><Alert tone="red" title="Cancelled">{e.cancelled_reason}</Alert></div>}
      {e.status === 'draft' && blockers.length > 0 && (
        <div className="mb-4"><Alert tone="amber" title="Can’t be confirmed yet">
          <ul className="list-disc pl-5">{blockers.map((b) => <li key={b.code}><strong>{b.message}</strong> {b.fix}</li>)}</ul>
        </Alert></div>
      )}
      {live && blockers.length > 0 && (
        <div className="mb-4"><Alert tone="red" title="Something on the checklist has lapsed">
          <ul className="list-disc pl-5">{blockers.map((b) => <li key={b.code}><strong>{b.message}</strong> {b.fix}</li>)}</ul>
        </Alert></div>
      )}
      {e.permission === 'ten' && !e.ten_accepted_on && e.status !== 'cancelled' && e.status !== 'done' && ['late_only', 'too_late', 'sent_late', 'sent_too_late'].includes(ten.state) && (
        <div className="mb-4"><Alert tone={ten.state === 'too_late' || ten.state === 'sent_too_late' ? 'red' : 'amber'} title="Temporary Event Notice timing"><TenTimingText t={ten} eventDate={e.event_date} /></Alert></div>
      )}
      {unsafeKit.length > 0 && (
        <div className="mb-4"><Alert tone="red" title={`${e.kits?.name ?? 'Kit'}: ${unsafeKit.length} item${unsafeKit.length === 1 ? '' : 's'} not safe to take`}>
          {unsafeKit.map((x, i) => <span key={x.id}>{i ? ', ' : ''}<Link className="link" href={`/equipment/${x.id}`}>{x.name}</Link> ({x.pat.state === 'failed' ? 'failed PAT' : x.pat.state === 'overdue' ? 'PAT overdue' : 'no PAT test'})</span>)}. Retest or swap it before the screening.
        </Alert></div>
      )}

      <div className="mb-5 grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
        <a href={mapsUrl(v)} target="_blank" rel="noreferrer" className="inline-flex min-h-12 items-center justify-center rounded-lg border border-stone-300 bg-white px-4 text-sm font-semibold md:min-h-9">Open in Maps</a>
        {v.phone && <a href={`tel:${v.phone.replace(/\s/g, '')}`} className="inline-flex min-h-12 items-center justify-center rounded-lg border border-stone-300 bg-white px-4 text-sm font-semibold md:min-h-9">Call venue</a>}
        {e.status === 'draft' && blockers.length === 0 && <ActionButton action={setEventStatus.bind(null, id, 'confirmed')} variant="primary" className="min-h-12 w-full">Confirm screening</ActionButton>}
        {e.status === 'confirmed' && e.kind === 'ticketed' && <ActionButton action={setEventStatus.bind(null, id, 'on_sale')} variant="primary" className="min-h-12 w-full">Mark on sale</ActionButton>}
        {live && past && <ActionButton action={setEventStatus.bind(null, id, 'done')} variant="primary" className="min-h-12 w-full">Mark done</ActionButton>}
        {e.status === 'on_sale' && <ActionButton action={setEventStatus.bind(null, id, 'confirmed')} className="min-h-12 w-full">Take off sale</ActionButton>}
        {live && <ActionButton action={setEventStatus.bind(null, id, 'draft')} className="min-h-12 w-full">Back to draft</ActionButton>}
      </div>

      <div className="grid gap-5 lg:grid-cols-2">
        <Card title="Checklist">
          <ul className="space-y-3 text-sm">
            {checklist.map(([label, done, detail]) => (
              <li key={label} className="flex gap-3">
                <span aria-hidden className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-xs font-bold text-white ${done ? 'bg-emerald-600' : 'bg-amber-500'}`}>{done ? '✓' : '!'}</span>
                <span><span className="font-medium">{label}</span><span className="sr-only">{done ? ': done' : ': to do'}</span><br /><span className="text-stone-600">{detail}</span></span>
              </li>
            ))}
          </ul>
        </Card>
        <Card title="Details">
          <Dl items={[
            ['Type', e.kind === 'ticketed' ? 'Ticketed' : 'Hired by the venue'],
            [e.kind === 'ticketed' ? 'Ticket price' : 'Fee from venue', e.kind === 'ticketed' ? (e.ticket_price_pence != null ? fmtMoney(e.ticket_price_pence) : null) : (e.hire_fee_pence != null ? fmtMoney(e.hire_fee_pence) : null)],
            [e.kind === 'ticketed' ? 'Tickets' : 'Expected audience', e.capacity],
            ['Kit', e.kits?.name],
            ['Venue', <span key="v">{v.name}<br /><span className="text-stone-500">{venueAddress(v)}</span></span>],
            [e.kind === 'ticketed' ? 'If it sells out' : 'Estimate', est.takings > 0 ? `${fmtMoney(est.takings)} in, ${fmtMoney(est.net)} after film fee${e.kind === 'ticketed' ? ' and hire' : ''}` : null],
            ['Agreed terms', e.agreement_terms && <span key="a" className="whitespace-pre-line">{e.agreement_terms}</span>],
            ['Notes', e.notes && <span key="n" className="whitespace-pre-line">{e.notes}</span>],
          ]} />
        </Card>
      </div>

      <Money />

      {e.status !== 'cancelled' && (
        <Card className="mt-5" title="Documents">
          <div className="grid gap-5 sm:grid-cols-2">
            {([['agreement', 'Venue agreement', e.agreement_path], ['licence', 'Film licence copy', e.licence_copy_path]] as const).map(([which, label, path]) => (
              <div key={which}>
                <p className="label">{label}</p>
                {path
                  ? <p className="mb-2 flex flex-wrap items-center gap-3 text-sm">{fileLink(path, 'View')}<ActionButton action={removeEventFile.bind(null, id, which)} variant="danger" confirm={`Remove the ${label.toLowerCase()}?`}>Remove</ActionButton></p>
                  : <p className="mb-2 text-sm text-stone-500">Not uploaded.</p>}
                <DraftForm action={uploadEventFile.bind(null, id, which)} submitLabel={path ? 'Replace' : 'Upload'} resetOnSuccess>
                  <input type="file" name="file" required accept="application/pdf,image/*" aria-label={`${label} file`} className="block w-full text-sm" />
                </DraftForm>
              </div>
            ))}
          </div>
        </Card>
      )}

      {listing && (
        <Card className="mt-5" title="Listing text">
          <p className="mb-2 text-sm text-stone-600">For posters and the ticketing site. Pop-ups only: care-home visits are never advertised.</p>
          <textarea readOnly rows={6} value={listing} className="input font-mono text-sm" aria-label="Listing text" />
        </Card>
      )}

      {(e.status === 'draft' || live) && (
        <details className="mt-5">
          <summary className="cursor-pointer text-sm font-semibold text-red-700">Cancel this screening</summary>
          <DraftForm action={cancelEvent.bind(null, id)} submitLabel="Cancel screening" submitClassName="bg-red-600 hover:bg-red-700" className="mt-3 max-w-md">
            <input name="reason" required placeholder="Reason" className="input" aria-label="Reason" />
            {e.status === 'on_sale' && <p className="hint mt-2">Tickets are on sale: refund buyers through the ticketing site.</p>}
          </DraftForm>
        </details>
      )}
      {(e.status === 'draft' || e.status === 'cancelled') && (
        <div className="mt-5"><ActionButton action={deleteEvent.bind(null, id)} variant="danger" confirm="Delete this screening for good?">Delete screening</ActionButton></div>
      )}
    </>
  );

  async function Money() {
    const m = await eventMoneyDetail(supabase, e!);
    if (e!.status === 'draft' && !m.sales.length && !m.costs.length) return null;
    const ticketed = e!.kind === 'ticketed';
    const canSell = ticketed && ['confirmed', 'on_sale', 'done'].includes(e!.status);
    const warnings = ticketed ? salesWarnings(m.money.ticketsSold, e!, v.capacity) : [];
    const hasCost = (c: string) => m.costs.some((x) => x.category === c);
    return (
      <Card className="mt-5" title={ticketed ? 'Tickets and money' : 'Money'}>
        {warnings.map((w) => <div key={w.code} className="mb-3"><Alert tone="red" title="Too many tickets">{w.message} Stop sales on the ticketing site.</Alert></div>)}
        <div className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
          {ticketed && <Stat label="Tickets sold" value={`${m.money.ticketsSold}${e!.capacity ? ` of ${e!.capacity}` : ''}`} />}
          <Stat label={ticketed ? 'Ticket income' : (m.money.invoiced ? 'Invoiced' : 'Fee agreed')} value={fmtMoney(m.money.income)} />
          <Stat label="Costs" value={fmtMoney(m.money.costs + m.money.ticketFees)} sub={m.money.ticketFees ? `incl. ${fmtMoney(m.money.ticketFees)} ticket fees` : undefined} />
          <Stat label="Profit" value={fmtMoney(m.money.profit)} tone={m.money.profit < 0 ? 'text-red-700' : 'text-emerald-700'} />
        </div>

        {ticketed && (
          <section className="mb-5">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-semibold">Sales</h3>
              {canSell && <Link href={`/popups/${id}/sales`} className="inline-flex min-h-11 items-center rounded-lg border border-stone-300 bg-white px-4 text-sm font-semibold md:min-h-9">Import from ticketing site</Link>}
            </div>
            {m.sales.length === 0 ? <Empty>No tickets recorded yet.</Empty> : (
              <div className="-mx-4 overflow-x-auto">
                <table className="table">
                  <thead><tr><th>Sold</th><th>Where</th><th className="text-right">Tickets</th><th className="text-right">Paid</th><th className="hidden text-right sm:table-cell">Fees</th><th><span className="sr-only">Actions</span></th></tr></thead>
                  <tbody>
                    {m.sales.map((x) => (
                      <tr key={x.id} className={x.refunded ? 'text-stone-400 line-through' : ''}>
                        <td>{fmtDate(x.sold_on)}</td>
                        <td>{sourceLabel(x.source)}{x.reference && <div className="text-xs text-stone-500">{x.reference}</div>}{x.refunded && <div className="text-xs font-semibold text-amber-700 no-underline">Refunded</div>}</td>
                        <td className="text-right tabular-nums">{x.quantity}</td>
                        <td className="text-right tabular-nums">{fmtMoney(x.gross_pence)}</td>
                        <td className="hidden text-right tabular-nums sm:table-cell">{fmtMoney(x.fees_pence)}</td>
                        <td className="whitespace-nowrap text-right">
                          <span className="inline-flex gap-2 no-underline">
                            <ActionButton action={setSaleRefunded.bind(null, x.id, !x.refunded)}>{x.refunded ? 'Not refunded' : 'Refunded'}</ActionButton>
                            {e!.status !== 'cancelled' && <ActionButton action={deleteSale.bind(null, x.id)} variant="danger" confirm="Delete this sale? Use “Refunded” if the buyer got their money back.">Delete</ActionButton>}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            {canSell && (
              <details className="mt-3">
                <summary className="cursor-pointer text-sm font-semibold text-brand-700">+ Record sales by hand (door, cash, card reader)</summary>
                <DraftForm action={addSale.bind(null, id)} draftKey={`sale:${id}`} resetOnSuccess submitLabel="Record sale" className="mt-3 space-y-3">
                  <div className="grid grid-cols-2 gap-3">
                    <Field label="Where" name="source"><select id="source" name="source" defaultValue="door" className="input">{TICKET_SOURCES.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}</select></Field>
                    <Field label="Date sold" name="sold_on"><input id="sold_on" name="sold_on" type="date" max={today} defaultValue={e!.event_date <= today ? e!.event_date : today} className="input" required /></Field>
                    <Field label="Tickets" name="quantity"><input id="quantity" name="quantity" inputMode="numeric" className="input" required /></Field>
                    <Field label="Paid in total (£)" name="gross" hint={e!.ticket_price_pence != null ? `${fmtMoney(e!.ticket_price_pence)} each` : undefined}><input id="gross" name="gross" inputMode="decimal" className="input" required /></Field>
                    <Field label="Fees (£)" name="fees" hint="Card reader or booking fees you paid."><input id="fees" name="fees" inputMode="decimal" className="input" /></Field>
                    <Field label="Order reference" name="reference" hint="Optional. No buyer names."><input id="reference" name="reference" className="input" /></Field>
                  </div>
                </DraftForm>
              </details>
            )}
          </section>
        )}

        <section className="mb-5">
          <h3 className="mb-2 font-semibold">Costs</h3>
          {m.costs.length === 0 ? <p className="text-sm text-stone-500">No costs linked yet. Link an expense to this screening when you add it under Expenses.</p> : (
            <ul className="divide-y divide-stone-100 text-sm">
              {m.costs.map((c) => (
                <li key={c.id} className="flex justify-between gap-2 py-2">
                  <span><Link href={`/expenses/${c.id}`} className="hover:underline">{c.description}</Link><span className="block text-xs text-stone-500">{categoryLabel(c.category)} · {fmtDate(c.spent_on)}</span></span>
                  <span className="tabular-nums">{fmtMoney(c.amount_pence)}</span>
                </li>
              ))}
            </ul>
          )}
          {(e!.status === 'confirmed' || e!.status === 'on_sale' || e!.status === 'done') && (
            <div className="mt-3 flex flex-wrap gap-2">
              {!hasCost('film_hire') && (e!.licence_min_fee_pence || e!.licence_share_pct) ? <ActionButton action={recordEventCost.bind(null, id, 'film')}>Record film fee</ActionButton> : null}
              {ticketed && !hasCost('venue_hire') && v.hire_basis !== 'free' ? <ActionButton action={recordEventCost.bind(null, id, 'hire')}>Record venue hire</ActionButton> : null}
              <Link href="/expenses" className="inline-flex min-h-11 items-center rounded-lg border border-stone-300 bg-white px-4 text-sm font-semibold md:min-h-9">Add another cost</Link>
            </div>
          )}
        </section>

        {!ticketed && (
          <section>
            <h3 className="mb-2 font-semibold">Invoice to the venue</h3>
            {m.invoices.length > 0 ? (
              <p className="text-sm">{m.invoices.map((i) => <Link key={i.id} href={`/invoices/${i.id}`} className="link mr-3">{i.number ?? 'Draft invoice'} ({i.status})</Link>)}</p>
            ) : e!.status === 'done' ? (
              <ActionButton action={invoiceVenue.bind(null, id)} variant="primary">Create invoice for {fmtMoney(e!.hire_fee_pence ?? 0)}</ActionButton>
            ) : <p className="text-sm text-stone-500">Mark the screening as done after the show, then invoice {v.name} here.</p>}
          </section>
        )}
      </Card>
    );
  }
}

function Stat({ label, value, sub, tone }: { label: string; value: string; sub?: string; tone?: string }) {
  return (
    <div className="rounded-lg bg-stone-50 p-3">
      <p className="text-xs uppercase tracking-wide text-stone-500">{label}</p>
      <p className={`text-lg font-bold tabular-nums ${tone ?? ''}`}>{value}</p>
      {sub && <p className="text-xs text-stone-500">{sub}</p>}
    </div>
  );
}
