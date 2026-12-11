import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ActivityCard } from '@/components/activity-card';
import { ContactsCard } from '@/components/contacts-card';
import { ActionButton, DraftForm } from '@/components/draft-form';
import { HomeFields } from '@/components/home-fields';
import { BookingBadge, ClientBadge, ContractBadge, LicenceBadge, ManagerBadge } from '@/components/status';
import { Alert, Badge, Card, Dl, Empty, LinkButton, PageHeader, Tabs } from '@/components/ui';
import { blockersFor } from '@/lib/compliance';
import { getSettings } from '@/lib/data';
import { rechargeTermsText } from '@/lib/domain/contract';
import { addDays, addMonths, fmtDate, fmtTime, todayLondon } from '@/lib/domain/dates';
import { countsAsPvsl, hasCopy, licenceStatus } from '@/lib/domain/licence';
import { fmtMoney, penceToInput } from '@/lib/domain/money';
import { requireUser } from '@/lib/supabase/server';
import { filmLabel, homeAddress, mapsUrl, type Activity, type Booking, type Client, type Contact, type Contract, type Home, type Licence } from '@/lib/types';
import { updateHome } from '../../homes/actions';
import { createContract, deleteContract, markContractSent, recordSigned, setContractStatus } from '../../contracts/actions';
import { updateClientTerms } from '../actions';

const TABS = ['overview', 'bookings', 'visits', 'contract', 'licence'] as const;
type Tab = (typeof TABS)[number];

