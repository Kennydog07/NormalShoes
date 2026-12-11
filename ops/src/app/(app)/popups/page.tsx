import Link from 'next/link';
import { Card, Empty, LinkButton, PageHeader } from '@/components/ui';
import { fmtDate, fmtTime, todayLondon } from '@/lib/domain/dates';
import { tenTiming } from '@/lib/domain/popups';
import { eventsBetween, eventTitle } from '@/lib/popups';
import { requireUser } from '@/lib/supabase/server';
import { EventBadge } from './event-badge';
import { PopupTabs } from './tabs';

export const metadata = { title: 'Pop-up cinema' };

export default async function PopupsPage({ searchParams }: { searchParams: Promise<{ past?: string }> }) {
  const { past } = await searchParams;
  const { supabase } = await requireUser();
  const today = todayLondon();
  const showPast = past === '1';
  const events = await eventsBetween(supabase, showPast ? null : today, showPast ? today : null, { includeCancelled: showPast });
  const list = showPast ? [...events].reverse().filter((e) => e.event_date < today || e.status === 'done' || e.status === 'cancelled') : events;
  const { count: venueCount } = await supabase.from('venues').select('id', { count: 'exact', head: true });

  return (
    <>
      <PageHeader title="Pop-up cinema" subtitle="Public screenings at hired venues. Separate from the care homes, which are never advertised."
        actions={<LinkButton href="/popups/new">+ Screening</LinkButton>} />
      <PopupTabs active="events" />
      <div className="mb-3 flex gap-3 text-sm">
        <Link href="/popups" aria-current={!showPast ? 'page' : undefined} className={!showPast ? 'font-semibold text-brand-700' : 'text-stone-500'}>Coming up</Link>
        <Link href="/popups?past=1" aria-current={showPast ? 'page' : undefined} className={showPast ? 'font-semibold text-brand-700' : 'text-stone-500'}>Past and cancelled</Link>
      </div>
      <Card>
        {list.length === 0 ? (
          <Empty>{showPast ? 'No past screenings.' : venueCount ? 'No screenings coming up.' : <>Start by adding a <Link className="link" href="/popups/venues/new">venue</Link>.</>}</Empty>
        ) : (
          <ul className="divide-y divide-stone-100">
            {list.map((e) => {
              const ten = tenTiming(e, today);
              const tenWarn = e.status === 'draft' && (ten.state === 'late_only' || ten.state === 'too_late' || (ten.state === 'to_send' && ten.daysLeft <= 7));
              return (
                <li key={e.id}>
                  <Link href={`/popups/${e.id}`} className="flex flex-wrap items-center justify-between gap-2 py-3 hover:bg-stone-50">
                    <div className="min-w-0">
                      <p className="font-medium">{fmtDate(e.event_date)} · {eventTitle(e)}</p>
                      <p className="text-xs text-stone-500">{e.venues.name}{e.venues.town ? `, ${e.venues.town}` : ''} · {e.start_time ? `film ${fmtTime(e.start_time)}` : `from ${fmtTime(e.arrival_time)}`} · {e.kind === 'ticketed' ? 'Ticketed' : 'Hired'}</p>
                      {e.status === 'draft' && e.blockers.length > 0 && <p className="text-xs text-amber-800">{e.blockers.length} to do before confirming</p>}
                      {tenWarn && <p className="text-xs font-semibold text-red-700">{ten.state === 'to_send' ? `Give the TEN by ${fmtDate(ten.deadline)}` : ten.state === 'late_only' ? 'Too late for a standard TEN' : 'Too late for a TEN'}</p>}
                      {(e.status === 'confirmed' || e.status === 'on_sale') && e.blockers.length > 0 && <p className="text-xs font-semibold text-red-700">Checklist has lapsed</p>}
                    </div>
                    <EventBadge status={e.status} />
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </Card>
    </>
  );
}
