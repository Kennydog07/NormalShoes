'use server';

import { ok, type ActionResult } from '@/lib/actions';
import { int, pence, str } from '@/lib/form';
import { getSettings } from '@/lib/data';
import { check, run } from '@/lib/safe-action';
import type { ClientStatus } from '@/lib/types';
import { homeFieldsFrom, quickContactsFrom } from '../homes/actions';

export async function createClient(fd: FormData): Promise<ActionResult> {
  return run(async ({ supabase }) => {
    const settings = await getSettings(supabase);
    const home = check(await supabase.from('homes').insert(await homeFieldsFrom(fd)).select('id').single());
    const contacts = await quickContactsFrom(fd, home.id);
    if (contacts.length) check(await supabase.from('contacts').insert(contacts));
    const client = check(await supabase.from('clients').insert({
      home_id: home.id,
      price_pence: pence(fd, 'price') ?? settings.default_price_pence,
      payment_terms_days: int(fd, 'payment_terms_days') ?? settings.default_payment_terms_days,
    }).select('id').single());
    return ok(`/clients/${client.id}`);
  });
}

export async function updateClientTerms(clientId: string, fd: FormData): Promise<ActionResult> {
  return run(async ({ supabase }) => {
    check(await supabase.from('clients').update({
      price_pence: pence(fd, 'price') ?? 14900,
      payment_terms_days: int(fd, 'payment_terms_days') ?? 14,
      status: (str(fd, 'status') ?? 'active') as ClientStatus,
      notes: str(fd, 'client_notes'),
    }).eq('id', clientId));
    return ok(undefined, 'Saved.');
  });
}
