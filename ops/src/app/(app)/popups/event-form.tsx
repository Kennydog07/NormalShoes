'use client';

import { useState } from 'react';
import { DraftForm } from '@/components/draft-form';
import { fmtDate, isISODate, todayLondon } from '@/lib/domain/dates';
import { fmtMoney, parsePounds, penceToInput } from '@/lib/domain/money';
import {
  AGE_RATINGS, ageCheckNote, estimateEvent, eventBlockers, holidaysUnknown, tenTiming, type EventKind, type EventPermission, type FilmLicenceStatus, type PolicyDates,
} from '@/lib/domain/popups';
import type { ActionResult } from '@/lib/actions';
import type { Film, Kit, PopEvent } from '@/lib/types';
import type { FormVenue } from '@/lib/popups';

type FormFilm = Pick<Film, 'id' | 'title' | 'year' | 'certificate' | 'runtime_minutes'>;

function Radio<T extends string>({ name, value, current, set, children }: { name: string; value: T; current: T; set: (v: T) => void; children: React.ReactNode }) {
  return (
    <label className="cursor-pointer">
      <input type="radio" name={name} value={value} checked={current === value} onChange={() => set(value)} className="peer sr-only" />
      <span className="flex min-h-12 items-center justify-center rounded-lg border border-stone-300 px-2 text-center text-sm peer-checked:border-brand-600 peer-checked:bg-brand-50 peer-checked:font-semibold peer-checked:text-brand-700 peer-focus-visible:ring-2 md:min-h-10">{children}</span>
    </label>
  );
}

