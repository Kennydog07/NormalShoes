'use server';

import { fail, ok, type ActionResult } from '@/lib/actions';
import { date, int, pence, reqDate, reqStr, str } from '@/lib/form';
import { uploadDocument } from '@/lib/files';
import { check, run } from '@/lib/safe-action';
import { todayLondon } from '@/lib/domain/dates';

export async function createContract(clientId: string, fd: FormData): Promise<ActionResult> {
  return run(async ({ supabase }) => {
    const variant = str(fd, 'licence_variant') === 'normal_shoes' ? 'normal_shoes' : 'home';
    check(await supabase.from('contracts').insert({
      client_id: clientId,
      term_start: reqDate(fd, 'term_start', 'Start date'),
      term_end: date(fd, 'term_end'),
      price_pence: pence(fd, 'price') ?? 14900,
      payment_terms_days: int(fd, 'payment_terms_days') ?? 14,
      cancellation_terms: reqStr(fd, 'cancellation_terms', 'Cancellation terms'),
      licence_variant: variant,
      recharge_terms: variant === 'normal_shoes' ? str(fd, 'recharge_terms') : null,
      notes: str(fd, 'notes'),
    }));
    return ok(`/clients/${clientId}?tab=contract`);
  });
}

export async function markContractSent(id: string, fd: FormData): Promise<ActionResult> {
  return run(async ({ supabase }) => {
    check(await supabase.from('contracts').update({ status: 'sent', sent_on: date(fd, 'sent_on') ?? todayLondon() }).eq('id', id));
    return ok();
  });
}

export async function recordSigned(id: string, fd: FormData): Promise<ActionResult> {
  return run(async ({ supabase, user }) => {
    const signed_on = reqDate(fd, 'signed_on', 'Signed date');
    const path = await uploadDocument(supabase, user.id, `contracts/${id}`, fd.get('file'));
    const existing = check(await supabase.from('contracts').select('signed_file_path').eq('id', id).single());
    if (!path && !existing.signed_file_path) return fail('Upload the signed copy (PDF or photo).');
    check(await supabase.from('contracts').update({
      status: 'signed', signed_on, signed_file_path: path ?? existing.signed_file_path,
    }).eq('id', id));
    return ok(undefined, 'Contract recorded as signed.');
  });
}

export async function setContractStatus(id: string, status: 'draft' | 'expired'): Promise<ActionResult> {
  return run(async ({ supabase }) => {
    check(await supabase.from('contracts').update({ status }).eq('id', id));
    return ok();
  });
}

export async function deleteContract(id: string): Promise<ActionResult> {
  return run(async ({ supabase }) => {
    const c = check(await supabase.from('contracts').select('status').eq('id', id).single());
    if (c.status !== 'draft') return fail('Only draft contracts can be deleted.');
    check(await supabase.from('contracts').delete().eq('id', id));
    return ok();
  });
}
