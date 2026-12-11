import Link from 'next/link';
import { ActionButton, DraftForm } from '@/components/draft-form';
import { PatBadge } from '@/components/status';
import { Badge, Card, Empty, Field, PageHeader, Tabs } from '@/components/ui';
import { getSettings } from '@/lib/data';
import { fmtDate, todayLondon } from '@/lib/domain/dates';
import { equipmentCategoryLabel, unsafeForVisit } from '@/lib/domain/kit-compliance';
import { equipmentList, kitsInUseSoon } from '@/lib/kit';
import { requireUser } from '@/lib/supabase/server';
import type { Kit } from '@/lib/types';
import { addKit, setKitActive } from '../settings/actions';
import { recordPatSession, saveEquipment } from './actions';
import { EquipmentFields } from './equipment-fields';

export const metadata = { title: 'Equipment' };

export default async function EquipmentPage({ searchParams }: { searchParams: Promise<{ tab?: string; retired?: string }> }) {
  const sp = await searchParams;
  const { supabase } = await requireUser();
  const settings = await getSettings(supabase);
  const today = todayLondon();
  const [items, { data: k }, soon] = await Promise.all([
    equipmentList(supabase, today, settings.pat_interval_months),
    supabase.from('kits').select('*').order('name'),
    kitsInUseSoon(supabase, today),
  ]);
  const kits = (k ?? []) as Kit[];
  const live = items.filter((i) => i.status !== 'retired');
  const due = live.filter((i) => ['failed', 'overdue', 'never_tested', 'due_soon'].includes(i.pat.state));
  const TABS = [
    { key: 'list', label: 'Equipment' },
    { key: 'pat', label: <>PAT{due.length ? <> <Badge tone={due.some((d) => unsafeForVisit(d.pat)) ? 'red' : 'amber'}>{due.length}</Badge></> : null}</> },
    { key: 'kits', label: 'Kits' },
    { key: 'new', label: '+ Add' },
  ];
  const tab = TABS.some((t) => t.key === sp.tab) ? sp.tab! : 'list';

  return (
    <>
      <PageHeader title="Equipment" subtitle="What you take to visits, its PAT tests and which kit it’s in." />
      <Tabs active={tab} tabs={TABS.map((t) => ({ ...t, href: `/equipment?tab=${t.key}` }))} />
      {tab === 'list' && <List />}
      {tab === 'pat' && <Pat />}
      {tab === 'kits' && <Kits />}
      {tab === 'new' && (
        <Card title="Add equipment" className="max-w-2xl">
          <DraftForm action={saveEquipment.bind(null, null)} draftKey="equipment:new" submitLabel="Add equipment">
            <EquipmentFields kits={kits} patMonths={settings.pat_interval_months} />
          </DraftForm>
        </Card>
      )}
    </>
  );

  function List() {
    const shown = sp.retired ? items : live;
    const groups = [...kits.map((kit) => ({ key: kit.id, name: kit.name, active: kit.active })), { key: '', name: 'Not in a kit', active: true }]
      .map((g) => ({ ...g, items: shown.filter((i) => (i.kit_id ?? '') === g.key) })).filter((g) => g.items.length);
    return (
      <div className="space-y-4">
        {shown.length === 0 && <Card><Empty>No equipment yet. <Link className="underline" href="/equipment?tab=new">Add your projector, screen and speakers</Link>.</Empty></Card>}
        {groups.map((g) => (
          <section key={g.key} className="card overflow-x-auto">
            <h2 className="flex items-center gap-2 border-b border-stone-100 px-4 py-3 font-semibold">{g.name}{!g.active && <Badge>Retired kit</Badge>}{g.key && soon.has(g.key) && <Badge tone="blue">Booked in the next 14 days</Badge>}</h2>
            <table className="table">
              <thead><tr><th>Item</th><th className="hidden sm:table-cell">Category</th><th>PAT</th><th className="hidden sm:table-cell">Last test</th><th className="hidden sm:table-cell">Next due</th></tr></thead>
              <tbody>
                {g.items.map((i) => (
                  <tr key={i.id}>
                    <td><Link href={`/equipment/${i.id}`} className="font-medium hover:underline">{i.name}</Link>
                      <div className="text-xs text-stone-500">{[i.make, i.model].filter(Boolean).join(' ')}</div>
                      {i.is_demo && <Badge tone="purple">Demo</Badge>}</td>
                    <td className="hidden sm:table-cell">{equipmentCategoryLabel(i.category)}</td>
                    <td><PatBadge state={i.pat.state} daysLeft={i.pat.daysLeft} /></td>
                    <td className="hidden sm:table-cell">{i.pat.lastTest ? `${fmtDate(i.pat.lastTest.tested_on)} · ${i.pat.lastTest.result === 'pass' ? 'Pass' : 'Fail'}` : '—'}</td>
                    <td className="hidden sm:table-cell">{i.needs_pat ? fmtDate(i.pat.nextDue) : '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        ))}
        <Link href={sp.retired ? '/equipment' : '/equipment?retired=1'} className="inline-block text-sm text-stone-500 underline">{sp.retired ? 'Hide retired items' : 'Show retired items'}</Link>
      </div>
    );
  }

  function Pat() {
    const testable = live.filter((i) => i.needs_pat && i.pat.state !== 'failed');
    return (
      <div className="grid gap-5 lg:grid-cols-[1fr_24rem]">
        <Card title="Needs attention">
          {due.length === 0 ? <Empty>All PAT tests are in date.</Empty> : (
            <ul className="divide-y divide-stone-100">
              {due.sort((a, b) => (a.pat.daysLeft ?? -9999) - (b.pat.daysLeft ?? -9999)).map((i) => (
                <li key={i.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
                  <span><Link href={`/equipment/${i.id}`} className="font-medium hover:underline">{i.name}</Link>{i.kits ? <span className="text-stone-500"> · {i.kits.name}</span> : null}</span>
                  <span className="flex items-center gap-2"><PatBadge state={i.pat.state} daysLeft={i.pat.daysLeft} />{i.pat.nextDue && <span className="text-stone-500">{fmtDate(i.pat.nextDue)}</span>}</span>
                </li>
              ))}
            </ul>
          )}
        </Card>
        <Card title="Record a PAT session">
          {testable.length === 0 ? <Empty>No items that need PAT testing.</Empty> : (
            <DraftForm action={recordPatSession} draftKey="pat:session" resetOnSuccess submitLabel="Record passes">
              <p className="mb-3 text-sm text-stone-600">When the tester checks everything at once: tick what passed. Record a fail on the item’s own page.</p>
              <fieldset className="mb-3 space-y-1">
                <legend className="label">Items that passed</legend>
                {testable.map((i) => (
                  <label key={i.id} className="flex min-h-11 items-center gap-3 text-sm md:min-h-8">
                    <input type="checkbox" name="equipment_id" value={i.id} defaultChecked={i.pat.state !== 'ok'} className="h-5 w-5" />
                    {i.name}{i.kits ? <span className="text-stone-500">· {i.kits.name}</span> : null}
                  </label>
                ))}
              </fieldset>
              <div className="space-y-3">
                <Field label="Tested on" name="tested_on"><input id="tested_on" name="tested_on" type="date" max={today} defaultValue={today} className="input" required /></Field>
                <Field label="Tested by" name="tester"><input id="tester" name="tester" placeholder="Person or company" className="input" /></Field>
                <Field label="Certificate" name="certificate" hint="One photo or PDF for the whole session.">
                  <input id="certificate" name="certificate" type="file" accept="image/*,application/pdf" className="block w-full text-sm file:mr-3 file:min-h-11 file:rounded-lg file:border-0 file:bg-brand-50 file:px-4 file:font-semibold file:text-brand-700" />
                </Field>
              </div>
            </DraftForm>
          )}
        </Card>
      </div>
    );
  }

  function Kits() {
    return (
      <Card title="Kits" className="max-w-2xl">
        <p className="mb-3 text-sm text-stone-600">A kit is the set of equipment you take to a visit. Bookings say which kit is going, so a failed or overdue item in that kit shows on the booking.</p>
        <ul className="mb-4 divide-y divide-stone-100">
          {kits.map((kit) => {
            const n = live.filter((i) => i.kit_id === kit.id);
            const bad = n.filter((i) => unsafeForVisit(i.pat)).length;
            return (
              <li key={kit.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <span><span className="font-medium">{kit.name}</span> <span className="text-sm text-stone-500">· {n.length} item{n.length === 1 ? '' : 's'}</span>
                  {!kit.active && <> <Badge>Retired</Badge></>}{bad > 0 && <> <Badge tone="red">{bad} not safe to use</Badge></>}
                  {kit.description && <span className="block text-xs text-stone-500">{kit.description}</span>}</span>
                <ActionButton action={setKitActive.bind(null, kit.id, !kit.active)}>{kit.active ? 'Retire' : 'Reactivate'}</ActionButton>
              </li>
            );
          })}
        </ul>
        <DraftForm action={addKit} resetOnSuccess submitLabel="Add kit" className="grid gap-3 sm:grid-cols-[1fr_2fr]">
          <input name="name" required placeholder="Kit name" className="input" aria-label="Kit name" />
          <input name="description" placeholder="What’s in it (optional)" className="input" aria-label="Kit description" />
        </DraftForm>
      </Card>
    );
  }
}
