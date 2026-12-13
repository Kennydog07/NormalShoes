'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useOptimistic, useState, useTransition } from 'react';
import { RouteBadge } from '@/components/status';
import type { ContactRoute } from '@/lib/domain/lead-import';
import { LEAD_STAGES, type LeadStage } from '@/lib/types';
import { setLeadStage } from './actions';

export interface LeadCard {
  id: string;
  stage: LeadStage;
  name: string;
  town: string | null;
  group: string | null;
  followUp: string | null; // DD/MM/YYYY
  followUpDue: boolean;
  lostReason: string | null;
  route: ContactRoute;
}

async function move(id: string, stage: LeadStage) {
  let reason: string | null = null;
  if (stage === 'lost') {
    reason = window.prompt('Why was this lead lost?');
    if (!reason) return null;
  }
  return setLeadStage(id, stage, reason);
}

/** Desktop pipeline. Drag cards between columns, or use the stage menu on each card. */
export function Kanban({ leads }: { leads: LeadCard[] }) {
  const router = useRouter();
  const [, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [over, setOver] = useState<LeadStage | null>(null);
  const [optimistic, apply] = useOptimistic(leads, (state, { id, stage }: { id: string; stage: LeadStage }) =>
    state.map((l) => (l.id === id ? { ...l, stage } : l)));

  function change(id: string, stage: LeadStage) {
    setError(null);
    start(async () => {
      if (stage !== 'lost') apply({ id, stage });
      try {
        const res = await move(id, stage);
        if (res && !res.ok) setError(res.error);
      } catch {
        setError('Could not reach the server.');
      }
      router.refresh();
    });
  }

  return (
    <div>
      {error && <p role="alert" className="mb-3 text-sm text-red-700">{error}</p>}
      <div className="grid grid-cols-6 gap-3">
        {LEAD_STAGES.map((s) => {
          const items = optimistic.filter((l) => l.stage === s.value);
          return (
            <section key={s.value} aria-label={s.label}
              onDragOver={(e) => { e.preventDefault(); setOver(s.value); }}
              onDragLeave={() => setOver(null)}
              onDrop={(e) => { e.preventDefault(); setOver(null); const id = e.dataTransfer.getData('text/plain'); if (id) change(id, s.value); }}
              className={`min-h-64 rounded-xl p-2 ${over === s.value ? 'bg-brand-100' : 'bg-stone-100'}`}>
              <h2 className="mb-2 flex justify-between px-1 text-xs font-semibold uppercase tracking-wide text-stone-600">
                {s.label}<span>{items.length}</span>
              </h2>
              <ul className="space-y-2">
                {items.map((l) => (
                  <li key={l.id} draggable onDragStart={(e) => e.dataTransfer.setData('text/plain', l.id)}
                    className={`cursor-grab rounded-lg border bg-white p-2.5 text-sm shadow-sm active:cursor-grabbing ${l.route === 'phone_only' ? 'border-red-300 border-l-4 border-l-red-500' : 'border-stone-200'}`}>
                    <Link href={`/leads/${l.id}`} className="font-medium hover:underline">{l.name}</Link>
                    {l.route !== 'any' && <div className="mt-0.5"><RouteBadge route={l.route} /></div>}
                    <p className="text-xs text-stone-500">{[l.town, l.group].filter(Boolean).join(' · ')}</p>
                    {l.followUp && <p className={`mt-1 text-xs ${l.followUpDue ? 'font-semibold text-red-700' : 'text-stone-500'}`}>Follow up {l.followUp}</p>}
                    {l.lostReason && <p className="mt-1 text-xs text-stone-500">{l.lostReason}</p>}
                    <select aria-label={`Move ${l.name}`} value={l.stage} onChange={(e) => change(l.id, e.target.value as LeadStage)}
                      className="mt-2 w-full rounded border border-stone-200 bg-stone-50 px-1 py-1 text-xs">
                      {LEAD_STAGES.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                    </select>
                  </li>
                ))}
              </ul>
            </section>
          );
        })}
      </div>
    </div>
  );
}
