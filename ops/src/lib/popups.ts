import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { eventBlockers, type PolicyDates } from './domain/popups';
import type { Film, Kit, PopEvent, Venue } from './types';

export type EventRow = PopEvent & {
  venues: Pick<Venue, 'id' | 'name' | 'town' | 'capacity' | 'premises_licence_films' | 'risk_assessed_on'>;
  films: Pick<Film, 'id' | 'title' | 'year' | 'certificate' | 'runtime_minutes'> | null;
};
export const EVENT_SELECT = '*, venues(id, name, town, capacity, premises_licence_films, risk_assessed_on), films(id, title, year, certificate, runtime_minutes)';

export function eventTitle(e: Pick<PopEvent, 'title'> & { films: Pick<Film, 'title'> | null }): string {
  return e.title?.trim() || e.films?.title || 'Film to be chosen';
}

export async function publicLiabilityDates(supabase: SupabaseClient): Promise<PolicyDates[]> {
  const { data, error } = await supabase.from('insurance_policies').select('kind, start_date, end_date').eq('kind', 'public_liability');
  if (error) throw new Error(error.message);
  return (data ?? []) as PolicyDates[];
}

/** Events in a date range (inclusive), oldest first, each with its open checklist items. */
export async function eventsBetween(supabase: SupabaseClient, from: string | null, to: string | null, opts: { includeCancelled?: boolean } = {}) {
  let q = supabase.from('events').select(EVENT_SELECT).order('event_date').order('arrival_time');
  if (from) q = q.gte('event_date', from);
  if (to) q = q.lte('event_date', to);
  if (!opts.includeCancelled) q = q.neq('status', 'cancelled');
  const [{ data, error }, policies] = await Promise.all([q, publicLiabilityDates(supabase)]);
  if (error) throw new Error(error.message);
  return ((data ?? []) as EventRow[]).map((e) => ({ ...e, blockers: eventBlockers(e, e.venues, policies) }));
}

/** What the event form needs: venues, the film library and kits. */
export async function eventFormData(supabase: SupabaseClient) {
  const [{ data: venues }, { data: films }, { data: kits }, policies] = await Promise.all([
    supabase.from('venues').select('id, name, town, capacity, premises_licence_films, risk_assessed_on, hire_basis, hire_fee_pence, hire_share_pct, stage').order('name'),
    supabase.from('films').select('id, title, year, certificate, runtime_minutes').order('title'),
    supabase.from('kits').select('id, name').eq('active', true).order('name'),
    publicLiabilityDates(supabase),
  ]);
  return {
    venues: (venues ?? []) as FormVenue[],
    films: (films ?? []) as Pick<Film, 'id' | 'title' | 'year' | 'certificate' | 'runtime_minutes'>[],
    kits: (kits ?? []) as Pick<Kit, 'id' | 'name'>[],
    policies,
  };
}
export type FormVenue = Pick<Venue, 'id' | 'name' | 'town' | 'capacity' | 'premises_licence_films' | 'risk_assessed_on' | 'hire_basis' | 'hire_fee_pence' | 'hire_share_pct' | 'stage'>;
