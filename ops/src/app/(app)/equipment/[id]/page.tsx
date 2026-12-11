import { notFound } from 'next/navigation';
import { ActionButton, DraftForm } from '@/components/draft-form';
import { PatBadge } from '@/components/status';
import { Alert, Card, Empty, PageHeader } from '@/components/ui';
import { getSettings } from '@/lib/data';
import { fmtDate, todayLondon } from '@/lib/domain/dates';
import { equipmentCategoryLabel, patStatus } from '@/lib/domain/kit-compliance';
import { fmtMoney } from '@/lib/domain/money';
import { requireUser } from '@/lib/supabase/server';
import type { Equipment, Kit, PatTest } from '@/lib/types';
import { deleteEquipment, deletePatTest, recordPatTest, recordPurchaseExpense, saveEquipment, setEquipmentStatus } from '../actions';
import { EquipmentFields, PatTestFields } from '../equipment-fields';

export const metadata = { title: 'Equipment' };

export default async function EquipmentItemPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { supabase } = await requireUser();
  const settings = await getSettings(supabase);
  const today = todayLondon();
  const [{ data: e }, { data: k }, { data: exp }] = await Promise.all([
    supabase.from('equipment').select('*, pat_tests(*)').eq('id', id).maybeSingle<Equipment & { pat_tests: PatTest[] }>(),
    supabase.from('kits').select('*').order('name'),
    supabase.from('expenses').select('id').eq('equipment_id', id).maybeSingle(),
  ]);
  if (!e) notFound();
  const tests = [...e.pat_tests].sort((a, b) => b.tested_on.localeCompare(a.tested_on));
  const pat = patStatus(e, tests, today, settings.pat_interval_months);
  const kits = (k ?? []) as Kit[];
  const kitName = kits.find((x) => x.id === e.kit_id)?.name;

  return (
    <>
      <PageHeader back={{ href: '/equipment', label: 'Equipment' }}
        title={<span className="flex flex-wrap items-center gap-2">{e.name} <PatBadge state={pat.state} daysLeft={pat.daysLeft} /></span>}
        subtitle={[equipmentCategoryLabel(e.category), kitName, e.serial_number && `S/N ${e.serial_number}`].filter(Boolean).join(' · ')} />
      {pat.state === 'failed' && <div className="mb-4"><Alert tone="red" title="Don’t use this until it’s repaired">It failed its last PAT test{tests[0]?.notes ? `: ${tests[0].notes}` : ''}. Record a pass after the repair to put it back in service.</Alert></div>}
      {pat.state === 'overdue' && <div className="mb-4"><Alert tone="red" title="PAT test overdue">It was due {fmtDate(pat.nextDue)}.</Alert></div>}
      <div className="grid gap-5 lg:grid-cols-[1fr_22rem]">
        <div className="space-y-5">
          <Card title="PAT history">
            {tests.length === 0 ? <Empty>{e.needs_pat ? 'No tests recorded yet.' : 'This item doesn’t need PAT testing.'}</Empty> : (
              <ul className="divide-y divide-stone-100">
                {tests.map((t) => (
                  <li key={t.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
                    <span><span className={`font-semibold ${t.result === 'pass' ? 'text-emerald-700' : 'text-red-700'}`}>{t.result === 'pass' ? 'Pass' : 'Fail'}</span> · {fmtDate(t.tested_on)}{t.tester ? ` · ${t.tester}` : ''}{t.notes ? <span className="block text-stone-500">{t.notes}</span> : null}</span>
                    <span className="flex items-center gap-2">
                      {t.certificate_path && <a className="underline" target="_blank" rel="noopener" href={`/files?path=${encodeURIComponent(t.certificate_path)}`}>Certificate</a>}
                      <ActionButton action={deletePatTest.bind(null, t.id)} variant="danger" confirm="Delete this test record?">Delete</ActionButton>
                    </span>
                  </li>
                ))}
              </ul>
            )}
            {pat.nextDue && e.needs_pat && <p className="mt-3 text-sm text-stone-600">Next test due {fmtDate(pat.nextDue)} (every {e.pat_interval_months ?? settings.pat_interval_months} months).</p>}
          </Card>
          <Card title="Details">
            <DraftForm action={saveEquipment.bind(null, e.id)} draftKey={`equipment:${e.id}`}>
              <EquipmentFields e={e} kits={kits} patMonths={settings.pat_interval_months} />
            </DraftForm>
          </Card>
        </div>
        <div className="space-y-5">
          {e.status !== 'retired' && e.needs_pat && (
            <Card title="Record a PAT test">
              <DraftForm action={recordPatTest.bind(null, e.id)} draftKey={`pat:${e.id}`} resetOnSuccess submitLabel="Save test">
                <PatTestFields today={today} />
              </DraftForm>
            </Card>
          )}
          <Card title="More">
            <div className="flex flex-col items-start gap-3">
              {e.cost_pence ? (exp ? <p className="text-sm text-stone-600">The {fmtMoney(e.cost_pence)} purchase is in your expenses.</p>
                : <ActionButton action={recordPurchaseExpense.bind(null, e.id)}>Add {fmtMoney(e.cost_pence)} purchase to expenses</ActionButton>) : null}
              {e.status === 'retired'
                ? <><p className="text-sm text-stone-600">Retired {fmtDate(e.retired_on)}.</p><ActionButton action={setEquipmentStatus.bind(null, e.id, 'in_service')}>Put back in service</ActionButton></>
                : <ActionButton action={setEquipmentStatus.bind(null, e.id, 'retired')} confirm="Retire this item? Its PAT history is kept.">Retire</ActionButton>}
              <ActionButton action={deleteEquipment.bind(null, e.id)} variant="danger" confirm="Delete this item and its PAT history? Retiring keeps the history.">Delete</ActionButton>
            </div>
          </Card>
        </div>
      </div>
    </>
  );
}
