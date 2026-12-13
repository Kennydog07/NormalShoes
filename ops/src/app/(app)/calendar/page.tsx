import Link from 'next/link';
import { BookingBadge } from '@/components/status';
import { Badge, Empty, LinkButton, PageHeader } from '@/components/ui';
import {
  addDays, addMonths, endOfMonth, fmtDate, fmtDateLong, fmtMonth, fmtTime, isISODate, parts, startOfMonth, startOfWeek, todayLondon, weekdayShort,
} from '@/lib/domain/dates';
import { eventTitle } from '@/lib/popups';
import { requireUser } from '@/lib/supabase/server';
import type { Booking, Film, Home, PopEvent, Venue } from '@/lib/types';

export const metadata = { title: 'Calendar' };

type Row = Booking & { homes: Pick<Home, 'name' | 'town'> };
type EventRow = PopEvent & { venues: Pick<Venue, 'name' | 'town'>; films: Pick<Film, 'title'> | null };

/** One diary entry: a care-home booking or a pop-up screening. */
type Entry = { id: string; date: string; start: string; end: string; href: string; name: string; town: string | null; label: string; cancelled: boolean; chip: string; badge: React.ReactNode };

const eventChip: Record<PopEvent['status'], string> = {
  draft: 'border-violet-300 bg-white text-violet-900 border-dashed',
  confirmed: 'border-violet-300 bg-violet-50 text-violet-900',
  on_sale: 'border-violet-400 bg-violet-100 text-violet-950',
  done: 'border-violet-200 bg-violet-50/60 text-violet-800',
  cancelled: 'border-stone-200 bg-stone-50 text-stone-400 line-through',
};
const eventStatusLabel: Record<PopEvent['status'], string> = { draft: 'Draft', confirmed: 'Confirmed', on_sale: 'On sale', done: 'Done', cancelled: 'Cancelled' };

const chip: Record<Booking['status'], string> = {
  provisional: 'border-amber-300 bg-amber-50 text-amber-900',
  confirmed: 'border-emerald-300 bg-emerald-50 text-emerald-900',
  completed: 'border-sky-200 bg-sky-50 text-sky-900',
  cancelled: 'border-stone-200 bg-stone-50 text-stone-400 line-through',
};

