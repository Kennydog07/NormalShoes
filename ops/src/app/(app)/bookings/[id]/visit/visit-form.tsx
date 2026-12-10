'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useRef, useState } from 'react';
import { fmtDate } from '@/lib/domain/dates';
import { matchesFilm } from '@/lib/domain/filmbank';
import { enqueueVisit, readOutbox, removeQueued, sendVisit } from '@/lib/outbox';
import { FILM_FORMATS, type FilmFormat } from '@/lib/types';
import { firstIssue, visitPayloadSchema, type VisitPayload } from '@/lib/visit-payload';

export interface LibraryFilm { id: string; title: string; year: number | null; studioName: string | null; covered: boolean | null }
export interface StudioOption { id: string; name: string; covered: boolean }

interface Chosen {
  key: string;
  film_id?: string;
  title: string;
  year: number | null;
  studio_id?: string | null;
  studioName: string | null;
  covered: boolean | null;
  format: FilmFormat;
}

interface State {
  safety: boolean | null;
  safetyNotes: string;
  films: Chosen[];
  audience: string;
  started: string;
  finished: string;
  miles: string;
  highlights: string;
  issues: string;
}

const STEPS = ['Safety', 'Films', 'Numbers', 'Notes'] as const;

export function VisitForm({
  booking, library, studios, shownHere, recentHere, initial,
}: {
  booking: { id: string; date: string; homeName: string };
  library: LibraryFilm[];
  studios: StudioOption[];
  shownHere: Record<string, string>;
  recentHere: string[];
  initial: State;
}) {
  const router = useRouter();
  const draftKey = `draft:visit:${booking.id}`;
  const [s, setS] = useState<State>(initial);
  const [step, setStep] = useState(0);
  const [restored, setRestored] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [queued, setQueued] = useState(false);
  const [sending, setSending] = useState(false);
  const touched = useRef(false);

  // Restore: a refused copy from the send-later queue wins, then a local draft.
  useEffect(() => {
    const q = readOutbox()[booking.id];
    const raw = localStorage.getItem(draftKey);
    if (q?.error) { setS(fromPayload(q.payload, library, studios)); setError(q.error); setRestored(true); }
    else if (raw) { try { setS(JSON.parse(raw) as State); setRestored(true); } catch { /* ignore */ } }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // Autosave every change to this device (only once something has been touched).
  useEffect(() => { if (touched.current) localStorage.setItem(draftKey, JSON.stringify(s)); }, [s, draftKey]);

  const set = <K extends keyof State>(k: K, v: State[K]) => { touched.current = true; setS((p) => ({ ...p, [k]: v })); };

  function payload(): VisitPayload {
    const num = (v: string) => (v.trim() === '' ? null : Number(v.replace(',', '.')));
    return {
      booking_id: booking.id,
      safety_check_ok: s.safety === true,
      safety_notes: s.safetyNotes || null,
      audience: num(s.audience),
      started_at: s.started || null,
      finished_at: s.finished || null,
      miles: num(s.miles),
      issues: s.issues || null,
      highlights: s.highlights || null,
      films: s.films.map((f) => f.film_id
        ? { film_id: f.film_id, format: f.format }
        : { title: f.title, year: f.year, studio_id: f.studio_id ?? null, format: f.format }),
    };
  }

  async function save() {
    setError(null);
    if (s.safety === null) { setError('Answer the safety check first.'); setStep(0); return; }
    const p = payload();
    const parsed = visitPayloadSchema.safeParse(p);
    if (!parsed.success) {
      setError(firstIssue(parsed.error));
      const path = String(parsed.error.issues[0]?.path[0] ?? '');
      setStep(path.startsWith('safety') ? 0 : path === 'films' ? 1 : ['audience', 'started_at', 'finished_at', 'miles'].includes(path) ? 2 : 3);
      return;
    }
    setSending(true);
    const r = await sendVisit(p);
    setSending(false);
    if (r.kind === 'saved') {
      touched.current = false;
      localStorage.removeItem(draftKey);
      removeQueued(booking.id);
      router.push(`/bookings/${booking.id}`);
      router.refresh();
    } else if (r.kind === 'refused') {
      setError(r.error);
    } else {
      enqueueVisit({ payload: p, homeName: booking.homeName, date: booking.date });
      touched.current = false;
      localStorage.removeItem(draftKey);
      setQueued(true);
    }
  }

  if (queued) {
    return (
      <div className="rounded-xl border border-sky-300 bg-sky-50 p-5 text-sky-950">
        <p className="text-lg font-semibold">Saved on this phone</p>
        <p className="mt-1">There’s no signal right now. The visit log will send by itself as soon as there is. You can close the app.</p>
        <Link href="/" className="mt-4 inline-flex min-h-12 items-center rounded-lg bg-brand-600 px-5 font-semibold text-white">Back to Today</Link>
      </div>
    );
  }

  const section = (i: number) => `${step === i ? 'block' : 'hidden'} md:block`;

  return (
    <div>
      {restored && (
        <div className="mb-4 flex items-center justify-between gap-3 rounded-lg bg-sky-50 px-3 py-2 text-sm text-sky-900">
          <span>Restored unsaved entries from this device.</span>
          <button type="button" className="font-semibold underline" onClick={() => { touched.current = false; localStorage.removeItem(draftKey); setS(initial); setRestored(false); setError(null); }}>Discard</button>
        </div>
      )}

      <ol className="mb-5 grid grid-cols-4 gap-1 md:hidden" aria-label="Steps">
        {STEPS.map((l, i) => (
          <li key={l}>
            <button type="button" onClick={() => setStep(i)} aria-current={step === i ? 'step' : undefined}
              className={`w-full rounded-full py-1 text-xs font-semibold ${step === i ? 'bg-brand-600 text-white' : i < step ? 'bg-brand-100 text-brand-800' : 'bg-stone-200 text-stone-600'}`}>
              {i + 1}. {l}
            </button>
          </li>
        ))}
      </ol>

      <div className="space-y-6">
        <section className={section(0)} aria-labelledby="h-safety">
          <h2 id="h-safety" className="mb-1 text-lg font-semibold">1. Safety check</h2>
          <p className="mb-3 text-sm text-stone-600">Kit set up safely: cables taped down, fire exits clear, nothing blocking walkways, PAT-tested kit only.</p>
          <div className="grid grid-cols-2 gap-3">
            <button type="button" onClick={() => set('safety', true)} aria-pressed={s.safety === true}
              className={`min-h-16 rounded-xl border-2 text-lg font-semibold ${s.safety === true ? 'border-emerald-600 bg-emerald-50 text-emerald-800' : 'border-stone-300 bg-white'}`}>✓ All OK</button>
            <button type="button" onClick={() => set('safety', false)} aria-pressed={s.safety === false}
              className={`min-h-16 rounded-xl border-2 text-lg font-semibold ${s.safety === false ? 'border-red-600 bg-red-50 text-red-800' : 'border-stone-300 bg-white'}`}>✗ Problem</button>
          </div>
          {s.safety === false && (
            <div className="mt-3">
              <label className="label" htmlFor="safety_notes">What was wrong, and what did you do?</label>
              <textarea id="safety_notes" rows={3} className="input" value={s.safetyNotes} onChange={(e) => set('safetyNotes', e.target.value)} />
            </div>
          )}
        </section>

        <section className={section(1)} aria-labelledby="h-films">
          <h2 id="h-films" className="mb-1 text-lg font-semibold">2. Films shown</h2>
          <FilmPicker library={library} studios={studios} shownHere={shownHere} recentHere={recentHere}
            chosen={s.films} onChange={(films) => set('films', films)} />
        </section>

        <section className={section(2)} aria-labelledby="h-numbers">
          <h2 id="h-numbers" className="mb-3 text-lg font-semibold">3. Audience, times and mileage</h2>
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
            <div className="col-span-2 sm:col-span-1">
              <label className="label" htmlFor="audience">Audience (head count)</label>
              <div className="flex items-stretch gap-2">
                <button type="button" aria-label="One fewer" className="min-h-12 w-12 rounded-lg border border-stone-300 bg-white text-xl" onClick={() => set('audience', String(Math.max(0, (Number(s.audience) || 0) - 1)))}>−</button>
                <input id="audience" inputMode="numeric" className="input text-center text-lg" value={s.audience} onChange={(e) => set('audience', e.target.value.replace(/[^\d]/g, ''))} />
                <button type="button" aria-label="One more" className="min-h-12 w-12 rounded-lg border border-stone-300 bg-white text-xl" onClick={() => set('audience', String((Number(s.audience) || 0) + 1))}>+</button>
              </div>
              <p className="hint">A number only, no names.</p>
            </div>
            <div><label className="label" htmlFor="started">Film started</label><input id="started" type="time" step={300} className="input" value={s.started} onChange={(e) => set('started', e.target.value)} /></div>
            <div><label className="label" htmlFor="finished">Finished</label><input id="finished" type="time" step={300} className="input" value={s.finished} onChange={(e) => set('finished', e.target.value)} /></div>
            <div className="col-span-2 sm:col-span-1">
              <label className="label" htmlFor="miles">Miles (round trip)</label>
              <input id="miles" inputMode="decimal" className="input" value={s.miles} onChange={(e) => set('miles', e.target.value.replace(/[^\d.,]/g, ''))} />
              <p className="hint">Pre-filled from your last trip here.</p>
            </div>
          </div>
        </section>

        <section className={section(3)} aria-labelledby="h-notes">
          <h2 id="h-notes" className="mb-1 text-lg font-semibold">4. Notes</h2>
          <p className="mb-3 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-950">Don’t write residents’ names or anything that identifies them.</p>
          <div className="grid gap-4 md:grid-cols-2">
            <div><label className="label" htmlFor="highlights">What went well</label><textarea id="highlights" rows={3} className="input" value={s.highlights} onChange={(e) => set('highlights', e.target.value)} placeholder="e.g. Big sing-along, staff asked for a musical next time" /></div>
            <div><label className="label" htmlFor="issues">Issues</label><textarea id="issues" rows={3} className="input" value={s.issues} onChange={(e) => set('issues', e.target.value)} placeholder="e.g. Disc skipped at 40 mins, room too bright" /></div>
          </div>
        </section>
      </div>

      {error && <p role="alert" className="mt-5 rounded-lg border border-red-300 bg-red-50 px-3 py-2 text-sm text-red-900">{error}</p>}

      <div className="sticky bottom-20 mt-6 flex gap-3 md:static">
        {step > 0 && <button type="button" onClick={() => setStep(step - 1)} className="min-h-12 flex-1 rounded-lg border border-stone-300 bg-white font-semibold md:hidden">Back</button>}
        {step < STEPS.length - 1 && (
          <button type="button" onClick={() => setStep(step + 1)} disabled={step === 0 && s.safety === null}
            className="min-h-12 flex-[2] rounded-lg bg-brand-600 font-semibold text-white disabled:opacity-50 md:hidden">Next</button>
        )}
        <button type="button" onClick={() => void save()} disabled={sending}
          className={`${step === STEPS.length - 1 ? 'flex' : 'hidden'} min-h-12 flex-[2] items-center justify-center rounded-lg bg-brand-600 px-6 font-semibold text-white disabled:opacity-60 md:flex md:min-h-10 md:flex-none`}>
          {sending ? 'Saving…' : 'Save visit log'}
        </button>
      </div>
    </div>
  );
}

function FilmPicker({
  library, studios, shownHere, recentHere, chosen, onChange,
}: {
  library: LibraryFilm[];
  studios: StudioOption[];
  shownHere: Record<string, string>;
  recentHere: string[];
  chosen: Chosen[];
  onChange: (c: Chosen[]) => void;
}) {
  const [q, setQ] = useState('');
  const [adding, setAdding] = useState(false);
  const [year, setYear] = useState('');
  const [studioId, setStudioId] = useState('');
  const chosenIds = new Set(chosen.map((c) => c.film_id).filter(Boolean));

  const results = useMemo(() => {
    if (!q.trim()) {
      const byId = new Map(library.map((f) => [f.id, f]));
      return recentHere.map((id) => byId.get(id)).filter((f): f is LibraryFilm => Boolean(f)).slice(0, 6);
    }
    return library.filter((f) => matchesFilm(f.title, q)).slice(0, 8);
  }, [q, library, recentHere]);

  function add(f: LibraryFilm) {
    onChange([...chosen, { key: f.id, film_id: f.id, title: f.title, year: f.year, studioName: f.studioName, covered: f.covered, format: 'dvd' }]);
    setQ('');
  }
  function addNew() {
    const st = studios.find((x) => x.id === studioId);
    const y = year.trim() ? Number(year) : null;
    onChange([...chosen, { key: `new-${Date.now()}`, title: q.trim(), year: Number.isFinite(y) ? y : null, studio_id: st?.id ?? null, studioName: st?.name ?? null, covered: st ? st.covered : null, format: 'dvd' }]);
    setQ(''); setYear(''); setStudioId(''); setAdding(false);
  }

  return (
    <div>
      {chosen.length > 0 && (
        <ul className="mb-4 space-y-2">
          {chosen.map((c, i) => (
            <li key={c.key} className="rounded-xl border border-stone-200 bg-white p-3">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="font-semibold">{c.title}{c.year ? ` (${c.year})` : ''}{!c.film_id && <span className="ml-2 text-xs font-normal text-stone-500">new to library</span>}</p>
                  <p className="text-sm text-stone-500">{c.studioName ?? 'Studio not set'}</p>
                </div>
                <button type="button" aria-label={`Remove ${c.title}`} className="min-h-10 px-2 text-sm text-red-700" onClick={() => onChange(chosen.filter((_, j) => j !== i))}>Remove</button>
              </div>
              {c.covered === false && <p className="mt-2 rounded bg-red-50 px-2 py-1 text-sm text-red-900">This studio isn’t on the PVSL list. Check it’s covered before showing it.</p>}
              {c.covered === null && <p className="mt-2 rounded bg-amber-50 px-2 py-1 text-sm text-amber-950">No studio set. Add it on the Films page so the Filmbank return is complete.</p>}
              {c.film_id && shownHere[c.film_id] && <p className="mt-2 text-sm text-stone-600">Last shown here {fmtDate(shownHere[c.film_id])}.</p>}
              <div className="mt-2 flex gap-2" role="radiogroup" aria-label={`Format for ${c.title}`}>
                {FILM_FORMATS.map((f) => (
                  <button key={f.value} type="button" role="radio" aria-checked={c.format === f.value}
                    onClick={() => onChange(chosen.map((x, j) => (j === i ? { ...x, format: f.value } : x)))}
                    className={`min-h-10 flex-1 rounded-lg border text-sm ${c.format === f.value ? 'border-brand-600 bg-brand-50 font-semibold text-brand-700' : 'border-stone-300 bg-white'}`}>{f.label}</button>
                ))}
              </div>
            </li>
          ))}
        </ul>
      )}

      <label className="label" htmlFor="film-search">{chosen.length ? 'Add another film' : 'Find the film'}</label>
      <input id="film-search" type="search" autoComplete="off" className="input" placeholder="Start typing a title…" value={q}
        onChange={(e) => { setQ(e.target.value); setAdding(false); }} />
      {!q.trim() && results.length > 0 && <p className="mt-3 text-xs font-semibold uppercase tracking-wide text-stone-500">Shown here recently</p>}
      <ul className="mt-2 divide-y divide-stone-100 rounded-xl border border-stone-200 bg-white empty:hidden">
        {results.filter((f) => !chosenIds.has(f.id)).map((f) => (
          <li key={f.id}>
            <button type="button" onClick={() => add(f)} className="flex min-h-12 w-full items-center justify-between gap-2 px-3 py-2 text-left">
              <span>
                <span className="font-medium">{f.title}</span>{f.year && <span className="text-stone-500"> ({f.year})</span>}
                <span className="block text-xs text-stone-500">{f.studioName ?? 'Studio not set'}{shownHere[f.id] && ` · shown here ${fmtDate(shownHere[f.id])}`}</span>
              </span>
              {f.covered === false && <span className="rounded bg-red-100 px-1.5 py-0.5 text-xs font-semibold text-red-800">Not on PVSL list</span>}
            </button>
          </li>
        ))}
      </ul>
      {q.trim() && !adding && (
        <button type="button" onClick={() => setAdding(true)} className="mt-2 min-h-11 text-sm font-semibold text-brand-700">+ Add “{q.trim()}” as a new film</button>
      )}
      {q.trim() && adding && (
        <div className="mt-3 grid gap-3 rounded-xl bg-stone-100 p-3 sm:grid-cols-3">
          <div className="sm:col-span-3 text-sm">New film: <strong>{q.trim()}</strong></div>
          <div><label className="label" htmlFor="new-year">Year</label><input id="new-year" inputMode="numeric" className="input" value={year} onChange={(e) => setYear(e.target.value.replace(/[^\d]/g, '').slice(0, 4))} /></div>
          <div className="sm:col-span-2">
            <label className="label" htmlFor="new-studio">Studio / distributor</label>
            <select id="new-studio" className="input" value={studioId} onChange={(e) => setStudioId(e.target.value)}>
              <option value="">Not sure (set later)</option>
              <optgroup label="On the PVSL list">{studios.filter((x) => x.covered).map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</optgroup>
              <optgroup label="Not on the PVSL list">{studios.filter((x) => !x.covered).map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</optgroup>
            </select>
          </div>
          <button type="button" onClick={addNew} className="min-h-11 rounded-lg bg-brand-600 px-4 font-semibold text-white sm:col-span-3 sm:justify-self-start">Add film</button>
        </div>
      )}
    </div>
  );
}

function fromPayload(p: VisitPayload, library: LibraryFilm[], studios: StudioOption[]): State {
  const byId = new Map(library.map((f) => [f.id, f]));
  return {
    safety: p.safety_check_ok,
    safetyNotes: p.safety_notes ?? '',
    audience: p.audience == null ? '' : String(p.audience),
    started: p.started_at ?? '',
    finished: p.finished_at ?? '',
    miles: p.miles == null ? '' : String(p.miles),
    highlights: p.highlights ?? '',
    issues: p.issues ?? '',
    films: p.films.map((f, i) => {
      if ('film_id' in f) {
        const lf = byId.get(f.film_id);
        return { key: f.film_id, film_id: f.film_id, title: lf?.title ?? 'Film', year: lf?.year ?? null, studioName: lf?.studioName ?? null, covered: lf?.covered ?? null, format: f.format };
      }
      const st = studios.find((x) => x.id === f.studio_id);
      return { key: `new-${i}`, title: f.title, year: f.year, studio_id: f.studio_id, studioName: st?.name ?? null, covered: st ? st.covered : null, format: f.format };
    }),
  };
}

export type { State as VisitFormState };
