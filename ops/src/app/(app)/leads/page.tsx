import Link from 'next/link';
import { Badge, Card, Empty, LinkButton, PageHeader } from '@/components/ui';
import { ActionButton } from '@/components/draft-form';
import { fmtDate, todayLondon } from '@/lib/domain/dates';
import { requireUser } from '@/lib/supabase/server';
import { LEAD_STAGES, stageLabel, type Activity, type Home, type Lead, type LeadStage } from '@/lib/types';
import { completeFollowUp } from '../homes/actions';
import { Kanban, type LeadCard } from './kanban';

export const metadata = { title: 'Leads' };

type Row = Lead & { homes: Home & { activities: Activity[] } };

export default async function LeadsPage({ searchParams }: { searchParams: Promise<{ stage?: string }> }) {
  const { stage } = await searchParams;
  const { supabase } = await requireUser();
  const today = todayLondon();
  const { data } = await supabase.from('leads')
    .select('*, homes(*, activities(id, follow_up_on, follow_up_done, summary, type, occurred_at))')
    .is('converted_at', null)
    .order('stage_changed_at', { ascending: false });
  const rows = (data ?? []) as Row[];

  const nextFollowUp = (r: Row) => r.homes.activities.filter((a) => a.follow_up_on && !a.follow_up_done)
    .sort((a, b) => a.follow_up_on!.localeCompare(b.follow_up_on!))[0];

  const due = rows.flatMap((r) => r.homes.activities.filter((a) => a.follow_up_on && !a.follow_up_done && a.follow_up_on <= today)
    .map((a) => ({ lead: r, activity: a })))
    .sort((a, b) => a.activity.follow_up_on!.localeCompare(b.activity.follow_up_on!));

  const cards: LeadCard[] = rows.map((r) => {
    const f = nextFollowUp(r);
    return {
      id: r.id, stage: r.stage, name: r.homes.name, town: r.homes.town, group: r.homes.group_name,
      followUp: f ? fmtDate(f.follow_up_on) : null, followUpDue: Boolean(f && f.follow_up_on! <= today), lostReason: r.lost_reason,
    };
  });

  const activeStage = LEAD_STAGES.some((s) => s.value === stage) ? (stage as LeadStage) : null;
  const listed = activeStage ? rows.filter((r) => r.stage === activeStage) : rows.filter((r) => r.stage !== 'lost');

  return (
    <>
      <PageHeader title="Leads" subtitle={`${rows.filter((r) => !['won', 'lost'].includes(r.stage)).length} open`}
        actions={<LinkButton href="/leads/new">+ New lead</LinkButton>} />

      <Card title={<>Follow-ups due today {due.length > 0 && <Badge tone="red">{due.length}</Badge>}</>} className="mb-5">
        {due.length === 0 ? <Empty>Nothing due. Nice.</Empty> : (
          <ul className="divide-y divide-stone-100">
            {due.map(({ lead, activity }) => (
              <li key={activity.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                <div className="min-w-0">
                  <Link href={`/leads/${lead.id}`} className="font-medium hover:underline">{lead.homes.name}</Link>
                  <span className="ml-2 text-xs text-stone-500">{stageLabel(lead.stage)}</span>
                  <p className={`text-sm ${activity.follow_up_on! < today ? 'text-red-700' : 'text-stone-600'}`}>
                    {activity.follow_up_on! < today ? `Overdue since ${fmtDate(activity.follow_up_on)}` : 'Today'}{activity.summary ? ` · ${activity.summary}` : ''}
                  </p>
                </div>
                <div className="flex gap-2">
                  {lead.homes.phone && <a href={`tel:${lead.homes.phone.replace(/\s/g, '')}`} className="inline-flex min-h-11 items-center rounded-lg border border-stone-300 px-4 text-sm font-semibold md:min-h-9">Call</a>}
                  <ActionButton action={completeFollowUp.bind(null, activity.id)}>Done</ActionButton>
                </div>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <div className="hidden lg:block"><Kanban leads={cards} /></div>

      <div className="lg:hidden">
        <nav className="-mx-4 mb-3 flex gap-2 overflow-x-auto px-4 pb-1" aria-label="Filter by stage">
          <Link href="/leads" className={`shrink-0 rounded-full border px-4 py-2 text-sm ${!activeStage ? 'border-brand-600 bg-brand-50 text-brand-700' : 'border-stone-300 bg-white'}`}>Open</Link>
          {LEAD_STAGES.map((s) => (
            <Link key={s.value} href={`/leads?stage=${s.value}`}
              className={`shrink-0 rounded-full border px-4 py-2 text-sm ${activeStage === s.value ? 'border-brand-600 bg-brand-50 text-brand-700' : 'border-stone-300 bg-white'}`}>
              {s.label} <span className="text-stone-400">{rows.filter((r) => r.stage === s.value).length}</span>
            </Link>
          ))}
        </nav>
        <ul className="card divide-y divide-stone-100">
          {listed.length === 0 && <li><Empty>No leads here.</Empty></li>}
          {listed.map((r) => {
            const f = nextFollowUp(r);
            return (
              <li key={r.id}>
                <Link href={`/leads/${r.id}`} className="flex items-center justify-between gap-3 px-4 py-3.5">
                  <div className="min-w-0">
                    <p className="truncate font-medium">{r.homes.name}</p>
                    <p className="text-xs text-stone-500">{[r.homes.town, f && `follow up ${fmtDate(f.follow_up_on)}`].filter(Boolean).join(' · ')}</p>
                  </div>
                  <Badge tone={r.stage === 'won' ? 'green' : r.stage === 'lost' ? 'red' : 'blue'}>{stageLabel(r.stage)}</Badge>
                </Link>
              </li>
            );
          })}
        </ul>
      </div>
    </>
  );
}
