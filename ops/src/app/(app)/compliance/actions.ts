'use server';

import { ok, type ActionResult } from '@/lib/actions';
import { DBS_LEVELS, INSURANCE_KINDS, parseCover } from '@/lib/domain/kit-compliance';
import { uploadDocument } from '@/lib/files';
import { FormError, bool, date, pence, reqDate, reqStr, str } from '@/lib/form';
import { check, run } from '@/lib/safe-action';
import type { DbsCheck, InsurancePolicy } from '@/lib/types';
import type { SupabaseClient } from '@supabase/supabase-js';

async function replaceFile(supabase: SupabaseClient, old: string | null, next: string | null) {
  if (next && old) await supabase.storage.from('documents').remove([old]);
}

export async function savePolicy(id: string | null, fd: FormData): Promise<ActionResult> {
  return run(async ({ supabase, user }) => {
    const kind = str(fd, 'kind') ?? 'public_liability';
    if (!INSURANCE_KINDS.some((k) => k.value === kind)) throw new FormError('Pick the type of insurance.');
    const coverText = str(fd, 'cover');
    const cover = parseCover(coverText);
    if (coverText && cover == null) throw new FormError('Enter the cover like 5,000,000 or 5m.');
    const row = {
      kind, insurer: reqStr(fd, 'insurer', 'Insurer'), policy_number: str(fd, 'policy_number'), cover_pence: cover,
      start_date: reqDate(fd, 'start_date', 'Start date'), end_date: reqDate(fd, 'end_date', 'End date'),
      premium_pence: pence(fd, 'premium'), notes: str(fd, 'notes'),
    };
    if (row.end_date <= row.start_date) throw new FormError('The end date must be after the start date.');
    let policyId = id;
    let old: string | null = null;
    if (id) {
      old = check(await supabase.from('insurance_policies').select('certificate_path').eq('id', id).single()).certificate_path;
      check(await supabase.from('insurance_policies').update(row).eq('id', id));
    } else {
      policyId = check(await supabase.from('insurance_policies').insert(row).select('id').single()).id;
    }
    const path = await uploadDocument(supabase, user.id, `insurance/${policyId}`, fd.get('certificate'));
    if (path) {
      check(await supabase.from('insurance_policies').update({ certificate_path: path }).eq('id', policyId as string));
      await replaceFile(supabase, old, path);
    }
    return ok('/compliance?tab=insurance', id ? 'Saved.' : 'Policy added.');
  });
}

export async function deletePolicy(id: string): Promise<ActionResult> {
  return run(async ({ supabase }) => {
    const p = check(await supabase.from('insurance_policies').select('*').eq('id', id).single<InsurancePolicy>());
    check(await supabase.from('insurance_policies').delete().eq('id', id));
    if (p.certificate_path) await supabase.storage.from('documents').remove([p.certificate_path]);
    return ok('/compliance?tab=insurance');
  });
}

export async function recordPremiumExpense(id: string): Promise<ActionResult> {
  return run(async ({ supabase }) => {
    const p = check(await supabase.from('insurance_policies').select('*').eq('id', id).single<InsurancePolicy>());
    if (!p.premium_pence) throw new FormError('Enter the premium first.');
    const kind = INSURANCE_KINDS.find((k) => k.value === p.kind)?.label ?? 'Insurance';
    check(await supabase.from('expenses').insert({
      spent_on: p.start_date, category: 'insurance', description: `${kind} insurance${p.policy_number ? ` (${p.policy_number})` : ''}`,
      supplier: p.insurer, amount_pence: p.premium_pence, policy_id: p.id, method: 'bank_transfer', is_demo: p.is_demo,
    }));
    return ok(undefined, 'Premium added to expenses.');
  });
}

export async function saveDbs(id: string | null, fd: FormData): Promise<ActionResult> {
  return run(async ({ supabase, user }) => {
    const level = str(fd, 'level') ?? 'enhanced';
    if (!DBS_LEVELS.some((l) => l.value === level)) throw new FormError('Pick the DBS level.');
    const update_service = bool(fd, 'update_service');
    const renews = date(fd, 'update_service_renews_on');
    if (update_service && !renews) throw new FormError('Enter when the Update Service subscription renews.');
    const row = {
      person_name: reqStr(fd, 'person_name', 'Name'), level, workforce: str(fd, 'workforce') ?? 'Adult',
      certificate_number: str(fd, 'certificate_number'), issued_on: reqDate(fd, 'issued_on', 'Issue date'),
      update_service, update_service_renews_on: update_service ? renews : null, last_checked_on: date(fd, 'last_checked_on'), notes: str(fd, 'notes'),
    };
    let dbsId = id;
    let old: string | null = null;
    if (id) {
      old = check(await supabase.from('dbs_checks').select('certificate_path').eq('id', id).single()).certificate_path;
      check(await supabase.from('dbs_checks').update(row).eq('id', id));
    } else {
      dbsId = check(await supabase.from('dbs_checks').insert(row).select('id').single()).id;
    }
    const path = await uploadDocument(supabase, user.id, `dbs/${dbsId}`, fd.get('certificate'));
    if (path) {
      check(await supabase.from('dbs_checks').update({ certificate_path: path }).eq('id', dbsId as string));
      await replaceFile(supabase, old, path);
    }
    return ok('/compliance?tab=dbs', id ? 'Saved.' : 'DBS check added.');
  });
}

export async function deleteDbs(id: string): Promise<ActionResult> {
  return run(async ({ supabase }) => {
    const d = check(await supabase.from('dbs_checks').select('*').eq('id', id).single<DbsCheck>());
    check(await supabase.from('dbs_checks').delete().eq('id', id));
    if (d.certificate_path) await supabase.storage.from('documents').remove([d.certificate_path]);
    return ok('/compliance?tab=dbs');
  });
}

export async function markDbsChecked(id: string): Promise<ActionResult> {
  return run(async ({ supabase }) => {
    const { todayLondon } = await import('@/lib/domain/dates');
    check(await supabase.from('dbs_checks').update({ last_checked_on: todayLondon() }).eq('id', id));
    return ok();
  });
}
