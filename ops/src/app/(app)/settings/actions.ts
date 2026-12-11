'use server';

import { fail, ok, type ActionResult } from '@/lib/actions';
import { clearDemoData, loadDemoData } from '@/lib/demo';
import { bool, int, pence, reqStr, str } from '@/lib/form';
import { check, run } from '@/lib/safe-action';
import type { RechargeMode } from '@/lib/types';
import { parseCover } from '@/lib/domain/kit-compliance';
import { FormError } from '@/lib/form';
import { uploadDocument } from '@/lib/files';
import { imageFormat } from '@/lib/logo';

function clamp(n: number, min: number, max: number, label: string) {
  if (n < min || n > max) throw new FormError(`${label} must be between ${min} and ${max} months.`);
  return n;
}

export async function saveSettings(fd: FormData): Promise<ActionResult> {
  return run(async ({ supabase, user }) => {
    const alertDays = (str(fd, 'alert_days') ?? '60,30,7').split(/[,\s]+/).map(Number).filter((n) => Number.isInteger(n) && n > 0 && n <= 365);
    if (alertDays.length === 0) return fail('Enter at least one alert lead time, e.g. 60, 30, 7.');
    check(await supabase.from('settings').update({
      business_name: reqStr(fd, 'business_name', 'Business name'),
      business_address: str(fd, 'business_address'),
      business_email: str(fd, 'business_email'),
      business_phone: str(fd, 'business_phone'),
      bank_name: str(fd, 'bank_name'),
      bank_account_name: str(fd, 'bank_account_name'),
      bank_sort_code: str(fd, 'bank_sort_code'),
      bank_account_number: str(fd, 'bank_account_number'),
      default_price_pence: pence(fd, 'default_price') ?? 14900,
      default_payment_terms_days: int(fd, 'default_payment_terms_days') ?? 14,
      default_visit_minutes: int(fd, 'default_visit_minutes') ?? 180,
      mileage_rate_pence: pence(fd, 'mileage_rate') ?? 45,
      mileage_rate_after_10k_pence: pence(fd, 'mileage_rate_after_10k') ?? 25,
      alert_days: [...new Set(alertDays)].sort((a, b) => b - a),
      contract_term_months: int(fd, 'contract_term_months') ?? 12,
      contract_cancellation_terms: reqStr(fd, 'contract_cancellation_terms', 'Cancellation terms'),
      taster_requires_contract: bool(fd, 'taster_requires_contract'),
      ns_contact_name: str(fd, 'ns_contact_name'),
      ns_contact_email: str(fd, 'ns_contact_email'),
      ns_contact_phone: str(fd, 'ns_contact_phone'),
      ns_recharge_mode: (str(fd, 'ns_recharge_mode') ?? 'at_cost') as RechargeMode,
      ns_recharge_fee_pence: pence(fd, 'ns_recharge_fee'),
      filmbank_quarters: str(fd, 'filmbank_quarters') === 'licence_year' ? 'licence_year' : 'calendar',
      pat_interval_months: clamp(int(fd, 'pat_interval_months') ?? 12, 1, 60, 'PAT interval'),
      dbs_recheck_months: clamp(int(fd, 'dbs_recheck_months') ?? 36, 6, 120, 'DBS period'),
      required_public_liability_pence: parseCover(str(fd, 'required_public_liability') ?? '5m') ?? 500000000,
    }).eq('owner_id', user.id));
    return ok(undefined, 'Settings saved.');
  });
}

export async function addKit(fd: FormData): Promise<ActionResult> {
  return run(async ({ supabase }) => {
    check(await supabase.from('kits').insert({ name: reqStr(fd, 'name', 'Kit name'), description: str(fd, 'description') }));
    return ok(undefined, 'Kit added.');
  });
}

export async function setKitActive(id: string, active: boolean): Promise<ActionResult> {
  return run(async ({ supabase }) => {
    check(await supabase.from('kits').update({ active }).eq('id', id));
    return ok();
  });
}

export async function loadDemo(): Promise<ActionResult> {
  return run(async ({ supabase }) => {
    const { count } = await supabase.from('homes').select('id', { count: 'exact', head: true }).eq('is_demo', true);
    if (count) return fail('Demo data is already loaded. Clear it first.');
    try {
      await loadDemoData(supabase);
    } catch (e) {
      await clearDemoData(supabase); // never leave half a demo behind
      throw e;
    }
    return ok('/', 'Demo data loaded.');
  });
}

export async function clearDemo(): Promise<ActionResult> {
  return run(async ({ supabase }) => {
    await clearDemoData(supabase);
    return ok(undefined, 'Demo data cleared. Your own records were not touched.');
  });
}

/** Upload or replace the business logo shown on invoices, agreements and compliance packs. */
export async function saveLogo(fd: FormData): Promise<ActionResult> {
  return run(async ({ supabase, user }) => {
    const file = fd.get('logo');
    if (!(file instanceof File) || file.size === 0) return fail('Choose a PNG or JPEG image.');
    if (file.size > 1024 * 1024) return fail('The logo must be under 1 MB.');
    const bytes = new Uint8Array(await file.arrayBuffer());
    if (!imageFormat(bytes)) return fail('The logo must be a PNG or JPEG image.');
    const { data: old } = await supabase.from('settings').select('logo_path').eq('owner_id', user.id).single();
    const path = await uploadDocument(supabase, user.id, 'logo', file);
    check(await supabase.from('settings').update({ logo_path: path }).eq('owner_id', user.id));
    if (old?.logo_path) await supabase.storage.from('documents').remove([old.logo_path]);
    return ok(undefined, 'Logo saved. It now appears on invoices, agreements and compliance packs.');
  });
}

export async function removeLogo(): Promise<ActionResult> {
  return run(async ({ supabase, user }) => {
    const { data: old } = await supabase.from('settings').select('logo_path').eq('owner_id', user.id).single();
    check(await supabase.from('settings').update({ logo_path: null }).eq('owner_id', user.id));
    if (old?.logo_path) await supabase.storage.from('documents').remove([old.logo_path]);
    return ok(undefined, 'Back to the built-in Normal Shoes logo.');
  });
}
