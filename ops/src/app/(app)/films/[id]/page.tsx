import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ActionButton, DraftForm } from '@/components/draft-form';
import { Card, Empty, PageHeader } from '@/components/ui';
import { getStudios } from '@/lib/data';
import { fmtDate } from '@/lib/domain/dates';
import { FORMAT_LABEL } from '@/lib/domain/filmbank';
import { requireUser } from '@/lib/supabase/server';
import { filmLabel, type Film, type FilmFormat } from '@/lib/types';
import { deleteFilm, updateFilm } from '../actions';
import { FilmFields } from '../film-fields';

export default async function FilmPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { supabase } = await requireUser();
  const { data: film } = await supabase.from('films').select('*').eq('id', id).maybeSingle<Film>();
  if (!film) notFound();
  const [studios, { data: shown }] = await Promise.all([
    getStudios(supabase),
    supabase.from('visit_films').select('format, visits!inner(audience, booking_id, bookings!inner(booking_date, homes(name)))').eq('film_id', id),
  ]);
  const history = ((shown ?? []) as unknown as { format: FilmFormat; visits: { audience: number | null; booking_id: string; bookings: { booking_date: string; homes: { name: string } } } }[])
    .sort((a, b) => b.visits.bookings.booking_date.localeCompare(a.visits.bookings.booking_date));
  return (
    <>
      <PageHeader back={{ href: '/films', label: 'Films' }} title={filmLabel(film)} />
      <div className="grid gap-5 lg:grid-cols-2">
        <Card title="Details">
          <DraftForm action={updateFilm.bind(null, id)} draftKey={`film:${id}`} submitLabel="Save film"><FilmFields film={film} studios={studios} /></DraftForm>
          {history.length === 0 && (
            <div className="mt-4 border-t border-stone-100 pt-4 text-right">
              <ActionButton action={deleteFilm.bind(null, id)} variant="danger" confirm={`Delete ${film.title} from the library?`}>Delete film</ActionButton>
            </div>
          )}
        </Card>
        <Card title={`Shown ${history.length} time${history.length === 1 ? '' : 's'}`}>
          {history.length === 0 ? <Empty>Not shown yet.</Empty> : (
            <ul className="divide-y divide-stone-100 text-sm">
              {history.map((h) => (
                <li key={h.visits.booking_id} className="flex justify-between gap-2 py-2">
                  <Link href={`/bookings/${h.visits.booking_id}`} className="link">{h.visits.bookings.homes.name}</Link>
                  <span className="text-stone-500">{fmtDate(h.visits.bookings.booking_date)} · {FORMAT_LABEL[h.format]}{h.visits.audience != null && ` · ${h.visits.audience} watching`}</span>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </>
  );
}
