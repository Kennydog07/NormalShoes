import Link from 'next/link';
import { ActionButton } from '@/components/draft-form';
import { BookingBadge } from '@/components/status';
import { Badge, Card, Empty, LinkButton } from '@/components/ui';
import { getAlerts } from '@/lib/alerts';
import { getSettings } from '@/lib/data';
import { addDays, fmtDate, fmtDateLong, fmtTime, startOfWeek, todayLondon } from '@/lib/domain/dates';
import { requireUser } from '@/lib/supabase/server';
import { LEAD_STAGES, mapsUrl, type Activity, type Booking, type Client, type Home, type Lead } from '@/lib/types';
import { completeFollowUp } from './homes/actions';

export const metadata = { title: 'Today' };

type BookingRow = Booking & { homes: Home; visits: { id: string }[] | { id: string } | null };

export default async function Dashboard() {
  const { supabase } = await requireUser();
  const settings = await getSettings(supabase);
  const today = todayLondon();
  const weekStart = startOfWeek(today);
  const [{ data: bk }, { data: fu }, { data: leads }, alerts] = await Promise.all([
    supabase.from('bookings').select('*, homes(*), visits(id)').gte('booking_date', weekStart).lte('booking_date', addDays(weekStart, 6))
      .neq('status', 'cancelled').order('booking_date').order('arrival_time'),
    supabase.from('activities').select('*, homes(id, name, phone, leads(id), clients(id))').eq('follow_up_done', false).lte('follow_up_on', today).order('follow_up_on'),
    supabase.from('leads').select('stage').is('converted_at', null),
    getAlerts(supabase, settings),
  ]);
  const week = (bk ?? []) as BookingRow[];
  const todays = week.filter((b) => b.booking_date === today);
  const logged = (b: BookingRow) => (Array.isArray(b.visits) ? b.visits.length > 0 : Boolean(b.visits));
  const followUps = (fu ?? []) as (Activity & { homes: Pick<Home, 'id' | 'name' | 'phone'> & { leads: Pick<Lead, 'id'>[] | Pick<Lead, 'id'> | null; clients: Pick<Client, 'id'>[] | Pick<Client, 'id'> | null } })[];
  const first = <T,>(x: T[] | T | null): T | null => (Array.isArray(x) ? x[0] ?? null : x);
  const homeHref = (h: (typeof followUps)[number]['homes']) => {
    const c = first(h.clients); const l = first(h.leads);
    return c ? `/clients/${c.id}` : l ? `/leads/${l.id}` : '/leads';
  };
  const urgent = alerts.filter((a) => a.severity !== 'info');

  return (
    <>
      <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-sm text-stone-500">{fmtDateLong(today)}</p>
          <h1 className="text-2xl font-bold tracking-tight">Today</h1>
        </div>
        <div className="flex gap-2">
          <LinkButton href="/expenses" variant="secondary">+ Expense</LinkButton>
          <span className="hidden gap-2 md:flex">
          <LinkButton href="/leads/new" variant="secondary">+ Lead</LinkButton>
          <LinkButton href="/bookings/new">+ Booking</LinkButton>
          </span>
        </div>
      </div>

      <div className="grid gap-5 lg:grid-cols-3">
        <div className="space-y-5 lg:col-span-2">
          <Card title={`Today’s visits (${todays.length})`}>
            {todays.length === 0 ? <Empty>No visits today.</Empty> : (
              <ul className="space-y-3">
                {todays.map((b) => (
                  <li key={b.id} className="rounded-lg border border-stone-200 p-3">
                    <div className="flex items-start justify-between gap-2">
                      <Link href={`/bookings/${b.id}`} className="min-w-0">
                        <p className="text-lg font-semibold">{fmtTime(b.arrival_time)} · {b.homes.name}</p>
                        <p className="text-sm text-stone-500">{b.homes.town} · until {fmtTime(b.end_time)} · {b.type === 'taster' ? 'Free taster' : 'Paid'}</p>
                      </Link>
                      <BookingBadge status={b.status} />
                    </div>
                    <div className="mt-3 grid grid-cols-2 gap-2 sm:flex">
                      <a href={mapsUrl(b.homes)} target="_blank" rel="noreferrer" className="inline-flex min-h-12 items-center justify-center rounded-lg bg-brand-600 px-4 text-sm font-semibold text-white md:min-h-9">Directions</a>
                      {b.homes.phone && <a href={`tel:${b.homes.phone.replace(/\s/g, '')}`} className="inline-flex min-h-12 items-center justify-center rounded-lg border border-stone-300 px-4 text-sm font-semibold md:min-h-9">Call home</a>}
                      {(b.status === 'confirmed' || b.status === 'completed') && (
                        logged(b)
                          ? <Link href={`/bookings/${b.id}`} className="col-span-2 inline-flex min-h-12 items-center justify-center rounded-lg border border-emerald-300 bg-emerald-50 px-4 text-sm font-semibold text-emerald-800 md:min-h-9">✓ Visit logged</Link>
                          : <Link href={`/bookings/${b.id}/visit`} className="col-span-2 inline-flex min-h-12 items-center justify-center rounded-lg border-2 border-brand-600 px-4 text-sm font-semibold text-brand-700 md:min-h-9">Log visit</Link>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          <Card title={<>Follow-ups due {followUps.length > 0 && <Badge tone="red">{followUps.length}</Badge>}</>}>
            {followUps.length === 0 ? <Empty>No follow-ups due.</Empty> : (
              <ul className="divide-y divide-stone-100">
                {followUps.map((a) => (
                  <li key={a.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                    <div className="min-w-0">
                      <Link href={homeHref(a.homes)} className="font-medium hover:underline">{a.homes.name}</Link>
                      <p className={`text-sm ${a.follow_up_on! < today ? 'text-red-700' : 'text-stone-600'}`}>{a.follow_up_on! < today ? `Overdue (${fmtDate(a.follow_up_on)})` : 'Today'}{a.summary && ` · ${a.summary}`}</p>
                    </div>
                    <div className="flex gap-2">
                      {a.homes.phone && <a href={`tel:${a.homes.phone.replace(/\s/g, '')}`} className="inline-flex min-h-11 items-center rounded-lg border border-stone-300 px-4 text-sm font-semibold md:min-h-9">Call</a>}
                      <ActionButton action={completeFollowUp.bind(null, a.id)}>Done</ActionButton>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          <Card title="This week" className="hidden md:block">
            {week.length === 0 ? <Empty>No bookings this week.</Empty> : (
              <table className="table">
                <thead><tr><th>Date</th><th>Time</th><th>Home</th><th>Type</th><th>Status</th></tr></thead>
                <tbody>
                  {week.map((b) => (
                    <tr key={b.id} className={b.booking_date === today ? 'bg-brand-50/50' : ''}>
                      <td>{fmtDateLong(b.booking_date)}</td>
                      <td>{fmtTime(b.arrival_time)}–{fmtTime(b.end_time)}</td>
                      <td><Link href={`/bookings/${b.id}`} className="hover:underline">{b.homes.name}</Link></td>
                      <td>{b.type === 'taster' ? 'Taster' : 'Paid'}</td>
                      <td><BookingBadge status={b.status} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </Card>
        </div>

        <div className="space-y-5">
          <Card title={<>Alerts {urgent.length > 0 && <Badge tone="red">{urgent.length}</Badge>}</>}>
            {alerts.length === 0 ? <Empty>All clear.</Empty> : (
              <ul className="space-y-2">
                {alerts.map((a) => (
                  <li key={a.key}>
                    <Link href={a.href} className={`block rounded-lg border-l-4 px-3 py-2 text-sm hover:bg-stone-50 ${a.severity === 'urgent' ? 'border-red-500 bg-red-50/50' : a.severity === 'warning' ? 'border-amber-400 bg-amber-50/50' : 'border-sky-300'}`}>
                      <p className="font-medium">{a.title}</p>
                      <p className="text-xs text-stone-600">{a.detail}</p>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </Card>
          <Card title="Leads by stage" className="hidden md:block">
            <ul className="space-y-1.5 text-sm">
              {LEAD_STAGES.map((s) => (
                <li key={s.value} className="flex justify-between"><Link href={`/leads?stage=${s.value}`} className="hover:underline">{s.label}</Link><span className="font-semibold">{(leads ?? []).filter((l) => l.stage === s.value).length}</span></li>
              ))}
            </ul>
          </Card>
        </div>
      </div>
    </>
  );
}
