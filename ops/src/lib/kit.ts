import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { addDays, type ISODate } from './domain/dates';
import { patStatus, type PatStatus } from './domain/kit-compliance';
import type { DbsCheck, Equipment, InsurancePolicy, Kit, PatTest } from './types';

export type EquipmentRow = Equipment & { pat_tests: PatTest[]; kits: Pick<Kit, 'id' | 'name'> | null };
export type EquipmentWithStatus = EquipmentRow & { pat: PatStatus };

/** All equipment with its PAT history and status. */
export async function equipmentList(supabase: SupabaseClient, today: ISODate, patMonths: number): Promise<EquipmentWithStatus[]> {
  const { data, error } = await supabase.from('equipment').select('*, pat_tests(*), kits(id, name)').order('name');
  if (error) throw new Error(error.message);
  return ((data ?? []) as EquipmentRow[]).map((e) => ({
    ...e,
    pat_tests: [...e.pat_tests].sort((a, b) => b.tested_on.localeCompare(a.tested_on)),
    pat: patStatus(e, e.pat_tests, today, patMonths),
  }));
}

/** Kits booked (provisional or confirmed) in the next fortnight. */
export async function kitsInUseSoon(supabase: SupabaseClient, today: ISODate): Promise<Set<string>> {
  const { data, error } = await supabase.from('bookings').select('kit_id').in('status', ['provisional', 'confirmed'])
    .gte('booking_date', today).lte('booking_date', addDays(today, 14)).not('kit_id', 'is', null);
  if (error) throw new Error(error.message);
  return new Set((data ?? []).map((r) => r.kit_id as string));
}

export async function policies(supabase: SupabaseClient): Promise<InsurancePolicy[]> {
  const { data, error } = await supabase.from('insurance_policies').select('*').order('end_date', { ascending: false });
  if (error) throw new Error(error.message);
  return (data ?? []) as InsurancePolicy[];
}

export async function dbsChecks(supabase: SupabaseClient): Promise<DbsCheck[]> {
  const { data, error } = await supabase.from('dbs_checks').select('*').order('issued_on', { ascending: false });
  if (error) throw new Error(error.message);
  return (data ?? []) as DbsCheck[];
}
