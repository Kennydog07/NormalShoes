import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { ISODate } from './domain/dates';
import { lastShown } from './domain/filmbank';
import type { Film, Studio } from './types';

export type FilmWithStudio = Film & { studios: Pick<Studio, 'id' | 'name' | 'pvsl_participating'> | null };

export async function filmLibrary(supabase: SupabaseClient): Promise<FilmWithStudio[]> {
  const { data, error } = await supabase.from('films').select('*, studios(id, name, pvsl_participating)').order('title');
  if (error) throw new Error(error.message);
  return (data ?? []) as FilmWithStudio[];
}

interface ShownRow { film_id: string; visits: { bookings: { home_id: string; booking_date: ISODate } } }

/** Films shown at a home: last date per film, and film ids most-recent first. */
export async function homeFilmHistory(supabase: SupabaseClient, homeId: string) {
  const { data, error } = await supabase.from('visit_films')
    .select('film_id, visits!inner(bookings!inner(home_id, booking_date))')
    .eq('visits.bookings.home_id', homeId);
  if (error) throw new Error(error.message);
  const rows = (data ?? []) as unknown as ShownRow[];
  const last = lastShown(rows.map((r) => ({ film_id: r.film_id, date: r.visits.bookings.booking_date })));
  const recent = [...last.entries()].sort((a, b) => b[1].localeCompare(a[1])).map(([id]) => id);
  return { last: Object.fromEntries(last) as Record<string, ISODate>, recent };
}