export default async function ClientPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ tab?: string; edit?: string }> }) {
  const { id } = await params;
  const sp = await searchParams;
  const tab: Tab = (TABS as readonly string[]).includes(sp.tab ?? '') ? (sp.tab as Tab) : 'overview';
  const { supabase } = await requireUser();
  const { data: client } = await supabase.from('clients').select('*, homes(*)').eq('id', id).maybeSingle<Client & { homes: Home }>();
  if (!client) notFound();
  const home = client.homes;
  const today = todayLondon();
  const [{ data: contracts }, { data: licences }, { data: bookings }, settings] = await Promise.all([
    supabase.from('contracts').select('*').eq('client_id', id).order('term_start', { ascending: false }),
    supabase.from('licences').select('*').eq('home_id', client.home_id).order('expiry_date', { ascending: false }),
    supabase.from('bookings').select('*').eq('home_id', client.home_id).order('booking_date', { ascending: false }),
    getSettings(supabase),
  ]);
  const cs = (contracts ?? []) as Contract[];
  const ls = (licences ?? []) as Licence[];
  const bs = (bookings ?? []) as Booking[];
  const blockersToday = blockersFor({ contracts: cs, licences: ls }, today, 'paid', true);
  const currentLicence = ls.filter(countsAsPvsl).find((l) => l.start_date <= today && l.expiry_date >= today) ?? ls[0];

  const tabs = TABS.map((t) => ({ key: t, label: t[0].toUpperCase() + t.slice(1), href: `/clients/${id}?tab=${t}` }));

  return (
    <>
      <PageHeader back={{ href: '/clients', label: 'Clients' }} title={home.name}
        subtitle={<span className="flex flex-wrap items-center gap-2"><ClientBadge status={client.status} /> {fmtMoney(client.price_pence)} per visit · {home.town}</span>}
        actions={<><LinkButton href={`/compliance?tab=pack&home=${home.id}`} variant="secondary">Compliance pack</LinkButton><LinkButton href={`/bookings/new?home=${home.id}`}>+ Booking</LinkButton></>} />

      {blockersToday.length > 0 ? (
        <div className="mb-4">
          <Alert tone="amber" title="Bookings can’t be confirmed yet">
            <ul className="list-disc pl-5">{blockersToday.map((b) => <li key={b.code}>{b.message} {b.fix}</li>)}</ul>
          </Alert>
        </div>
      ) : (
        <div className="mb-4"><Alert tone="green">Signed contract and valid licence on file. Bookings for today can be confirmed.</Alert></div>
      )}

      <Tabs tabs={tabs} active={tab} />

      {tab === 'overview' && (
        <div className="grid gap-5 lg:grid-cols-2">
          <div className="space-y-5">
            <Card title="Terms">
              <DraftForm action={updateClientTerms.bind(null, id)} submitLabel="Save terms">
                <div className="grid grid-cols-2 gap-4">
                  <div><label className="label" htmlFor="price">Price per visit (£)</label><input id="price" name="price" inputMode="decimal" defaultValue={penceToInput(client.price_pence)} className="input" /></div>
                  <div><label className="label" htmlFor="payment_terms_days">Payment terms (days)</label><input id="payment_terms_days" name="payment_terms_days" type="number" defaultValue={client.payment_terms_days} className="input" /></div>
                  <div><label className="label" htmlFor="status">Status</label>
                    <select id="status" name="status" defaultValue={client.status} className="input"><option value="active">Active</option><option value="paused">Paused</option><option value="ended">Ended</option></select></div>
                  <div className="col-span-2"><label className="label" htmlFor="client_notes">Notes</label><textarea id="client_notes" name="client_notes" rows={2} defaultValue={client.notes ?? ''} className="input" /></div>
                </div>
              </DraftForm>
            </Card>
            <Card title="Home" actions={<Link href={sp.edit ? `/clients/${id}` : `/clients/${id}?edit=1`} className="link text-sm">{sp.edit ? 'Cancel' : 'Edit'}</Link>}>
              {sp.edit ? (
                <DraftForm action={updateHome.bind(null, home.id, `/clients/${id}`)} draftKey={`home:${home.id}`}><HomeFields home={home} /></DraftForm>
              ) : (
                <Dl items={[
                  ['Address', homeAddress(home) && <a className="link" href={mapsUrl(home)} target="_blank" rel="noreferrer">{homeAddress(home)}</a>],
                  ['Phone', home.phone && <a className="link" href={`tel:${home.phone.replace(/\s/g, '')}`}>{home.phone}</a>],
                  ['Email', home.email && <a className="link" href={`mailto:${home.email}`}>{home.email}</a>],
                  ['Group', home.group_name],
                  ['Beds / residents / staff', [home.beds, home.residents, home.staff_count].map((n) => n ?? '—').join(' / ')],
                  ['Client since', fmtDate(client.started_on)],
                ]} />
              )}
            </Card>
            <ContactsCard homeId={home.id} contacts={await contactsFor(supabase, home.id)} />
          </div>
          <ActivityCard homeId={home.id} activities={await activitiesFor(supabase, home.id)} />
        </div>
      )}

      {tab === 'bookings' && (
        <Card title="Bookings" actions={<LinkButton href={`/bookings/new?home=${home.id}`} variant="secondary">+ Booking</LinkButton>}>
          {bs.length === 0 ? <Empty>No bookings yet.</Empty> : (
            <ul className="divide-y divide-stone-100">
              {bs.map((b) => (
                <li key={b.id}>
                  <Link href={`/bookings/${b.id}`} className="flex flex-wrap items-center justify-between gap-2 py-3">
                    <span><span className="font-medium">{fmtDate(b.booking_date)}</span> <span className="text-sm text-stone-500">{fmtTime(b.arrival_time)}–{fmtTime(b.end_time)} · {b.type === 'taster' ? 'Free taster' : 'Paid visit'}</span></span>
                    <BookingBadge status={b.status} />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Card>
      )}

      {tab === 'visits' && <Visits homeId={home.id} />}

      {tab === 'contract' && (
        <div className="space-y-5">
          {cs.map((c) => (
            <Card key={c.id} title={<span className="flex items-center gap-2">Booking agreement <ContractBadge status={c.status} /></span>}
              actions={<a href={`/contracts/${c.id}/pdf`} target="_blank" rel="noreferrer" className="link text-sm">Download PDF</a>}>
              <Dl items={[
                ['Term', `${fmtDate(c.term_start)} – ${c.term_end ? fmtDate(c.term_end) : 'open-ended'}`],
                ['Price', `${fmtMoney(c.price_pence)} per visit, ${c.payment_terms_days} days`],
                ['Licence clause', c.licence_variant === 'normal_shoes' ? 'Normal Shoes arranges the PVSL' : 'Home holds its own PVSL'],
                ['Sent', fmtDate(c.sent_on)],
                ['Signed', c.signed_on && <>{fmtDate(c.signed_on)} {c.signed_file_path && <a className="link ml-2" href={`/files?path=${encodeURIComponent(c.signed_file_path)}`} target="_blank" rel="noreferrer">View signed copy</a>}</>],
              ]} />
              <div className="mt-4 flex flex-wrap items-start gap-3 border-t border-stone-100 pt-4">
                {c.status === 'draft' && (
                  <DraftForm action={markContractSent.bind(null, c.id)} submitLabel="Mark as sent" className="flex items-end gap-2">
                    <div><label className="label" htmlFor={`sent-${c.id}`}>Sent on</label><input id={`sent-${c.id}`} type="date" name="sent_on" defaultValue={today} className="input" /></div>
                  </DraftForm>
                )}
                {(c.status === 'draft' || c.status === 'sent' || (c.status === 'signed' && !c.signed_file_path)) && (
                  <details className="w-full">
                    <summary className="cursor-pointer text-sm font-semibold text-brand-700">Record signed copy</summary>
                    <DraftForm action={recordSigned.bind(null, c.id)} submitLabel="Save as signed" className="mt-3">
                      <div className="grid gap-3 sm:grid-cols-2">
                        <div><label className="label" htmlFor={`signed-${c.id}`}>Signed on</label><input id={`signed-${c.id}`} type="date" name="signed_on" defaultValue={today} required className="input" /></div>
                        <div><label className="label" htmlFor={`file-${c.id}`}>Signed copy (PDF or photo)</label><input id={`file-${c.id}`} type="file" name="file" accept="application/pdf,image/*" capture="environment" className="input" /></div>
                      </div>
                    </DraftForm>
                  </details>
                )}
                {c.status === 'signed' && <ActionButton action={setContractStatus.bind(null, c.id, 'expired')} confirm="Mark this contract as expired? Bookings will no longer be confirmable under it.">Mark expired</ActionButton>}
                {c.status === 'draft' && <ActionButton action={deleteContract.bind(null, c.id)} variant="danger" confirm="Delete this draft?">Delete draft</ActionButton>}
              </div>
            </Card>
          ))}
          <Card title={cs.length ? 'New agreement (renewal)' : 'Create booking agreement'}>
            <DraftForm action={createContract.bind(null, id)} draftKey={`contract:${id}`} submitLabel="Create draft">
              <div className="grid gap-4 sm:grid-cols-2">
                <div><label className="label" htmlFor="term_start">Start</label><input id="term_start" name="term_start" type="date" defaultValue={today} required className="input" /></div>
                <div><label className="label" htmlFor="term_end">End (blank = open-ended)</label><input id="term_end" name="term_end" type="date" defaultValue={addDays(addMonths(today, settings.contract_term_months), -1)} className="input" /></div>
                <div><label className="label" htmlFor="c_price">Price per visit (£)</label><input id="c_price" name="price" inputMode="decimal" defaultValue={penceToInput(client.price_pence)} className="input" /></div>
                <div><label className="label" htmlFor="c_terms">Payment terms (days)</label><input id="c_terms" name="payment_terms_days" type="number" defaultValue={client.payment_terms_days} className="input" /></div>
                <div className="sm:col-span-2"><label className="label" htmlFor="cancellation_terms">Cancellation terms</label><textarea id="cancellation_terms" name="cancellation_terms" rows={3} defaultValue={settings.contract_cancellation_terms} className="input" /></div>
                <fieldset className="sm:col-span-2">
                  <legend className="label">Who manages the PVSL?</legend>
                  <div className="flex flex-wrap gap-4 text-sm">
                    <label className="flex min-h-11 items-center gap-2"><input type="radio" name="licence_variant" value="home" defaultChecked={currentLicence?.managed_by !== 'normal_shoes'} className="h-5 w-5" /> The home (standard clause)</label>
                    <label className="flex min-h-11 items-center gap-2"><input type="radio" name="licence_variant" value="normal_shoes" defaultChecked={currentLicence?.managed_by === 'normal_shoes'} className="h-5 w-5" /> Normal Shoes arranges it</label>
                  </div>
                </fieldset>
                <div className="sm:col-span-2"><label className="label" htmlFor="recharge_terms">Recharge terms (Normal Shoes clause only)</label>
                  <textarea id="recharge_terms" name="recharge_terms" rows={2} defaultValue={rechargeTermsText(settings.ns_recharge_mode, settings.ns_recharge_fee_pence)} className="input" /></div>
              </div>
            </DraftForm>
          </Card>
        </div>
      )}

      {tab === 'licence' && (
        <Card title="Licences" actions={<LinkButton href={`/licences/new?home=${home.id}`} variant="secondary">+ Licence</LinkButton>}>
          {ls.length === 0 ? <Empty>No licence on file. Bookings cannot be confirmed until a PVSL covering the visit date is recorded.</Empty> : (
            <ul className="divide-y divide-stone-100">
              {ls.map((l) => (
                <li key={l.id}>
                  <Link href={`/licences/${l.id}`} className="flex flex-wrap items-center justify-between gap-2 py-3">
                    <span>
                      <span className="font-medium">{l.type}</span> {l.licence_number && <span className="text-sm text-stone-500">#{l.licence_number}</span>}
                      <span className="block text-sm text-stone-500">{fmtDate(l.start_date)} – {fmtDate(l.expiry_date)}{l.band_label && ` · band ${l.band_label}`}</span>
                    </span>
                    <span className="flex flex-wrap gap-1">
                      <LicenceBadge status={licenceStatus(l, today, Math.max(...settings.alert_days))} />
                      <ManagerBadge by={l.managed_by} />
                      {!hasCopy(l) && <Badge tone="red">No copy</Badge>}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Card>
      )}
    </>
  );
}

async function Visits({ homeId }: { homeId: string }) {
  const supabase = (await requireUser()).supabase;
  const { data } = await supabase.from('visits')
    .select('id, booking_id, audience, safety_check_ok, highlights, issues, bookings!inner(home_id, booking_date, type), visit_films(position, format, films(id, title, year))')
    .eq('bookings.home_id', homeId);
  type Row = { id: string; booking_id: string; audience: number | null; safety_check_ok: boolean; highlights: string | null; issues: string | null;
    bookings: { booking_date: string; type: string }; visit_films: { position: number; format: string; films: { id: string; title: string; year: number | null } }[] };
  const visits = ((data ?? []) as unknown as Row[]).sort((a, b) => b.bookings.booking_date.localeCompare(a.bookings.booking_date));
  const films = new Map<string, { title: string; year: number | null; n: number; last: string }>();
  for (const v of visits) for (const vf of v.visit_films) {
    const f = films.get(vf.films.id) ?? { title: vf.films.title, year: vf.films.year, n: 0, last: '' };
    films.set(vf.films.id, { ...f, n: f.n + 1, last: v.bookings.booking_date > f.last ? v.bookings.booking_date : f.last });
  }
  return (
    <div className="grid gap-5 lg:grid-cols-[1.4fr_1fr]">
      <Card title={`Visits logged (${visits.length})`}>
        {visits.length === 0 ? <Empty>No visits logged yet.</Empty> : (
          <ul className="divide-y divide-stone-100">
            {visits.map((v) => (
              <li key={v.id} className="py-3 text-sm">
                <Link href={`/bookings/${v.booking_id}`} className="font-medium hover:underline">{fmtDate(v.bookings.booking_date)}</Link>
                <span className="text-stone-500"> · {v.bookings.type === 'taster' ? 'Free taster' : 'Paid visit'}{v.audience != null && ` · ${v.audience} watching`}</span>
                {!v.safety_check_ok && <Badge tone="red">Safety issue</Badge>}
                <p>{[...v.visit_films].sort((a, b) => a.position - b.position).map((vf) => filmLabel(vf.films)).join(', ') || <span className="text-stone-500">No films recorded</span>}</p>
                {v.highlights && <p className="text-stone-600">{v.highlights}</p>}
                {v.issues && <p className="text-amber-800">{v.issues}</p>}
              </li>
            ))}
          </ul>
        )}
      </Card>
      <Card title="Films shown here">
        {films.size === 0 ? <Empty>None yet.</Empty> : (
          <ul className="divide-y divide-stone-100 text-sm">
            {[...films.entries()].sort((a, b) => b[1].last.localeCompare(a[1].last)).map(([id, f]) => (
              <li key={id} className="flex justify-between gap-2 py-2"><Link href={`/films/${id}`} className="link">{filmLabel(f)}</Link><span className="text-stone-500">{f.n > 1 ? `${f.n}× · ` : ''}last {fmtDate(f.last)}</span></li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}

async function contactsFor(supabase: Awaited<ReturnType<typeof requireUser>>['supabase'], homeId: string) {
  const { data } = await supabase.from('contacts').select('*').eq('home_id', homeId).order('created_at');
  return (data ?? []) as Contact[];
}
async function activitiesFor(supabase: Awaited<ReturnType<typeof requireUser>>['supabase'], homeId: string) {
  const { data } = await supabase.from('activities').select('*').eq('home_id', homeId).order('occurred_at', { ascending: false });
  return (data ?? []) as Activity[];
}
