import Link from 'next/link';
import { Badge, Card, Empty, LinkButton, PageHeader } from '@/components/ui';
import { fmtDate, todayLondon } from '@/lib/domain/dates';
import { riskAssessmentCovers, VENUE_STAGES } from '@/lib/domain/popups';
import { requireUser } from '@/lib/supabase/server';
import type { Venue } from '@/lib/types';
import { PopupTabs } from '../tabs';

export const metadata = { title: 'Venues' };

const stageTone = { idea: 'grey', contacted: 'blue', agreed: 'green', used: 'purple', dropped: 'grey' } as const;

export default async function VenuesPage({ searchParams }: { searchParams: Promise<{ dropped?: string }> }) {
  const { dropped } = await searchParams;
  const { supabase } = await requireUser();
  const today = todayLondon();
  const [{ data }, { data: ev }] = await Promise.all([
    supabase.from('venues').select('*').order('name'),
    supabase.from('events').select('venue_id, event_date').neq('status', 'cancelled'),
  ]);
  const all = (data ?? []) as Venue[];
  const venues = dropped ? all : all.filter((v) => v.stage !== 'dropped');
  const events = (ev ?? []) as { venue_id: string; event_date: string }[];
  const next = (id: string) => events.filter((e) => e.venue_id === id && e.event_date >= today).sort((a, b) => a.event_date.localeCompare(b.event_date))[0]?.event_date;
  const count = (id: string) => events.filter((e) => e.venue_id === id).length;

  return (
    <>
      <PageHeader title="Pop-up cinema" subtitle="Public screenings at hired venues. Separate from the care homes, which are never advertised."
        actions={<LinkButton href="/popups/venues/new">+ Venue</LinkButton>} />
      <PopupTabs active="venues" />
      <Card>
        {venues.length === 0 ? <Empty>No venues yet. Add the halls, pubs and gardens you might screen at.</Empty> : (
          <ul className="divide-y divide-stone-100">
            {venues.map((v) => (
              <li key={v.id}>
                <Link href={`/popups/venues/${v.id}`} className="flex flex-wrap items-center justify-between gap-2 py-3 hover:bg-stone-50">
                  <div className="min-w-0">
                    <p className="font-medium">{v.name}</p>
                    <p className="text-xs text-stone-500">{[v.town, v.capacity ? `${v.capacity} seats` : null, `${count(v.id)} screening${count(v.id) === 1 ? '' : 's'}`, next(v.id) ? `next ${fmtDate(next(v.id))}` : null].filter(Boolean).join(' · ')}</p>
                  </div>
                  <span className="flex flex-wrap gap-1">
                    {v.premises_licence_films ? <Badge tone="green">Licensed for films</Badge> : <Badge tone="amber">Needs a TEN</Badge>}
                    {!riskAssessmentCovers(v.risk_assessed_on, today) && <Badge tone="amber">Risk assessment due</Badge>}
                    <Badge tone={stageTone[v.stage]}>{VENUE_STAGES.find((s) => s.value === v.stage)?.label}</Badge>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </Card>
      <p className="mt-3 text-sm"><Link className="link" href={dropped ? '/popups/venues' : '/popups/venues?dropped=1'}>{dropped ? 'Hide' : 'Show'} dropped venues</Link></p>
    </>
  );
}
