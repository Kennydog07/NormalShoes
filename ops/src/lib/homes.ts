import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { groupSize } from './domain/licence';
import type { ClientStatus, Home, LeadStage } from './types';

/** A care home as either a client or a lead, with where its record lives. */
export interface HomeRef {
  id: string;
  name: string;
  town: string | null;
  clientId: string | null;
  clientStatus: ClientStatus | null;
  leadId: string | null;
  leadStage: LeadStage | null;
  groupSize: number | null;
  href: string;
}

type Raw = Home & { clients: { id: string; status: ClientStatus }[] | { id: string; status: ClientStatus } | null; leads: { id: string; stage: LeadStage }[] | { id: string; stage: LeadStage } | null };
const one = <T,>(x: T[] | T | null): T | null => (Array.isArray(x) ? x[0] ?? null : x);

export function toHomeRef(h: Raw): HomeRef {
  const c = one(h.clients);
  const l = one(h.leads);
  return {
    id: h.id, name: h.name, town: h.town,
    clientId: c?.id ?? null, clientStatus: c?.status ?? null,
    leadId: l?.id ?? null, leadStage: l?.stage ?? null,
    groupSize: groupSize(h),
    href: c ? `/clients/${c.id}` : l ? `/leads/${l.id}` : '/clients',
  };
}

export const HOME_REF_SELECT = '*, clients(id, status), leads(id, stage)';

export async function homeDirectory(supabase: SupabaseClient): Promise<HomeRef[]> {
  const { data } = await supabase.from('homes').select(HOME_REF_SELECT).order('name');
  return ((data ?? []) as Raw[]).map(toHomeRef);
}

/** Homes you can book or license: active clients plus open leads (for tasters). */
export function bookableHomes(all: HomeRef[], includeId?: string): HomeRef[] {
  return all.filter((h) => h.id === includeId || h.clientStatus === 'active' || (!h.clientId && h.leadStage && h.leadStage !== 'lost'));
}

export function homeLabel(h: HomeRef): string {
  if (h.clientId) return h.clientStatus === 'active' ? h.name : `${h.name} (${h.clientStatus})`;
  return `${h.name} (lead)`;
}
