import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { cache } from 'react';
import { PVSL_STUDIOS } from './domain/filmbank';
import { DEFAULT_PVSL_TARIFF } from './domain/licence';
import type { Settings, Studio, TariffRow } from './types';

/** Loads settings, creating the row (plus tariff and a first kit) on first sign-in. */
export const getSettings = cache(async (supabase: SupabaseClient): Promise<Settings> => {
  const { data } = await supabase.from('settings').select('*').maybeSingle();
  if (data) return data as Settings;
  const { data: created, error } = await supabase.from('settings').insert({}).select('*').single();
  if (error) throw new Error(error.message);
  const { count } = await supabase.from('licence_tariff').select('id', { count: 'exact', head: true });
  if (!count) await supabase.from('licence_tariff').insert(DEFAULT_PVSL_TARIFF);
  const { count: kits } = await supabase.from('kits').select('id', { count: 'exact', head: true });
  if (!kits) await supabase.from('kits').insert({ name: 'Kit A', description: 'Projector, screen, PA speakers, DVD/Blu-ray player, leads' });
  return created as Settings;
});

export async function getTariff(supabase: SupabaseClient): Promise<TariffRow[]> {
  const { data } = await supabase.from('licence_tariff').select('*').order('min_size');
  return (data ?? []) as TariffRow[];
}

/**
 * Studios, seeded with the PVSL list the first time they're needed (this also
 * covers accounts created before Phase 2). Sorted: PVSL studios first, then A–Z.
 */
export async function getStudios(supabase: SupabaseClient): Promise<Studio[]> {
  let { data } = await supabase.from('studios').select('*').order('name');
  if (!data?.length) {
    await supabase.from('studios').insert(PVSL_STUDIOS.map((name) => ({ name, pvsl_participating: true })), { defaultToNull: false });
    ({ data } = await supabase.from('studios').select('*').order('name'));
  }
  return ((data ?? []) as Studio[]).sort((a, b) => Number(b.pvsl_participating) - Number(a.pvsl_participating) || a.name.localeCompare(b.name));
}
