'use server';

import { fail, ok, type ActionResult } from '@/lib/actions';
import { bool, date, int, pence, reqDate, reqStr, str } from '@/lib/form';
import { uploadDocument } from '@/lib/files';
import { addPendingRecharges } from '@/lib/invoicing';
import { check, run } from '@/lib/safe-action';
import { todayLondon } from '@/lib/domain/dates';
import type { RechargeMode } from '@/lib/types';

export async function saveLicence(id: string | null, fd: FormData): Promise<ActionResult> {
  return run(async ({ supabase, user }) => {
    const home_id = reqStr(fd, 'home_id', 'Care home');
    const type = (str(fd, 'type') ?? 'PVSL') as 'PVSL' | 'MPLC' | 'other';
    const managed_by = str(fd, 'managed_by') === 'normal_shoes' ? 'normal_shoes' : 'home';
    const recharge = (managed_by === 'normal_shoes' ? str(fd, 'recharge') ?? 'none' : 'none') as RechargeMode;
    const row = {
      home_id,
      type,
      counts_as_pvsl: type === 'PVSL' ? true : bool(fd, 'counts_as_pvsl'),
      holder_name: reqStr(fd, 'holder_name', 'Licence holder'),
      licence_number: str(fd, 'licence_number'),
      start_date: reqDate(fd, 'start_date', 'Start date'),
      expiry_date: reqDate(fd, 'expiry_date', 'Expiry date'),
      group_size: int(fd, 'group_size'),
      band_label: str(fd, 'band_label'),
      cost_pence: pence(fd, 'cost'),
      copy_received_on: date(fd, 'copy_received_on'),
      managed_by,
      application_date: managed_by === 'normal_shoes' ? date(fd, 'application_date') : null,
      amount_paid_pence: managed_by === 'normal_shoes' ? pence(fd, 'amount_paid') : null,
      payment_reference: managed_by === 'normal_shoes' ? str(fd, 'payment_reference') : null,
      recharge,
      recharge_fee_pence: recharge === 'fixed_fee' ? pence(fd, 'recharge_fee') : null,
      notes: str(fd, 'notes'),
    };
    let licenceId = id;
    if (id) check(await supabase.from('licences').update(row).eq('id', id));
    else licenceId = check(await supabase.from('licences').insert(row).select('id').single()).id;
    const path = await uploadDocument(supabase, user.id, `licences/${licenceId}`, fd.get('copy'));
    if (path) {
      check(await supabase.from('licences').update({ copy_file_path: path, copy_received_on: row.copy_received_on ?? todayLondon() }).eq('id', licenceId as string));
    }
    // A recharge for a licence Normal Shoes paid for joins the home's open draft invoice, if there is one.
    const added = managed_by === 'normal_shoes' && recharge !== 'none' ? await addPendingRecharges(supabase, home_id) : 0;
    return ok(`/licences/${licenceId}`, added ? 'Saved. The recharge has been added to the open draft invoice.' : id ? 'Saved.' : undefined);
  });
}

export async function markCopyReceived(id: string): Promise<ActionResult> {
  return run(async ({ supabase }) => {
    check(await supabase.from('licences').update({ copy_received_on: todayLondon() }).eq('id', id));
    return ok();
  });
}

export async function deleteLicence(id: string, back: string): Promise<ActionResult> {
  return run(async ({ supabase }) => {
    check(await supabase.from('licences').delete().eq('id', id));
    return ok(back);
  });
}

export async function saveTariffBand(id: string | null, fd: FormData): Promise<ActionResult> {
  return run(async ({ supabase }) => {
    const min_size = int(fd, 'min_size');
    if (min_size == null) return fail('Minimum group size is required.');
    const row = {
      label: reqStr(fd, 'label', 'Label'),
      min_size,
      max_size: int(fd, 'max_size'),
      price_pence: pence(fd, 'price'),
      sort_order: min_size,
    };
    if (id) check(await supabase.from('licence_tariff').update(row).eq('id', id));
    else check(await supabase.from('licence_tariff').insert(row));
    return ok(undefined, 'Tariff saved.');
  });
}

export async function deleteTariffBand(id: string): Promise<ActionResult> {
  return run(async ({ supabase }) => {
    check(await supabase.from('licence_tariff').delete().eq('id', id));
    return ok();
  });
}
