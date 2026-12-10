import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { homeDirectory, homeLabel } from '@/lib/homes';
import type { HomeOption } from './licence-form';

/** Every home (clients first, then leads) for the licence form. */
export async function homeOptions(supabase: SupabaseClient): Promise<HomeOption[]> {
  const all = await homeDirectory(supabase);
  return [...all.filter((h) => h.clientId), ...all.filter((h) => !h.clientId)]
    .map((h) => ({ id: h.id, name: homeLabel(h), groupSize: h.groupSize }));
}
