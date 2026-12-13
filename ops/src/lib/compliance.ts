import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { bookingBlockers, type Blocker } from './domain/booking-rules';
import type { ISODate } from './domain/dates';
import type { Contract, Licence } from './types';

export interface HomeCompliance {
  contracts: Pick<Contract, 'status' | 'term_start' | 'term_end'>[];
  licences: Licence[];
}

/** Contracts (via the home's client record) and licences, keyed by home id. */
export async function complianceByHome(supabase: SupabaseClient, homeIds?: string[]): Promise<Record<string, HomeCompliance>> {
  let cq = supabase.from('contracts').select('status, term_start, term_end, clients!inner(home_id)');
  let lq = supabase.from('licences').select('*');
  if (homeIds) { cq = cq.in('clients.home_id', homeIds); lq = lq.in('home_id', homeIds); }
  const [{ data: contracts }, { data: licences }] = await Promise.all([cq, lq]);
  const out: Record<string, HomeCompliance> = {};
  const get = (id: string) => (out[id] ??= { contracts: [], licences: [] });
  (contracts ?? []).forEach((c) => {
    const row = c as unknown as Pick<Contract, 'status' | 'term_start' | 'term_end'> & { clients: { home_id: string } | { home_id: string }[] };
    const homeId = Array.isArray(row.clients) ? row.clients[0]?.home_id : row.clients?.home_id;
    if (homeId) get(homeId).contracts.push({ status: row.status, term_start: row.term_start, term_end: row.term_end });
  });
  (licences ?? []).forEach((l: Licence) => get(l.home_id).licences.push(l));
  return out;
}

export function blockersFor(c: HomeCompliance | undefined, date: ISODate, type: 'paid' | 'taster', tasterRequiresContract: boolean): Blocker[] {
  return bookingBlockers({ date, contracts: c?.contracts ?? [], licences: c?.licences ?? [], type, tasterRequiresContract });
}
