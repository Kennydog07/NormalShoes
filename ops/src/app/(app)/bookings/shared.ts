import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { complianceByHome } from '@/lib/compliance';
import { bookableHomes, homeDirectory } from '@/lib/homes';
import type { Kit } from '@/lib/types';
import type { BookingHome } from './booking-form';

export async function bookingFormData(supabase: SupabaseClient, includeHomeId?: string) {
  const [all, { data: kits }, compliance] = await Promise.all([
    homeDirectory(supabase),
    supabase.from('kits').select('id, name').eq('active', true).order('name'),
    complianceByHome(supabase),
  ]);
  const homes: BookingHome[] = bookableHomes(all, includeHomeId).map((h) => ({
    id: h.id, name: h.name, isLead: !h.clientId,
    contracts: compliance[h.id]?.contracts ?? [], licences: compliance[h.id]?.licences ?? [],
  }));
  return { homes, kits: (kits ?? []) as Pick<Kit, 'id' | 'name'>[] };
}