export function EventForm({
  action, venues, films, kits, policies, event, defaults,
}: {
  action: (fd: FormData) => Promise<ActionResult>;
  venues: FormVenue[];
  films: FormFilm[];
  kits: Pick<Kit, 'id' | 'name'>[];
  policies: PolicyDates[];
  event?: PopEvent;
  defaults: { venueId?: string; date: string };
}) {
  const [venueId, setVenueId] = useState(event?.venue_id ?? defaults.venueId ?? '');
  const [filmId, setFilmId] = useState(event?.film_id ?? '');
  const [date, setDate] = useState(event?.event_date ?? defaults.date);
  const [kind, setKind] = useState<EventKind>(event?.kind ?? 'ticketed');
  const [rating, setRating] = useState(event?.age_rating ?? '');
  const [capacity, setCapacity] = useState(event?.capacity != null ? String(event.capacity) : '');
  const [price, setPrice] = useState(penceToInput(event?.ticket_price_pence));
  const [hireFee, setHireFee] = useState(penceToInput(event?.hire_fee_pence));
  const [licStatus, setLicStatus] = useState<FilmLicenceStatus>(event?.licence_status ?? 'none');
  const [licRef, setLicRef] = useState(event?.licence_reference ?? '');
  const [minFee, setMinFee] = useState(penceToInput(event?.licence_min_fee_pence));
  const [share, setShare] = useState(event?.licence_share_pct != null ? String(event.licence_share_pct) : '');
  const [terms, setTerms] = useState(event?.agreement_terms ?? '');
  const [permission, setPermission] = useState<EventPermission>(event?.permission ?? 'venue_licence');
  const [tenSent, setTenSent] = useState(event?.ten_sent_on ?? '');
  const [tenAccepted, setTenAccepted] = useState(event?.ten_accepted_on ?? '');

  const venue = venues.find((v) => v.id === venueId);
  const film = films.find((f) => f.id === filmId);
  const cap = capacity.trim() ? Number(capacity) : null;
  const pricePence = parsePounds(price);
  const draft = {
    event_date: date, film_id: filmId || null, capacity: Number.isFinite(cap) ? cap : null, age_rating: rating || null,
    licence_status: licStatus, licence_reference: licRef || null, agreement_path: event?.agreement_path ?? null, agreement_terms: terms || null,
    permission, ten_sent_on: tenSent || null, ten_accepted_on: tenAccepted || null,
  };
  const blockers = venue && isISODate(date) ? eventBlockers(draft, venue, policies) : [];
  const ten = isISODate(date) ? tenTiming(draft, todayLondon()) : null;
  const estimate = venue ? estimateEvent({
    kind, ticket_price_pence: pricePence, capacity: draft.capacity, hire_fee_pence: parsePounds(hireFee),
    licence_min_fee_pence: parsePounds(minFee), licence_share_pct: share ? Number(share) : null,
  }, venue) : null;
  const live = event && (event.status === 'confirmed' || event.status === 'on_sale');

  return (
    <DraftForm action={action} submitLabel={event ? 'Save screening' : 'Save as draft'}>
      <div className="space-y-6">
        <section className="grid gap-4 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <label className="label" htmlFor="venue_id">Venue</label>
            <select id="venue_id" name="venue_id" required value={venueId} onChange={(e) => setVenueId(e.target.value)} className="input">
              <option value="">Choose…</option>
              {venues.filter((v) => v.stage !== 'dropped' || v.id === venueId).map((v) => <option key={v.id} value={v.id}>{v.name}{v.town ? `, ${v.town}` : ''}</option>)}
            </select>
            {venues.length === 0 && <p className="hint">Add a venue first, under Venues.</p>}
          </div>
          <div className="sm:col-span-2">
            <label className="label" htmlFor="film_id">Film</label>
            <select id="film_id" name="film_id" value={filmId} className="input"
              onChange={(e) => { setFilmId(e.target.value); const f = films.find((x) => x.id === e.target.value); if (f?.certificate) setRating(f.certificate); }}>
              <option value="">Not chosen yet</option>
              {films.map((f) => <option key={f.id} value={f.id}>{f.title}{f.year ? ` (${f.year})` : ''}{f.certificate ? ` [${f.certificate}]` : ''}</option>)}
            </select>
            <p className="hint">From the film library. New title? Add it under Films first.</p>
          </div>
          <div className="sm:col-span-2"><label className="label" htmlFor="title">Event name (optional)</label><input id="title" name="title" defaultValue={event?.title ?? ''} className="input" placeholder={film ? `Defaults to “${film.title}”` : 'e.g. Summer Garden Cinema'} /></div>
          <div><label className="label" htmlFor="event_date">Date</label><input id="event_date" name="event_date" type="date" required value={date} onChange={(e) => setDate(e.target.value)} className="input" /></div>
          <div className="grid grid-cols-3 gap-2">
            <div><label className="label" htmlFor="arrival_time">Get-in</label><input id="arrival_time" name="arrival_time" type="time" required step={300} defaultValue={event?.arrival_time?.slice(0, 5) ?? '17:30'} className="input" /></div>
            <div><label className="label" htmlFor="start_time">Film</label><input id="start_time" name="start_time" type="time" step={300} defaultValue={event?.start_time?.slice(0, 5) ?? '19:30'} className="input" /></div>
            <div><label className="label" htmlFor="end_time">Clear-out</label><input id="end_time" name="end_time" type="time" required step={300} defaultValue={event?.end_time?.slice(0, 5) ?? '22:30'} className="input" /></div>
          </div>
          <p className="hint -mt-2 sm:col-span-2">Get-in to clear-out is the time blocked in the calendar, so it can’t overlap a care-home visit.</p>
          <fieldset className="sm:col-span-2">
            <legend className="label">Type</legend>
            <div className="grid grid-cols-2 gap-2">
              <Radio name="kind" value="ticketed" current={kind} set={setKind}>Ticketed (I sell tickets)</Radio>
              <Radio name="kind" value="hired" current={kind} set={setKind}>Hired (venue pays a fee)</Radio>
            </div>
          </fieldset>
          {kind === 'ticketed'
            ? <div><label className="label" htmlFor="ticket_price">Ticket price (£)</label><input id="ticket_price" name="ticket_price" inputMode="decimal" value={price} onChange={(e) => setPrice(e.target.value)} className="input" /></div>
            : <div><label className="label" htmlFor="hire_fee">Fee from the venue (£)</label><input id="hire_fee" name="hire_fee" inputMode="decimal" value={hireFee} onChange={(e) => setHireFee(e.target.value)} className="input" /><p className="hint">Invoice the venue for this from Invoices.</p></div>}
          <div><label className="label" htmlFor="capacity">{kind === 'ticketed' ? 'Tickets on offer' : 'Expected audience'}</label><input id="capacity" name="capacity" inputMode="numeric" value={capacity} onChange={(e) => setCapacity(e.target.value)} className="input" placeholder={venue?.capacity ? `Venue holds ${venue.capacity}` : ''} /></div>
          <div>
            <label className="label" htmlFor="age_rating">Age rating</label>
            <select id="age_rating" name="age_rating" value={rating} onChange={(e) => setRating(e.target.value)} className="input">
              <option value="">Not set</option>
              {AGE_RATINGS.map((r) => <option key={r} value={r}>{r}</option>)}
            </select>
            {ageCheckNote(rating) && <p className="hint">{ageCheckNote(rating)}</p>}
          </div>
          <div>
            <label className="label" htmlFor="kit_id">Kit</label>
            <select id="kit_id" name="kit_id" defaultValue={event?.kit_id ?? kits[0]?.id ?? ''} className="input">
              <option value="">None assigned</option>
              {kits.map((k) => <option key={k.id} value={k.id}>{k.name}</option>)}
            </select>
          </div>
        </section>

        <section className="rounded-lg border border-stone-200 p-4">
          <h3 className="font-semibold">Film licence</h3>
          <p className="mb-3 text-sm text-stone-600">A public screening needs a single-title licence for this film and date, from Filmbank or the distributor. Don’t advertise the title until it’s confirmed.</p>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="label" htmlFor="licence_status">Status</label>
              <select id="licence_status" name="licence_status" value={licStatus} onChange={(e) => setLicStatus(e.target.value as FilmLicenceStatus)} className="input">
                <option value="none">Not applied for</option><option value="applied">Applied for</option><option value="confirmed">Confirmed</option>
              </select>
            </div>
            <div><label className="label" htmlFor="licence_provider">From</label><input id="licence_provider" name="licence_provider" defaultValue={event?.licence_provider ?? 'Filmbank'} className="input" /></div>
            <div><label className="label" htmlFor="licence_reference">Reference</label><input id="licence_reference" name="licence_reference" value={licRef} onChange={(e) => setLicRef(e.target.value)} className="input" /></div>
            <div className="grid grid-cols-2 gap-3">
              <div><label className="label" htmlFor="licence_min_fee">Minimum fee (£)</label><input id="licence_min_fee" name="licence_min_fee" inputMode="decimal" value={minFee} onChange={(e) => setMinFee(e.target.value)} className="input" /></div>
              <div><label className="label" htmlFor="licence_share_pct">Or share of takings %</label><input id="licence_share_pct" name="licence_share_pct" inputMode="decimal" value={share} onChange={(e) => setShare(e.target.value)} className="input" /></div>
            </div>
          </div>
        </section>

        <section className="rounded-lg border border-stone-200 p-4">
          <h3 className="font-semibold">Permission to show films there</h3>
          <div className="mt-3 grid grid-cols-2 gap-2">
            <Radio name="permission" value="venue_licence" current={permission} set={setPermission}>Venue’s premises licence</Radio>
            <Radio name="permission" value="ten" current={permission} set={setPermission}>Temporary Event Notice</Radio>
          </div>
          {permission === 'venue_licence' && venue && !venue.premises_licence_films && (
            <p className="mt-3 text-sm text-amber-900">{venue.name} isn’t recorded as licensed for films. Check its licence and tick it on the venue, or give a TEN.</p>
          )}
          {permission === 'ten' && (
            <div className="mt-4 grid gap-4 sm:grid-cols-2">
              <div><label className="label" htmlFor="ten_council">Council</label><input id="ten_council" name="ten_council" defaultValue={event?.ten_council ?? ''} className="input" /></div>
              <div><label className="label" htmlFor="ten_reference">Reference</label><input id="ten_reference" name="ten_reference" defaultValue={event?.ten_reference ?? ''} className="input" /></div>
              <div><label className="label" htmlFor="ten_sent_on">Given to the council on</label><input id="ten_sent_on" name="ten_sent_on" type="date" value={tenSent} onChange={(e) => setTenSent(e.target.value)} className="input" /></div>
              <div><label className="label" htmlFor="ten_accepted_on">Acknowledged on</label><input id="ten_accepted_on" name="ten_accepted_on" type="date" value={tenAccepted} onChange={(e) => setTenAccepted(e.target.value)} className="input" /></div>
              {ten && <p className="text-sm sm:col-span-2"><TenTimingText t={ten} eventDate={date} /></p>}
            </div>
          )}
        </section>

        <section>
          <label className="label" htmlFor="agreement_terms">Venue agreement: terms agreed</label>
          <textarea id="agreement_terms" name="agreement_terms" rows={3} value={terms} onChange={(e) => setTerms(e.target.value)} className="input" placeholder="Hire fee, times, who sells tickets, bar, cleaning, cancellation…" />
          <p className="hint">Or upload the signed agreement on the screening page.</p>
        </section>

        <div><label className="label" htmlFor="notes">Notes</label><textarea id="notes" name="notes" rows={2} defaultValue={event?.notes ?? ''} className="input" /></div>

        {estimate && (estimate.takings > 0) && (
          <p className="rounded-lg bg-stone-50 px-4 py-3 text-sm">
            <strong>{kind === 'ticketed' ? 'If it sells out' : 'Estimate'}:</strong> {fmtMoney(estimate.takings)} in, less {fmtMoney(estimate.filmFee)} film fee{kind === 'ticketed' ? ` and ${fmtMoney(estimate.venueHire)} venue hire` : ''} = <strong>{fmtMoney(estimate.net)}</strong> before other costs.
          </p>
        )}

        {venue && isISODate(date) && (
          blockers.length === 0
            ? <p role="status" className="rounded-lg border border-emerald-300 bg-emerald-50 px-4 py-3 text-sm text-emerald-950"><strong>Checklist clear.</strong> {event?.status === 'draft' || !event ? 'Once saved, it can be confirmed.' : ''}</p>
            : (
              <div role="status" className={`rounded-lg border px-4 py-3 text-sm ${live ? 'border-red-300 bg-red-50 text-red-950' : 'border-amber-300 bg-amber-50 text-amber-950'}`}>
                <p className="font-semibold">{live ? 'This is confirmed, so these must stay in place before it will save:' : 'It can be saved as a draft. Before it can be confirmed:'}</p>
                <ul className="mt-2 list-disc space-y-1 pl-5">{blockers.map((b) => <li key={b.code}><strong>{b.message}</strong> {b.fix}</li>)}</ul>
              </div>
            )
        )}
      </div>
    </DraftForm>
  );
}

