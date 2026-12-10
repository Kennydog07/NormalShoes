import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { returnRows, type Quarter, type ReturnRow, type Screening } from './domain/filmbank';
import { countsAsPvsl, coversDate, hasCopy } from './domain/licence';
import type { FilmFormat, Licence } from './types';

interface Row {
  format: FilmFormat;
  films: { title: string; year: number | null; certificate: string | null; studios: { name: string; pvsl_participating: boolean } | null };
  visits: { audience: number | null; bookings: { booking_date: string; type: 'paid' | 'taster'; home_id: string; homes: { name: string; postcode: string | null } } };
}

/** Every film shown at a logged visit in the quarter, with the licence that covered it. */
export async function filmbankReturn(supabase: SupabaseClient, q: Quarter): Promise<ReturnRow[]> {
  const { data, error } = await supabase.from('visit_films')
    .select('format, films(title, year, certificate, studios(name, pvsl_participating)), visits!inner(audience, bookings!inner(booking_date, type, home_id, homes(name, postcode)))')
    .gte('visits.bookings.booking_date', q.start)
    .lte('visits.bookings.booking_date', q.end);
  if (error) throw new Error(error.message);
  const rows = (data ?? []) as unknown as Row[];
  const homeIds = [...new Set(rows.map((r) => r.visits.bookings.home_id))];
  const { data: lic, error: lErr } = homeIds.length
    ? await supabase.from('licences').select('*').in('home_id', homeIds)
    : { data: [], error: null };
  if (lErr) throw new Error(lErr.message);
  const licences = (lic ?? []) as Licence[];

  const screenings: Screening[] = rows.map((r) => {
    const b = r.visits.bookings;
    const covering = licences
      .filter((l) => l.home_id === b.home_id && countsAsPvsl(l) && coversDate(l, b.booking_date))
      .sort((x, y) => Number(hasCopy(y)) - Number(hasCopy(x)) || Number(Boolean(y.licence_number)) - Number(Boolean(x.licence_number)))[0];
    return {
      date: b.booking_date,
      homeName: b.homes.name,
      postcode: b.homes.postcode,
      type: b.type,
      audience: r.visits.audience,
      film: { title: r.films.title, year: r.films.year, certificate: r.films.certificate },
      studio: r.films.studios,
      format: r.format,
      licence: covering ? { holder_name: covering.holder_name, licence_number: covering.licence_number, type: covering.type } : null,
    };
  });
  return returnRows(screenings);
}