export default async function CalendarPage({ searchParams }: { searchParams: Promise<{ view?: string; d?: string; cancelled?: string }> }) {
  const sp = await searchParams;
  const view = sp.view === 'week' ? 'week' : 'month';
  const today = todayLondon();
  const anchor = isISODate(sp.d) ? sp.d : today;
  const showCancelled = sp.cancelled === '1';

  const monthStart = startOfMonth(anchor);
  const gridStart = view === 'month' ? startOfWeek(monthStart) : startOfWeek(anchor);
  const gridEnd = view === 'month' ? addDays(startOfWeek(endOfMonth(anchor)), 6) : addDays(gridStart, 6);
  const agendaEnd = addDays(startOfWeek(today), 13); // this week + next week on mobile
  const from = gridStart < today ? gridStart : today;
  const to = gridEnd > agendaEnd ? gridEnd : agendaEnd;

  const { supabase } = await requireUser();
  const [{ data }, { data: ev }] = await Promise.all([
    supabase.from('bookings').select('*, homes(name, town)')
      .gte('booking_date', from).lte('booking_date', to).order('booking_date').order('arrival_time'),
    supabase.from('events').select('*, venues(name, town), films(title)')
      .gte('event_date', from).lte('event_date', to),
  ]);
  const entries: Entry[] = [
    ...((data ?? []) as Row[]).map((b) => ({
      id: b.id, date: b.booking_date, start: b.arrival_time, end: b.end_time, href: `/bookings/${b.id}`, name: b.homes.name, town: b.homes.town,
      label: b.type === 'taster' ? 'Free taster' : 'Paid', cancelled: b.status === 'cancelled', chip: chip[b.status], badge: <BookingBadge status={b.status} />,
    })),
    ...((ev ?? []) as EventRow[]).map((e) => ({
      id: e.id, date: e.event_date, start: e.arrival_time, end: e.end_time, href: `/popups/${e.id}`, name: `★ ${eventTitle(e)}`, town: e.venues.name,
      label: 'Pop-up', cancelled: e.status === 'cancelled', chip: eventChip[e.status], badge: <Badge tone="purple">{eventStatusLabel[e.status]}</Badge>,
    })),
  ].sort((a, b) => a.date.localeCompare(b.date) || a.start.localeCompare(b.start));
  const bookings = showCancelled ? entries : entries.filter((b) => !b.cancelled);
  const byDay = (d: string) => bookings.filter((b) => b.date === d);

  const days: string[] = [];
  for (let d = gridStart; d <= gridEnd; d = addDays(d, 1)) days.push(d);
  const prev = view === 'month' ? addMonths(monthStart, -1) : addDays(anchor, -7);
  const next = view === 'month' ? addMonths(monthStart, 1) : addDays(anchor, 7);
  const q = (o: Record<string, string>) => `/calendar?${new URLSearchParams({ view, d: anchor, ...(showCancelled ? { cancelled: '1' } : {}), ...o })}`;

  const agendaDays: string[] = [];
  for (let d = today; d <= agendaEnd; d = addDays(d, 1)) agendaDays.push(d);

  return (
    <>
      <PageHeader title="Calendar" actions={<LinkButton href="/bookings/new">+ Booking</LinkButton>} />

      {/* Mobile: agenda for today, this week and next */}
      <div className="space-y-4 md:hidden">
        {agendaDays.filter((d) => d === today || byDay(d).length > 0).map((d) => (
          <section key={d}>
            <h2 className={`mb-2 text-sm font-semibold ${d === today ? 'text-brand-700' : 'text-stone-600'}`}>{d === today ? 'Today · ' : ''}{fmtDateLong(d)}</h2>
            {byDay(d).length === 0 ? <div className="card"><Empty>No visits today.</Empty></div> : (
              <ul className="space-y-2">
                {byDay(d).map((b) => (
                  <li key={b.id}>
                    <Link href={b.href} className="card flex items-center justify-between gap-3 px-4 py-3.5">
                      <div className="min-w-0">
                        <p className="font-medium">{fmtTime(b.start)} · {b.name}</p>
                        <p className="text-xs text-stone-500">{b.town} · {b.label}</p>
                      </div>
                      {b.badge}
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </section>
        ))}
        <p className="text-center text-xs text-stone-500">Showing to {fmtDate(agendaEnd)}. Use a larger screen for the month view.</p>
      </div>

      {/* Desktop: month / week grid */}
      <div className="hidden md:block">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Link href={q({ d: prev })} className="rounded-lg border border-stone-300 bg-white px-3 py-1.5 text-sm" aria-label="Previous">←</Link>
            <Link href={q({ d: today })} className="rounded-lg border border-stone-300 bg-white px-3 py-1.5 text-sm">Today</Link>
            <Link href={q({ d: next })} className="rounded-lg border border-stone-300 bg-white px-3 py-1.5 text-sm" aria-label="Next">→</Link>
            <h2 className="ml-2 text-lg font-semibold">{view === 'month' ? fmtMonth(anchor) : `Week of ${fmtDate(gridStart)}`}</h2>
          </div>
          <div className="flex items-center gap-3 text-sm">
            <Link href={q({ cancelled: showCancelled ? '0' : '1' })} className="text-stone-500 hover:text-ink">{showCancelled ? 'Hide' : 'Show'} cancelled</Link>
            <div className="flex overflow-hidden rounded-lg border border-stone-300">
              {(['month', 'week'] as const).map((v) => (
                <Link key={v} href={q({ view: v })} className={`px-3 py-1.5 capitalize ${view === v ? 'bg-brand-600 text-white' : 'bg-white'}`}>{v}</Link>
              ))}
            </div>
          </div>
        </div>
        <div className="grid grid-cols-7 overflow-hidden rounded-xl border border-stone-200 bg-stone-200 gap-px">
          {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((d) => <div key={d} className="bg-stone-50 px-2 py-1.5 text-xs font-semibold text-stone-500">{d}</div>)}
          {days.map((d) => {
            const inMonth = view === 'week' || parts(d).m === parts(anchor).m;
            return (
              <div key={d} className={`group relative bg-white p-1.5 ${view === 'week' ? 'min-h-64' : 'min-h-28'} ${inMonth ? '' : 'bg-stone-50/80'}`}>
                <div className="flex items-center justify-between">
                  <span className={`inline-flex h-6 min-w-6 items-center justify-center rounded-full px-1 text-xs ${d === today ? 'bg-brand-600 font-bold text-white' : inMonth ? 'text-stone-700' : 'text-stone-400'}`}>
                    {view === 'week' ? `${weekdayShort(d)} ${parts(d).d}` : parts(d).d}
                  </span>
                  <Link href={`/bookings/new?date=${d}`} className="text-xs text-stone-400 opacity-0 hover:text-brand-700 group-hover:opacity-100 focus:opacity-100" aria-label={`New booking on ${fmtDate(d)}`}>+</Link>
                </div>
                <ul className="mt-1 space-y-1">
                  {byDay(d).map((b) => (
                    <li key={b.id}>
                      <Link href={b.href} className={`block truncate rounded border px-1.5 py-0.5 text-xs ${b.chip}`} title={`${b.name}${b.label === 'Pop-up' ? ` at ${b.town}` : ''} ${fmtTime(b.start)}–${fmtTime(b.end)}`}>
                        {fmtTime(b.start)} {b.name}{b.label === 'Free taster' ? ' (taster)' : ''}
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            );
          })}
        </div>
        <p className="mt-2 flex gap-4 text-xs text-stone-500">
          <span><span className="mr-1 inline-block h-2 w-2 rounded-full bg-amber-400" />Provisional</span>
          <span><span className="mr-1 inline-block h-2 w-2 rounded-full bg-emerald-500" />Confirmed</span>
          <span><span className="mr-1 inline-block h-2 w-2 rounded-full bg-sky-400" />Completed</span>
          <span><span className="mr-1 inline-block h-2 w-2 rounded-full bg-violet-500" />★ Pop-up screening</span>
        </p>
      </div>
    </>
  );
}
