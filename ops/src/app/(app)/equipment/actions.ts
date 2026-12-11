'use server';

import { ok, type ActionResult } from '@/lib/actions';
import { todayLondon } from '@/lib/domain/dates';
import { EQUIPMENT_CATEGORIES } from '@/lib/domain/kit-compliance';
import { uploadDocument } from '@/lib/files';
import { FormError, bool, date, int, pence, reqDate, reqStr, str } from '@/lib/form';
import { check, run } from '@/lib/safe-action';
import type { Equipment, PatTest } from '@/lib/types';

function equipmentRow(fd: FormData) {
  const category = str(fd, 'category') ?? 'other';
  if (!EQUIPMENT_CATEGORIES.some((c) => c.value === category)) throw new FormError('Pick a category.');
  const interval = int(fd, 'pat_interval_months');
  if (interval != null && (interval < 1 || interval > 60)) throw new FormError('The PAT interval is between 1 and 60 months.');
  return {
    name: reqStr(fd, 'name', 'Name'), category, kit_id: str(fd, 'kit_id'),
    make: str(fd, 'make'), model: str(fd, 'model'), serial_number: str(fd, 'serial_number'),
    purchased_on: date(fd, 'purchased_on'), cost_pence: pence(fd, 'cost'), supplier: str(fd, 'supplier'),
    warranty_until: date(fd, 'warranty_until'), needs_pat: bool(fd, 'needs_pat'), pat_interval_months: interval, notes: str(fd, 'notes'),
  };
}

export async function saveEquipment(id: string | null, fd: FormData): Promise<ActionResult> {
  return run(async ({ supabase }) => {
    const row = equipmentRow(fd);
    if (id) {
      check(await supabase.from('equipment').update(row).eq('id', id));
      return ok(undefined, 'Saved.');
    }
    const made = check(await supabase.from('equipment').insert(row).select('id').single());
    return ok(`/equipment/${made.id}`);
  });
}

export async function setEquipmentStatus(id: string, status: 'in_service' | 'retired'): Promise<ActionResult> {
  return run(async ({ supabase }) => {
    check(await supabase.from('equipment').update({ status, retired_on: status === 'retired' ? todayLondon() : null }).eq('id', id));
    return ok();
  });
}

export async function deleteEquipment(id: string): Promise<ActionResult> {
  return run(async ({ supabase }) => {
    const { data: tests } = await supabase.from('pat_tests').select('certificate_path').eq('equipment_id', id);
    check(await supabase.from('equipment').delete().eq('id', id));
    const files = (tests ?? []).map((t) => t.certificate_path as string | null).filter((x): x is string => Boolean(x));
    if (files.length) await supabase.storage.from('documents').remove([...new Set(files)]);
    return ok('/equipment');
  });
}

function testRow(fd: FormData) {
  const result = str(fd, 'result') === 'fail' ? 'fail' : 'pass';
  const tested_on = reqDate(fd, 'tested_on', 'Test date');
  if (tested_on > todayLondon()) throw new FormError('The test date can’t be in the future.');
  const notes = str(fd, 'notes');
  if (result === 'fail' && !notes) throw new FormError('Say what failed.');
  return { tested_on, result, tester: str(fd, 'tester'), notes };
}

export async function recordPatTest(equipmentId: string, fd: FormData): Promise<ActionResult> {
  return run(async ({ supabase, user }) => {
    const row = testRow(fd);
    const certificate_path = await uploadDocument(supabase, user.id, `pat/${equipmentId}`, fd.get('certificate'));
    check(await supabase.from('pat_tests').insert({ ...row, equipment_id: equipmentId, certificate_path }));
    return ok(undefined, row.result === 'pass' ? 'Pass recorded.' : 'Fail recorded. The item is marked for repair.');
  });
}

/** A PAT session: the same date, tester and certificate for several items that all passed. */
export async function recordPatSession(fd: FormData): Promise<ActionResult> {
  return run(async ({ supabase, user }) => {
    const ids = fd.getAll('equipment_id').map(String).filter(Boolean);
    if (!ids.length) throw new FormError('Tick the items that were tested.');
    const tested_on = reqDate(fd, 'tested_on', 'Test date');
    if (tested_on > todayLondon()) throw new FormError('The test date can’t be in the future.');
    const certificate_path = await uploadDocument(supabase, user.id, 'pat/sessions', fd.get('certificate'));
    check(await supabase.from('pat_tests').insert(ids.map((equipment_id) => ({ equipment_id, tested_on, result: 'pass', tester: str(fd, 'tester'), certificate_path })), { defaultToNull: false }));
    return ok(undefined, `Pass recorded for ${ids.length} item${ids.length === 1 ? '' : 's'}.`);
  });
}

export async function deletePatTest(id: string): Promise<ActionResult> {
  return run(async ({ supabase }) => {
    const t = check(await supabase.from('pat_tests').select('*').eq('id', id).single<PatTest>());
    check(await supabase.from('pat_tests').delete().eq('id', id));
    // A session certificate is shared, so only remove the file when nothing else uses it.
    if (t.certificate_path) {
      const { count } = await supabase.from('pat_tests').select('id', { count: 'exact', head: true }).eq('certificate_path', t.certificate_path);
      if (!count) await supabase.storage.from('documents').remove([t.certificate_path]);
    }
    return ok();
  });
}

export async function recordPurchaseExpense(id: string): Promise<ActionResult> {
  return run(async ({ supabase }) => {
    const e = check(await supabase.from('equipment').select('*').eq('id', id).single<Equipment>());
    if (!e.cost_pence) throw new FormError('Enter what it cost first.');
    check(await supabase.from('expenses').insert({
      spent_on: e.purchased_on ?? todayLondon(), category: 'equipment', description: [e.name, e.make && !e.name.toLowerCase().includes(e.make.toLowerCase()) ? e.make : null, e.model].filter(Boolean).join(' '),
      supplier: e.supplier, amount_pence: e.cost_pence, equipment_id: e.id, method: 'card', is_demo: e.is_demo,
    }));
    return ok(undefined, 'Added to expenses.');
  });
}
