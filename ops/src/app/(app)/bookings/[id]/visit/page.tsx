import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Alert, Card, PageHeader } from '@/components/ui';
import { getStudios } from '@/lib/data';
import { addMinutesToTime, fmtDateLong, fmtTime, todayLondon } from '@/lib/domain/dates';
import { filmLibrary, homeFilmHistory } from '@/lib/films';
import { requireUser } from '@/lib/supabase/server';
import type { Booking, Home, Visit, VisitFilm } from '@/lib/types';
import { VisitForm, type VisitFormState } from './visit-form';

export default async function LogVisitPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { supabase } = await requireUser();
  const { data: b } = await supabase.from('bookings').select('*, homes(id, name)').eq('id', id)
    .maybeSingle<Booking & { homes: Pick<Home, 'id' | 'name'> }>();
  if (!b) notFound();
  const today = todayLondon();
  const back = { href: `/bookings/${id}`, label: 'Booking' };
  const title = `Log visit: ${b.homes.name}`;
  const subtitle = `${fmtDateLong(b.booking_date)} · ${fmtTime(b.arrival_time)}–${fmtTime(b.end_time)}`;

  if (b.status !== 'confirmed' && b.status !== 'completed') {
    return (
      <>
        <PageHeader back={back} title={title} subtitle={subtitle} />
        <Alert tone="amber" title="Only a confirmed booking can be logged">
          This booking is {b.status}. A visit can only go ahead, and be logged, once the booking is confirmed: that’s what shows a signed contract and a valid PVSL covered the screening.{' '}
          <Link href={`/bookings/${id}`} className="link font-semibold">Open the booking →</Link>
        </Alert>
      </>
    );
  }
  if (b.booking_date > today) {
    return (
      <>
        <PageHeader back={back} title={title} subtitle={subtitle} />
        <Alert tone="blue" title="This visit is in the future">Log it on the day, after the screening.</Alert>
      </>
    );
  }

  const [studios, library, history, { data: existing }, { data: previous }] = await Promise.all([
    getStudios(supabase),
    filmLibrary(supabase),
    homeFilmHistory(supabase, b.home_id),
    supabase.from('visits').select('*, visit_films(*)').eq('booking_id', id).maybeSingle<Visit & { visit_films: VisitFilm[] }>(),
    // The most recent earlier visit at this home, for the audience and mileage defaults.
    supabase.from('bookings').select('booking_date, visits!inner(audience, miles)')
      .eq('home_id', b.home_id).neq('id', id).lt('booking_date', b.booking_date)
      .order('booking_date', { ascending: false }).limit(1),
  ]);

  type Prev = { audience: number | null; miles: number | null };
  const pv = (previous?.[0] as { visits: Prev | Prev[] } | undefined)?.visits;
  const prev = Array.isArray(pv) ? pv[0] : pv;
  const byId = new Map(library.map((f) => [f.id, f]));
  const initial: VisitFormState = existing ? {
    safety: existing.safety_check_ok,
    safetyNotes: existing.safety_notes ?? '',
    audience: existing.audience == null ? '' : String(existing.audience),
    started: existing.started_at?.slice(0, 5) ?? '',
    finished: existing.finished_at?.slice(0, 5) ?? '',
    miles: existing.miles == null ? '' : String(existing.miles),
    highlights: existing.highlights ?? '',
    issues: existing.issues ?? '',
    films: [...existing.visit_films].sort((x, y) => x.position - y.position).map((vf) => {
      const f = byId.get(vf.film_id);
      return { key: vf.film_id, film_id: vf.film_id, title: f?.title ?? 'Film', year: f?.year ?? null, studioName: f?.studios?.name ?? null, covered: f?.studios ? f.studios.pvsl_participating : null, format: vf.format };
    }),
  } : {
    safety: null,
    safetyNotes: '',
    audience: prev?.audience == null ? '' : String(prev.audience),
    started: addMinutesToTime(b.arrival_time.slice(0, 5), 30),
    finished: b.end_time.slice(0, 5),
    miles: prev?.miles == null ? '' : String(prev.miles),
    highlights: '',
    issues: '',
    films: [],
  };
  // Films already logged on this visit don't count as "shown here before".
  const shownHere = { ...history.last };
  if (existing) for (const vf of existing.visit_films) if (shownHere[vf.film_id] === b.booking_date) delete shownHere[vf.film_id];

  return (
    <>
      <PageHeader back={back} title={existing ? `Edit visit log: ${b.homes.name}` : title} subtitle={subtitle} />
      <Card>
        <VisitForm
          booking={{ id, date: b.booking_date, homeName: b.homes.name }}
          library={library.map((f) => ({ id: f.id, title: f.title, year: f.year, studioName: f.studios?.name ?? null, covered: f.studios ? f.studios.pvsl_participating : null }))}
          studios={studios.map((s) => ({ id: s.id, name: s.name, covered: s.pvsl_participating }))}
          shownHere={shownHere}
          recentHere={history.recent}
          initial={initial}
        />
      </Card>
    </>
  );
}
