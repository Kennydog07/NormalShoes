import { completeFollowUp, logActivity } from '@/app/(app)/homes/actions';
import { fmtDate, fmtDateTime, todayLondon } from '@/lib/domain/dates';
import type { Activity } from '@/lib/types';
import { ActionButton, DraftForm } from './draft-form';
import { Badge, Card, Empty } from './ui';

const typeLabel: Record<Activity['type'], string> = { call: 'Call', email: 'Email', visit: 'Visit', note: 'Note', stage_change: 'Stage' };

export function ActivityCard({ homeId, activities }: { homeId: string; activities: Activity[] }) {
  const today = todayLondon();
  return (
    <Card title="Activity">
      <DraftForm action={logActivity.bind(null, homeId)} draftKey={`activity:${homeId}`} resetOnSuccess submitLabel="Log">
        <div className="space-y-3">
          <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Type">
            {(['call', 'email', 'visit', 'note'] as const).map((t, i) => (
              <label key={t} className="cursor-pointer">
                <input type="radio" name="type" value={t} defaultChecked={i === 0} className="peer sr-only" />
                <span className="inline-flex min-h-11 items-center rounded-full border border-stone-300 px-4 text-sm peer-checked:border-brand-600 peer-checked:bg-brand-50 peer-checked:text-brand-700 peer-focus-visible:ring-2 md:min-h-9">{typeLabel[t]}</span>
              </label>
            ))}
          </div>
          <textarea name="summary" rows={2} placeholder="What happened?" className="input" aria-label="Summary" />
          <div className="flex flex-wrap items-end gap-3">
            <div>
              <label className="label" htmlFor={`fu-${homeId}`}>Follow up on</label>
              <input id={`fu-${homeId}`} type="date" name="follow_up_on" className="input" />
            </div>
            <label className="flex min-h-11 items-center gap-2 text-sm"><input type="checkbox" name="close_previous" defaultChecked className="h-5 w-5" /> Close earlier follow-ups</label>
          </div>
        </div>
      </DraftForm>
      <ul className="mt-5 divide-y divide-stone-100">
        {activities.length === 0 && <Empty>No activity yet.</Empty>}
        {activities.map((a) => {
          const due = a.follow_up_on && !a.follow_up_done;
          return (
            <li key={a.id} className="py-3 text-sm">
              <div className="flex flex-wrap items-center gap-2">
                <Badge tone={a.type === 'stage_change' ? 'purple' : 'grey'}>{typeLabel[a.type]}</Badge>
                <span className="text-stone-500">{fmtDateTime(a.occurred_at)}</span>
                {due && (
                  <Badge tone={a.follow_up_on! <= today ? 'red' : 'amber'}>Follow up {fmtDate(a.follow_up_on)}</Badge>
                )}
                {a.follow_up_on && a.follow_up_done && <span className="text-xs text-stone-400">follow-up {fmtDate(a.follow_up_on)} done</span>}
              </div>
              {a.summary && <p className="mt-1 whitespace-pre-line">{a.summary}</p>}
              {due && <div className="mt-2"><ActionButton action={completeFollowUp.bind(null, a.id)}>Mark follow-up done</ActionButton></div>}
            </li>
          );
        })}
      </ul>
    </Card>
  );
}
