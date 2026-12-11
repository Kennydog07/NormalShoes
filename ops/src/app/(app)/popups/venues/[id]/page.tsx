import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ActionButton, DraftForm } from '@/components/draft-form';
import { Alert, Badge, Card, Dl, Empty, LinkButton, PageHeader } from '@/components/ui';
import { addDays, fmtDate, todayLondon } from '@/lib/domain/dates';
import { fmtMoney } from '@/lib/domain/money';
import { HIRE_BASES, RISK_CHECKS, riskAssessmentCovers, VENUE_STAGES } from '@/lib/domain/popups';
import { eventTitle } from '@/lib/popups';
import { requireUser } from '@/lib/supabase/server';
import { mapsUrl, venueAddress, type Film, type PopEvent, type Venue } from '@/lib/types';
import { deleteVenue, saveRiskAssessment, saveVenue } from '../../actions';
import { EventBadge } from '../../event-badge';
import { VenueForm } from '../venue-form';

export const metadata = { title: 'Venue' };

const yn = (b: boolean | null) => (b === true ? 'Yes' : b === false ? 'No' : null);

export default async function VenuePage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ edit?: string }> }) {
  const { id } = await params;
  const { edit } = await searchParams;
  const { supabase, user } = await requireUser();
  const [{ data: v }, { data: ev }] = await Promise.all([
    supabase.from('venues').select('*').eq('id', id).maybeSingle<Venue>(),
    supabase.from('events').select('id, title, event_date, status, films(title)').eq('venue_id', id).order('event_date', { ascending: false }),
  ]);
  if (!v) notFound();
  const events = (ev ?? []) as unknown as (Pick<PopEvent, 'id' | 'title' | 'event_date' | 'status'> & { films: Pick<Film, 'title'> | null })[];
  const today = todayLondon();
  const riskOk = riskAssessmentCovers(v.risk_assessed_on, today);

  if (edit) {
    return (
      <>
        <PageHeader title={`Edit ${v.name}`} back={{ href: `/popups/venues/${id}`, label: v.name }} />
        <Card><VenueForm action={saveVenue.bind(null, id)} venue={v} /></Card>
      </>
    );
  }

  const hire = v.hire_basis === 'fixed' ? (v.hire_fee_pence != null ? `${fmtMoney(v.hire_fee_pence)} fixed fee` : 'Fixed fee (not set)')
    : v.hire_basis === 'share' ? `${v.hire_share_pct ?? '?'}% of ticket sales` : 'Free';

  return (
    <>
      <PageHeader back={{ href: '/popups/venues', label: 'Venues' }} title={v.name}
        subtitle={<span className="flex flex-wrap items-center gap-2"><Badge>{VENUE_STAGES.find((s) => s.value === v.stage)?.label}</Badge>{venueAddress(v)}</span>}
        actions={<>
          <Link href={`/popups/venues/${id}?edit=1`} className="link text-sm">Edit</Link>
        </>} />

      {!v.premises_licence_films && (
        <div className="mb-4"><Alert tone="amber" title="Screenings here need a Temporary Event Notice">The venue’s premises licence isn’t recorded as covering films. Ask to see it; if it doesn’t include “exhibition of films”, give the council a TEN for each screening (at most 499 people). If unsure, check with the council.</Alert></div>
      )}

      <div className="mb-5 grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
        <a href={mapsUrl(v)} target="_blank" rel="noreferrer" className="inline-flex min-h-12 items-center justify-center rounded-lg border border-stone-300 bg-white px-4 text-sm font-semibold md:min-h-9">Open in Maps</a>
        {v.phone && <a href={`tel:${v.phone.replace(/\s/g, '')}`} className="inline-flex min-h-12 items-center justify-center rounded-lg border border-stone-300 bg-white px-4 text-sm font-semibold md:min-h-9">Call venue</a>}
        <LinkButton href={`/popups/new?venue=${id}`} className="min-h-12">+ Screening here</LinkButton>
      </div>

      <div className="grid gap-5 lg:grid-cols-2">
        <Card title="Details">
          <Dl items={[
            ['Contact', v.contact_name],
            ['Phone', v.phone && <a key="p" className="link" href={`tel:${v.phone.replace(/\s/g, '')}`}>{v.phone}</a>],
            ['Email', v.email && <a key="e" className="link" href={`mailto:${v.email}`}>{v.email}</a>],
            ['Website', v.website && <a key="w" className="link break-all" href={v.website} target="_blank" rel="noreferrer">{v.website.replace(/^https?:\/\//, '')}</a>],
            ['Capacity', v.capacity && `${v.capacity} seated`],
            ['Hire', `${hire} (${HIRE_BASES.find((b) => b.value === v.hire_basis)?.label})`],
            ['Licensed for films', v.premises_licence_films ? `Yes${v.premises_licence_number ? `, licence ${v.premises_licence_number}` : ''}` : 'No: needs a TEN'],
            ['Step-free', yn(v.step_free)],
            ['Power near screen', yn(v.has_power)],
            ['Blackout', yn(v.blackout)],
            ['Notes', v.notes && <span key="n" className="whitespace-pre-line">{v.notes}</span>],
          ]} />
        </Card>

        <Card title="Screenings here">
          {events.length === 0 ? <Empty>None yet.</Empty> : (
            <ul className="divide-y divide-stone-100 text-sm">
              {events.map((e) => (
                <li key={e.id}><Link href={`/popups/${e.id}`} className="flex items-center justify-between gap-2 py-2 hover:bg-stone-50">
                  <span>{fmtDate(e.event_date)} · {eventTitle(e)}</span><EventBadge status={e.status} />
                </Link></li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      <Card className="mt-5" title="Risk assessment"
        actions={v.risk_assessed_on ? <a href={`/popups/venues/${id}/risk`} className="link text-sm">Download PDF</a> : undefined}>
        {v.risk_assessed_on
          ? <p className={`mb-4 text-sm ${riskOk ? 'text-emerald-800' : 'text-amber-900'}`}>
              Last assessed {fmtDate(v.risk_assessed_on)} by {v.risk_assessed_by}. {riskOk ? `Covers screenings up to ${fmtDate(addDays(v.risk_assessed_on, 365))}.` : 'More than a year old: walk round the venue again and update it.'}
            </p>
          : <p className="mb-4 text-sm text-amber-900">Not done yet. Walk round the venue (ideally with the venue contact), tick what’s in place and note anything to sort out. A screening can’t be confirmed without it.</p>}
        <DraftForm action={saveRiskAssessment.bind(null, id)} draftKey={`risk-${id}`} submitLabel="Save risk assessment">
          <div className="grid gap-4 sm:grid-cols-2">
            <div><label className="label" htmlFor="risk_assessed_on">Date assessed</label><input id="risk_assessed_on" name="risk_assessed_on" type="date" required max={today} defaultValue={v.risk_assessed_on ?? today} className="input" /></div>
            <div><label className="label" htmlFor="risk_assessed_by">Assessed by</label><input id="risk_assessed_by" name="risk_assessed_by" required defaultValue={v.risk_assessed_by ?? (user.user_metadata?.full_name as string | undefined) ?? ''} className="input" /></div>
            <fieldset className="sm:col-span-2">
              <legend className="label">In place (tick each one checked)</legend>
              <ul className="space-y-2">
                {RISK_CHECKS.map((c) => (
                  <li key={c.value}><label className="flex items-start gap-3 text-sm">
                    <input type="checkbox" name="risk_checks" value={c.value} defaultChecked={v.risk_checks.includes(c.value)} className="mt-0.5 h-5 w-5 shrink-0" />{c.label}
                  </label></li>
                ))}
              </ul>
            </fieldset>
            <div className="sm:col-span-2"><label className="label" htmlFor="risk_notes">Hazards and actions</label><textarea id="risk_notes" name="risk_notes" rows={4} defaultValue={v.risk_notes ?? ''} className="input" placeholder="Anything not ticked, what could go wrong, and what you’ll do about it." /></div>
          </div>
        </DraftForm>
      </Card>

      {events.length === 0 && (
        <div className="mt-5"><ActionButton action={deleteVenue.bind(null, id)} variant="danger" confirm={`Delete ${v.name}?`}>Delete venue</ActionButton></div>
      )}
    </>
  );
}