export function TenTimingText({ t, eventDate }: { t: ReturnType<typeof tenTiming>; eventDate: string }) {
  const caveat = holidaysUnknown(eventDate) ? ' (bank holidays after 2028 aren’t counted: check the date)' : '';
  switch (t.state) {
    case 'not_needed': return null;
    case 'acknowledged': return <span className="text-emerald-800">Notice acknowledged.</span>;
    case 'sent_standard': return <span className="text-emerald-800">Given with {t.clearDays} clear working days: in time for a standard TEN. Waiting for the council to acknowledge it.</span>;
    case 'sent_late': return <span className="text-amber-900">Given with only {t.clearDays} clear working days, so it counts as a <strong>late TEN</strong>: only a few are allowed each year, and if the police or environmental health object, the event can’t go ahead.</span>;
    case 'sent_too_late': return <span className="text-red-800">Given with only {t.clearDays} clear working days. A TEN needs at least 5 (10 for a standard one), so this isn’t valid. Move the date or use a licensed venue.</span>;
    case 'to_send': return <span className={t.daysLeft <= 7 ? 'text-amber-900' : 'text-stone-700'}>Give the notice by <strong>{fmtDate(t.deadline)}</strong>{t.daysLeft > 0 ? ` (${t.daysLeft} day${t.daysLeft === 1 ? '' : 's'} from today)` : ' (today)'} for 10 clear working days{caveat}. Copy it to the police and environmental health.</span>;
    case 'late_only': return <span className="text-amber-900">Too late for a standard TEN. A late TEN is possible until {fmtDate(t.lateDeadline)}{caveat}, but only a few are allowed each year and any objection stops the event.</span>;
    case 'too_late': return <span className="text-red-800">Too late for any TEN. Move the date, or use a venue whose licence covers films.</span>;
  }
}
