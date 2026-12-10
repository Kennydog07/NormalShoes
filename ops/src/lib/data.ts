import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { DEFAULT_PVSL_TARIFF } from './domain/licence';
import type { Settings, TariffRow } from './types';

/** Loads settings, creating the row (plus tariff and a first kit) on first sign-in. */
export async function getSettings(supabase: SupabaseClient): Promise<Settings> {
  const { data } = await supabase.from('settings').select('*').maybeSingle();
  if (data) return data as Settings;
  const { data: created, error } = await supabase.from('settings').insert({}).select('*').single();
  if (error) throw new Error(error.message);
  const { count } = await supabase.from('licence_tariff').select('id', { count: 'exact', head: true });
  if (!count) await supabase.from('licence_tariff').insert(DEFAULT_PVSL_TARIFF);
  const { count: kits } = await supabase.from('kits').select('id', { count: 'exact', head: true });
  if (!kits) await supabase.from('kits').insert({ name: 'Kit A', description: 'Projector, screen, PA speakers, DVD/Blu-ray player, leads' });
  return created as Settings;
}

export async function getTariff(supabase: SupabaseClient): Promise<TariffRow[]> {
  const { data } = await supabase.from('licence_tariff').select('*').order('min_size');
  return (data ?? []) as TariffRow[];
}
