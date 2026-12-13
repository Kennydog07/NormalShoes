import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ActionButton, DraftForm } from '@/components/draft-form';
import { BookingBadge } from '@/components/status';
import { Alert, Card, Dl, PageHeader } from '@/components/ui';
import { blockersFor, complianceByHome } from '@/lib/compliance';
import { getSettings } from '@/lib/data';
import { fmtDateLong, fmtTime, todayLondon } from '@/lib/domain/dates';
import { HOME_REF_SELECT, toHomeRef } from '@/lib/homes';
import { unsafeForVisit } from '@/lib/domain/kit-compliance';
import { equipmentList } from '@/lib/kit';
import { requireUser } from '@/lib/supabase/server';
import { FILM_FORMATS, filmLabel, homeAddress, mapsUrl, type Booking, type Contact, type Film, type FilmFormat, type Home, type Kit, type Visit } from '@/lib/types';
import { cancelBooking, deleteVisit, saveBooking, setBookingStatus } from '../actions';
import { BookingForm } from '../booking-form';
import { bookingFormData } from '../shared';

export default async function BookingPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ edit?: string }> }) {
  const { id } = await params;
  const { edit } = await searchParams;
  const { supabase } = await requireUser();
  const { data: b } = await supabase.from('bookings').select(`*, homes(${HOME_REF_SELECT}), kits(name)`).eq('id', id)
    .maybeSingle<Booking & { homes: Home & Parameters<typeof toHomeRef>[0]; kits: Pick<Kit, 'name'> | null }>();
  if (!b) notFound();
  const home = b.homes;
  const ref = toHomeRef(home);
  const settings = await getSettings(supabase);
  const [compliance, { data: contacts }] = await Promise.all([
    complianceByHome(supabase, [b.home_id]),
    supabase.from('contacts').select('*').eq('home_id', home.id),
  ]);
  const blockers = blockersFor(compliance[b.home_id], b.booking_date, b.type, settings.taster_requires_contract);
  // Equipment in this booking's kit that shouldn't go out (failed, overdue or never PAT tested).
  const unsafeKit = b.kit_id && (b.status === 'provisional' || b.status === 'confirmed')
    ? (await equipmentList(supabase, todayLondon(), settings.pat_interval_months)).filter((e) => e.kit_id === b.kit_id && e.status !== 'retired' && unsafeForVisit(e.pat))
    : [];
  const { data: visit } = await supabase.from('visits').select('*, visit_films(position, format, films(id, title, year, studios(name, pvsl_participating)))')
    .eq('booking_id', id).maybeSingle<Visit & { visit_films: { position: number; format: FilmFormat; films: Pick<Film, 'id' | 'title' | 'year'> & { studios: { name: string; pvsl_participating: boolean } | null } }[] }>();
  const films = [...(visit?.visit_films ?? [])].sort((x, y) => x.position - y.position)
    .map((vf) => ({ ...vf.films, format: vf.format, studioName: vf.films.studios?.name ?? null, covered: vf.films.studios ? vf.films.studios.pvsl_participating : null }));
  const canLog = (b.status === 'confirmed' || b.status === 'completed') && b.booking_date <= todayLondon();
  const live = (b.status === 'provisional' || b.status === 'confirmed') && !visit;

  if (edit) {
    const { homes, kits } = await bookingFormData(supabase, b.home_id);
    return (
      <>
        <PageHeader title="Edit booking" back={{ href: `/bookings/${id}`, label: 'Booking' }} />
        <Card><BookingForm action={saveBooking.bind(null, id)} booking={b} homes={homes} kits={kits} tasterRequiresContract={settings.taster_requires_contract}
          defaults={{ date: b.booking_date, arrival: b.arrival_time.slice(0, 5), visitMinutes: settings.default_visit_minutes }} /></Card>
      </>
    );
  }

  const fixHref = ref.clientId
    ? `${ref.href}?tab=${blockers[0]?.code === 'no_signed_contract' ? 'contract' : 'licence'}`
    : blockers[0]?.code === 'no_signed_contract' ? ref.href : `/licences/new?home=${home.id}`;

  return (
    <>
      <PageHeader back={{ href: '/calendar', label: 'Calendar' }} title={home.name}
        subtitle={<span className="flex flex-wrap items-center gap-2"><BookingBadge status={b.status} /> {fmtDateLong(b.booking_date)} · {fmtTime(b.arrival_time)}–{fmtTime(b.end_time)}</span>}
        actions={<Link href={`/bookings/${id}?edit=1`} className="link text-sm">Edit</Link>} />

      {b.status === 'provisional' && blockers.length > 0 && (
        <div className="mb-4">
          <Alert tone="amber" title="Can’t be confirmed yet">
            <p>Confirming needs {b.type === 'taster' && !settings.taster_requires_contract ? 'a valid PVSL' : 'a signed contract and a valid PVSL'} on file covering {fmtDateLong(b.booking_date)}.</p>
            <ul className="mt-2 list-disc pl-5">{blockers.map((x) => <li key={x.code}><strong>{x.message}</strong> {x.fix}</li>)}</ul>
            {!ref.clientId && blockers.some((x) => x.code === 'no_signed_contract') && <p className="mt-2">This home is still a lead: convert it to a client to set up the contract.</p>}
            <Link href={fixHref} className="link mt-2 inline-block font-semibold">Fix it →</Link>
          </Alert>
        </div>
      )}
      {b.status === 'cancelled' && <div className="mb-4"><Alert tone="red" title="Cancelled">{b.cancelled_reason}</Alert></div>}

      <div className="mb-5 grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
        <a href={mapsUrl(home)} target="_blank" rel="noreferrer" className="inline-flex min-h-12 items-center justify-center rounded-lg border border-stone-300 bg-white px-4 text-sm font-semibold md:min-h-9">Open in Maps</a>
        {home.phone && <a href={`tel:${home.phone.replace(/\s/g, '')}`} className="inline-flex min-h-12 items-center justify-center rounded-lg border border-stone-300 bg-white px-4 text-sm font-semibold md:min-h-9">Call home</a>}
        {b.status === 'provisional' && blockers.length === 0 && <ActionButton action={setBookingStatus.bind(null, id, 'confirmed')} variant="primary" className="min-h-12 w-full">Confirm booking</ActionButton>}
        {canLog && !visit && <Link href={`/bookings/${id}/visit`} className="inline-flex min-h-12 w-full items-center justify-center rounded-lg bg-brand-600 px-4 text-sm font-semibold text-white md:min-h-9 md:w-auto">Log visit</Link>}
        {b.status === 'confirmed' && <ActionButton action={setBookingStatus.bind(null, id, 'provisional')} className="min-h-12 w-full">Back to provisional</ActionButton>}
      </div>

      {visit && (
        <Card className="mb-5" title="Visit log" actions={<span className="flex gap-3 text-sm"><Link href={`/bookings/${id}/visit`} className="link">Edit</Link><ActionButton action={deleteVisit.bind(null, id)} variant="danger" confirm="Delete this visit log? The booking goes back to confirmed and the films come off the Filmbank return.">Delete</ActionButton></span>}>
          <Dl items={[
            ['Safety check', visit.safety_check_ok ? 'All OK' : <span key="s" className="text-red-700">Problem: {visit.safety_notes}</span>],
            ['Films', <ul key="f" className="space-y-0.5">{films.map((f) => <li key={f.id}>{filmLabel(f)} <span className="text-stone-500">· {f.studioName ?? 'studio not set'} · {FILM_FORMATS.find((x) => x.value === f.format)?.label}</span>{f.covered === false && <span className="ml-1 text-red-700">(not on PVSL list)</span>}</li>)}</ul>],
            ['Audience', visit.audience],
            ['Film times', visit.started_at && `${fmtTime(visit.started_at)}–${fmtTime(visit.finished_at)}`],
            ['Miles (round trip)', visit.miles],
            ['Went well', visit.highlights && <span key="h" className="whitespace-pre-line">{visit.highlights}</span>],
            ['Issues', visit.issues && <span key="i" className="whitespace-pre-line">{visit.issues}</span>],
          ]} />
        </Card>
      )}
      {unsafeKit.length > 0 && (
        <div className="mb-4"><Alert tone="red" title={`${b.kits?.name ?? 'Kit'}: ${unsafeKit.length} item${unsafeKit.length === 1 ? '' : 's'} not safe to take`}>
          {unsafeKit.map((e, i) => <span key={e.id}>{i ? ', ' : ''}<Link className="link" href={`/equipment/${e.id}`}>{e.name}</Link> ({e.pat.state === 'failed' ? 'failed PAT' : e.pat.state === 'overdue' ? 'PAT overdue' : 'no PAT test'})</span>)}. Retest or swap it before the visit.
        </Alert></div>
      )}
      {b.status === 'completed' && !visit && (
        <div className="mb-4"><Alert tone="amber" title="No visit log yet">Log the films shown so they go on the Filmbank return. <Link href={`/bookings/${id}/visit`} className="link font-semibold">Log visit →</Link></Alert></div>
      )}

      <div className="grid gap-5 lg:grid-cols-2">
        <Card title="Details">
          <Dl items={[
            ['Type', b.type === 'taster' ? 'Free taster' : 'Paid visit'],
            ['Kit', b.kits?.name],
            ['Address', <a key="a" className="link" href={mapsUrl(home)} target="_blank" rel="noreferrer">{homeAddress(home) || 'Open in Maps'}</a>],
            [ref.clientId ? 'Client' : 'Lead', <Link key="c" className="link" href={ref.href}>{home.name}</Link>],
            ['Notes', b.notes && <span className="whitespace-pre-line">{b.notes}</span>],
          ]} />
        </Card>
        <Card title="Contacts at the home">
          <ul className="space-y-2 text-sm">
            {((contacts ?? []) as Contact[]).map((c) => (
              <li key={c.id}>{c.name} {c.phone && <a className="link ml-2" href={`tel:${c.phone.replace(/\s/g, '')}`}>{c.phone}</a>}</li>
            ))}
            {!contacts?.length && <li className="text-stone-500">No contacts recorded.</li>}
          </ul>
        </Card>
      </div>

      {live && (
        <details className="mt-5">
          <summary className="cursor-pointer text-sm font-semibold text-red-700">Cancel this booking</summary>
          <DraftForm action={cancelBooking.bind(null, id)} submitLabel="Cancel booking" submitClassName="bg-red-600 hover:bg-red-700" className="mt-3 max-w-md">
            <input name="reason" required placeholder="Reason" className="input" aria-label="Reason" />
          </DraftForm>
        </details>
      )}
    </>
  );
}
