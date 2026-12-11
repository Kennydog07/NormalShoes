import { Suspense } from 'react';
import Link from 'next/link';
import { ActionButton } from '@/components/draft-form';
import { ColumnChart, SERIES_COLOURS } from '@/components/charts';
import { BookingBadge } from '@/components/status';
import { Badge, Card, Empty, LinkButton } from '@/components/ui';
import { getAlerts } from '@/lib/alerts';
import { getSettings } from '@/lib/data';
import { addDays, addMonths, fmtDate, fmtDateLong, fmtMonthShort, fmtTime, startOfMonth, startOfWeek, todayLondon, ukTaxYear } from '@/lib/domain/dates';
import { fmtMoney, fmtMoneyShort } from '@/lib/domain/money';
import { monthlyMoney, moneyBetween, visitsByMonth } from '@/lib/domain/reports';
import { eventsBetween, eventTitle } from '@/lib/popups';
import { plData, visitRows } from '@/lib/report-data';
import { requireUser } from '@/lib/supabase/server';
import { LEAD_STAGES, mapsUrl, type Activity, type Booking, type Client, type Home, type Lead } from '@/lib/types';
import { completeFollowUp } from './homes/actions';

export const metadata = { title: 'Today' };

type BookingRow = Booking & { homes: Home; visits: { id: string }[] | { id: string } | null };

export default async function Dashboard() {
  const { supabase } = await requireUser();
  const settingsP = getSettings(supabase);
  const today = todayLondon();
  const weekStart = startOfWeek(today);
  const [settings, { data: bk }, { data: fu }, { data: leads }, alerts, popups] = await Promise.all([
    settingsP,
    supabase.from('bookings').select('*, homes(*), visits(id)').gte('booking_date', weekStart).lte('booking_date', addDays(weekStart, 6))
      .neq('status', 'cancelled').order('booking_date').order('arrival_time'),
    supabase.from('activities').select('*, homes(id, name, phone, leads(id), clients(id))').eq('follow_up_done', false).lte('follow_up_on', today).order('follow_up_on'),
    supabase.from('leads').select('stage').is('converted_at', null),
    settingsP.then((s) => getAlerts(supabase, s)),
    eventsBetween(supabase, today, addDays(today, 13)),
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

          {popups.length > 0 && (
            <Card title="Pop-up screenings, next two weeks" actions={<Link href="/popups" className="link text-sm">All</Link>}>
              <ul className="divide-y divide-stone-100">
                {popups.map((e) => (
                  <li key={e.id}>
                    <Link href={`/popups/${e.id}`} className="flex flex-wrap items-center justify-between gap-2 py-2.5 hover:bg-stone-50">
                      <div className="min-w-0">
                        <p className="font-medium">{e.event_date === today ? 'Today' : fmtDateLong(e.event_date)} · {eventTitle(e)}</p>
                        <p className="text-sm text-stone-500">{e.venues.name} · get-in {fmtTime(e.arrival_time)}{e.start_time ? `, film ${fmtTime(e.start_time)}` : ''}</p>
                      </div>
                      {e.status === 'draft'
                        ? <Badge tone={e.blockers.length ? 'red' : 'amber'}>{e.blockers.length ? `Draft · ${e.blockers.length} to do` : 'Draft'}</Badge>
                        : <Badge tone={e.blockers.length ? 'red' : 'purple'}>{e.blockers.length ? 'Checklist lapsed' : e.status === 'on_sale' ? 'On sale' : 'Confirmed'}</Badge>}
                    </Link>
                  </li>
                ))}
              </ul>
            </Card>
          )}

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

      {/* The money summary loads after the rest of the page, so Today appears without waiting for it. */}
      <Suspense fallback={<div className="mt-6 hidden h-40 animate-pulse rounded-xl bg-stone-100 lg:block" aria-hidden />}><Business /></Suspense>
    </>
  );
}

/** Desktop only: this month and tax year to date, and the last twelve months as charts. Cash basis (income when paid). */
async function Business() {
  const { supabase } = await requireUser();
  const today = todayLondon();
  const thisMonth = startOfMonth(today);
  const months = Array.from({ length: 12 }, (_, i) => addMonths(thisMonth, i - 11));
  const ty = ukTaxYear(today);
  const from = months[0] < ty.start ? months[0] : ty.start;
  const [{ invoices, expenses, sales }, visits, { count: activeClients }] = await Promise.all([
    plData(supabase, from, today),
    visitRows(supabase, from, today),
    supabase.from('clients').select('id', { count: 'exact', head: true }).eq('status', 'active'),
  ]);
  const month = moneyBetween(thisMonth, today, 'cash', invoices, expenses, sales);
  const ytd = moneyBetween(ty.start, today, 'cash', invoices, expenses, sales);
  const visitsIn = (a: string) => visits.filter((v) => v.date >= a && v.date <= today).length;
  const money = monthlyMoney(months, 'cash', invoices, expenses, sales);
  const byMonth = visitsByMonth(visits, months);
  const label = (d: string, i: number) => fmtMonthShort(d, i === 0 || d.endsWith('-01-01'));
  const tile = (k: string, v: string, negative = false) => (
    <div key={k}><p className="text-xs text-stone-500">{k}</p><p className={`text-lg font-bold tabular-nums ${negative ? 'text-red-700' : ''}`}>{v}</p></div>
  );
  return (
    <section className="mt-5 hidden space-y-5 md:block" aria-label="Business figures">
      <div className="grid gap-5 lg:grid-cols-3">
        <Card title="This month">
          <div className="grid grid-cols-2 gap-3">{[tile('Visits', String(visitsIn(thisMonth))), tile('Income', fmtMoney(month.income)), tile('Expenses', fmtMoney(month.expenses)), tile('Profit', fmtMoney(month.profit), month.profit < 0)]}</div>
        </Card>
        <Card title={`Tax year ${ty.label} so far`}>
          <div className="grid grid-cols-2 gap-3">{[tile('Visits', String(visitsIn(ty.start))), tile('Income', fmtMoney(ytd.income)), tile('Expenses', fmtMoney(ytd.expenses)), tile('Profit', fmtMoney(ytd.profit), ytd.profit < 0)]}</div>
        </Card>
        <Card title="Clients">
          <div className="grid grid-cols-2 gap-3">{tile('Active clients', String(activeClients ?? 0))}</div>
          <p className="mt-3 text-xs text-stone-500">Income counts when an invoice is paid. <Link href="/reports" className="link">Full reports →</Link></p>
        </Card>
      </div>
      <div className="grid gap-5 lg:grid-cols-2">
        <Card title="Income and expenses, last 12 months">
          <ColumnChart title="Income and expenses by month, last 12 months" format={fmtMoneyShort} categories={months.map(label)}
            series={[
              { label: 'Income', values: money.map((m) => m.income), colour: SERIES_COLOURS[0] },
              { label: 'Expenses', values: money.map((m) => m.expenses), colour: SERIES_COLOURS[1] },
            ]} />
        </Card>
        <Card title="Visits, last 12 months">
          <ColumnChart title="Visits by month, last 12 months" format={(n) => String(Math.round(n))} counts categories={months.map(label)}
            series={[{ label: 'Visits', values: byMonth.map((m) => m.visits), colour: SERIES_COLOURS[0] }]} />
        </Card>
      </div>
    </section>
  );
}
