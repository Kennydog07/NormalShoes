import Link from 'next/link';
import { ActionButton, DraftForm } from '@/components/draft-form';
import { Alert, Badge, Card, Empty, PageHeader, Tabs } from '@/components/ui';
import { getSettings, getStudios } from '@/lib/data';
import { fmtDate, todayLondon } from '@/lib/domain/dates';
import { FORMAT_LABEL, ISSUE_TEXT, matchesFilm, quarterFor, quarterStartingOn, recentQuarters, returnSummary } from '@/lib/domain/filmbank';
import { filmbankReturn } from '@/lib/filmbank-return';
import { filmLibrary } from '@/lib/films';
import { requireUser } from '@/lib/supabase/server';
import { filmLabel } from '@/lib/types';
import { createFilm, createStudio, deleteStudio, setStudioCovered } from './actions';
import { FilmFields } from './film-fields';

export const metadata = { title: 'Films' };

const TABS = [
  { key: 'library', label: 'Library' },
  { key: 'studios', label: 'Studios' },
  { key: 'return', label: 'Filmbank return' },
];

export default async function FilmsPage({ searchParams }: { searchParams: Promise<{ tab?: string; q?: string; quarter?: string }> }) {
  const sp = await searchParams;
  const tab = TABS.some((t) => t.key === sp.tab) ? sp.tab! : 'library';
  const { supabase } = await requireUser();
  const studios = await getStudios(supabase);

  return (
    <>
      <PageHeader title="Films" subtitle="The film library, the studios covered by the PVSL, and the quarterly list of what was shown." />
      <Tabs active={tab} tabs={TABS.map((t) => ({ ...t, href: `/films?tab=${t.key}` }))} />
      {tab === 'library' && <Library />}
      {tab === 'studios' && <Studios />}
      {tab === 'return' && <Return />}
    </>
  );

  async function Library() {
    const [films, { data: shown }] = await Promise.all([
      filmLibrary(supabase),
      supabase.from('visit_films').select('film_id, visits!inner(bookings!inner(booking_date))'),
    ]);
    const stats = new Map<string, { n: number; last: string }>();
    for (const r of (shown ?? []) as unknown as { film_id: string; visits: { bookings: { booking_date: string } } }[]) {
      const d = r.visits.bookings.booking_date;
      const s = stats.get(r.film_id) ?? { n: 0, last: '' };
      stats.set(r.film_id, { n: s.n + 1, last: d > s.last ? d : s.last });
    }
    const q = sp.q?.trim() ?? '';
    const list = films.filter((f) => matchesFilm(f.title, q));
    const missingStudio = films.filter((f) => !f.studio_id).length;
    return (
      <div className="grid gap-5 lg:grid-cols-[1fr_22rem]">
        <div className="space-y-3">
          {missingStudio > 0 && <Alert tone="amber">{missingStudio} film{missingStudio === 1 ? ' has' : 's have'} no studio set. The Filmbank return needs it.</Alert>}
          <form className="flex gap-2" action="/films">
            <input type="hidden" name="tab" value="library" />
            <input name="q" type="search" defaultValue={q} placeholder="Search titles" aria-label="Search titles" className="input" />
            <button className="rounded-lg border border-stone-300 bg-white px-4 text-sm font-semibold">Search</button>
          </form>
          <div className="card overflow-x-auto">
            {list.length === 0 ? <div className="p-4"><Empty>{q ? 'No films match.' : 'No films yet. Add one here, or while logging a visit.'}</Empty></div> : (
              <table className="table">
                <thead><tr><th>Film</th><th>Studio</th><th className="hidden sm:table-cell">Cert</th><th>Shown</th><th className="hidden sm:table-cell">Last shown</th></tr></thead>
                <tbody>
                  {list.map((f) => {
                    const st = stats.get(f.id);
                    return (
                      <tr key={f.id}>
                        <td><Link href={`/films/${f.id}`} className="font-medium hover:underline">{filmLabel(f)}</Link></td>
                        <td>{f.studios ? <>{f.studios.name}{!f.studios.pvsl_participating && <> <Badge tone="red">Not on PVSL list</Badge></>}</> : <Badge tone="amber">Not set</Badge>}</td>
                        <td className="hidden sm:table-cell">{f.certificate}</td>
                        <td>{st?.n ?? 0}</td>
                        <td className="hidden sm:table-cell">{st ? fmtDate(st.last) : '—'}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>
        </div>
        <Card title="Add a film">
          <DraftForm action={createFilm} draftKey="film:new" resetOnSuccess submitLabel="Add film"><FilmFields studios={studios} /></DraftForm>
        </Card>
      </div>
    );
  }

  async function Studios() {
    const { data: used } = await supabase.from('films').select('studio_id');
    const inUse = new Set(((used ?? []) as { studio_id: string | null }[]).map((r) => r.studio_id));
    return (
      <div className="grid gap-5 lg:grid-cols-[1fr_22rem]">
        <div className="card overflow-x-auto">
          <table className="table">
            <thead><tr><th>Studio / distributor</th><th>On the PVSL list</th><th></th></tr></thead>
            <tbody>
              {studios.map((s) => (
                <tr key={s.id}>
                  <td className="font-medium">{s.name}</td>
                  <td>{s.pvsl_participating ? <Badge tone="green">Yes</Badge> : <Badge tone="red">No</Badge>}</td>
                  <td className="text-right">
                    <span className="inline-flex flex-wrap justify-end gap-2">
                      <ActionButton action={setStudioCovered.bind(null, s.id, !s.pvsl_participating)}
                        confirm={s.pvsl_participating ? `Mark ${s.name} as NOT covered by the PVSL? Its films will be flagged.` : undefined}>
                        {s.pvsl_participating ? 'Mark not covered' : 'Mark covered'}
                      </ActionButton>
                      {!inUse.has(s.id) && <ActionButton action={deleteStudio.bind(null, s.id)} variant="danger" confirm={`Delete ${s.name}?`}>Delete</ActionButton>}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <Card title="Add a studio">
          <p className="mb-3 text-sm text-stone-600">Filmbank’s list of participating studios changes from time to time. Check it at renewal and keep this list in step.</p>
          <DraftForm action={createStudio} resetOnSuccess submitLabel="Add studio">
            <div className="space-y-3">
              <div><label className="label" htmlFor="s-name">Name</label><input id="s-name" name="name" required className="input" /></div>
              <fieldset><legend className="label">Covered by the PVSL?</legend>
                <div className="flex gap-4 text-sm">
                  <label className="flex min-h-11 items-center gap-2"><input type="radio" name="pvsl_participating" value="yes" defaultChecked className="h-5 w-5" /> Yes</label>
                  <label className="flex min-h-11 items-center gap-2"><input type="radio" name="pvsl_participating" value="no" className="h-5 w-5" /> No</label>
                </div>
              </fieldset>
            </div>
          </DraftForm>
        </Card>
      </div>
    );
  }

  async function Return() {
    const settings = await getSettings(supabase);
    const scheme = settings.filmbank_quarters;
    const today = todayLondon();
    const q = quarterStartingOn(sp.quarter, scheme) ?? quarterFor(today, scheme);
    const rows = await filmbankReturn(supabase, q);
    const sum = returnSummary(rows);
    const quarters = recentQuarters(today, scheme, 8);
    const { data: unlogged } = await supabase.from('bookings').select('id, booking_date, homes(name), visits(id)')
      .gte('booking_date', q.start).lte('booking_date', q.end < today ? q.end : today)
      .in('status', ['confirmed', 'completed']).order('booking_date');
    const missing = ((unlogged ?? []) as unknown as { id: string; booking_date: string; homes: { name: string }; visits: unknown }[])
      .filter((b) => !b.visits || (Array.isArray(b.visits) && b.visits.length === 0));
    const dl = (kind: 'csv' | 'pdf') => `/films/return/${kind}?q=${q.start}`;
    return (
      <div className="space-y-5">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <form action="/films" className="flex items-end gap-2">
            <input type="hidden" name="tab" value="return" />
            <div><label className="label" htmlFor="quarter">Quarter</label>
              <select id="quarter" name="quarter" defaultValue={q.start} className="input">
                {quarters.map((x) => <option key={x.start} value={x.start}>{x.label}</option>)}
              </select></div>
            <button className="min-h-11 rounded-lg border border-stone-300 bg-white px-4 text-sm font-semibold md:min-h-10">Show</button>
          </form>
          <div className="flex gap-2">
            <a href={dl('csv')} className="inline-flex min-h-11 items-center rounded-lg bg-brand-600 px-4 text-sm font-semibold text-white md:min-h-10">Download CSV</a>
            <a href={dl('pdf')} className="inline-flex min-h-11 items-center rounded-lg border border-stone-300 bg-white px-4 text-sm font-semibold md:min-h-10">Download PDF</a>
          </div>
        </div>
        <p className="text-sm text-stone-600">
          {q.label}: {fmtDate(q.start)} to {fmtDate(q.end)}. Quarters follow the {scheme === 'calendar' ? 'calendar year' : 'licence year (May–April)'}; change this in <Link href="/settings" className="link">Settings</Link>.
          {q.end >= today && ' This quarter is still running.'}
        </p>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
          {([['Screenings', sum.screenings], ['Visits', sum.visits], ['Homes', sum.homes], ['Titles', sum.titles], ['Need attention', sum.withIssues]] as const).map(([l, v]) => (
            <div key={l} className="card p-3"><p className="text-xs uppercase text-stone-500">{l}</p><p className={`text-2xl font-semibold ${l === 'Need attention' && v > 0 ? 'text-red-700' : ''}`}>{v}</p></div>
          ))}
        </div>
        {missing.length > 0 && (
          <Alert tone="amber" title={`${missing.length} visit${missing.length === 1 ? '' : 's'} in this quarter not logged yet`}>
            Their films aren’t on the return until they are.
            <ul className="mt-1 list-disc pl-5">{missing.map((b) => <li key={b.id}><Link href={`/bookings/${b.id}/visit`} className="link">{b.homes.name}, {fmtDate(b.booking_date)}</Link></li>)}</ul>
          </Alert>
        )}
        <div className="card overflow-x-auto">
          {rows.length === 0 ? <div className="p-4"><Empty>No films logged in this quarter.</Empty></div> : (
            <table className="table">
              <thead><tr><th>Date</th><th>Licence holder</th><th>Licence no.</th><th>Film</th><th>Studio</th><th>Format</th><th>Audience</th><th>Check</th></tr></thead>
              <tbody>
                {rows.map((r, i) => (
                  <tr key={i}>
                    <td className="whitespace-nowrap">{fmtDate(r.date)}</td>
                    <td>{r.licence?.holder_name ?? r.homeName}</td>
                    <td>{r.licence?.licence_number ?? ''}</td>
                    <td>{filmLabel(r.film)}{r.film.certificate && <span className="text-stone-500"> · {r.film.certificate}</span>}</td>
                    <td>{r.studio?.name ?? ''}</td>
                    <td>{FORMAT_LABEL[r.format]}</td>
                    <td>{r.audience ?? ''}</td>
                    <td>{r.issues.length ? <span className="text-red-700">{r.issues.map((x) => ISSUE_TEXT[x]).join('; ')}</span> : <Badge tone="green">OK</Badge>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
        {sum.byStudio.length > 0 && (
          <Card title="By studio">
            <ul className="grid gap-1 text-sm sm:grid-cols-2">{sum.byStudio.map(([n, c]) => <li key={n} className="flex justify-between"><span>{n}</span><span>{c}</span></li>)}</ul>
          </Card>
        )}
      </div>
    );
  }
}
