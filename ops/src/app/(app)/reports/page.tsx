import Link from 'next/link';
import { ColumnChart, DataTable, SERIES_COLOURS } from '@/components/charts';
import { LicenceBadge, ManagerBadge } from '@/components/status';
import { Alert, Badge, Card, Empty, PageHeader, Tabs } from '@/components/ui';
import { getSettings } from '@/lib/data';
import { addMonths, fmtDate, fmtMonth, fmtMonthShort, isoDate, startOfMonth, todayLondon, ukTaxYear } from '@/lib/domain/dates';
import { categoryLabel, EXPENSE_CATEGORIES, type ExpenseCategory } from '@/lib/domain/invoicing';
import { licenceStatus, rechargeAmount } from '@/lib/domain/licence';
import { fmtMoney, fmtMoneyShort } from '@/lib/domain/money';
import { forVenture, LICENCE_STATUSES, licenceReport, profitAndLoss, saSummary, visitsByHome, visitsByMonth, type Basis, type Venture } from '@/lib/domain/reports';
import { league } from '@/lib/domain/popups';
import { eventMoneyRows } from '@/lib/popup-money';
import { licenceRows, plData, visitRows } from '@/lib/report-data';
import { requireUser } from '@/lib/supabase/server';

export const metadata = { title: 'Reports' };

const TABS = [
  { key: 'pl', label: 'Profit and loss' },
  { key: 'visits', label: 'Visits' },
  { key: 'popups', label: 'Pop-ups' },
  { key: 'licences', label: 'Licences' },
];

const stat = (label: string, value: string, note?: string) => (
  <div key={label} className="card p-4">
    <p className="text-xs uppercase tracking-wide text-stone-500">{label}</p>
    <p className="mt-1 text-xl font-bold tabular-nums">{value}</p>
    {note && <p className="text-xs text-stone-500">{note}</p>}
  </div>
);

const VENTURES: { key: Venture; label: string }[] = [
  { key: 'all', label: 'Whole business' },
  { key: 'care', label: 'Care homes' },
  { key: 'popup', label: 'Pop-up cinema' },
];

export default async function ReportsPage({ searchParams }: { searchParams: Promise<{ tab?: string; ty?: string; basis?: string; v?: string }> }) {
  const sp = await searchParams;
  const tab = TABS.some((t) => t.key === sp.tab) ? sp.tab! : 'pl';
  const { supabase } = await requireUser();
  const today = todayLondon();
  const current = Number(ukTaxYear(today).label.slice(0, 4));
  const startYear = /^\d{4}$/.test(sp.ty ?? '') ? Math.min(Number(sp.ty), current) : current;
  const ty = ukTaxYear(isoDate(startYear, 4, 6));
  const basis: Basis = sp.basis === 'invoiced' ? 'invoiced' : 'cash';
  const venture: Venture = VENTURES.some((x) => x.key === sp.v) ? (sp.v as Venture) : 'all';
  const q = (extra: Record<string, string | number>) => `/reports?${new URLSearchParams(Object.entries({ tab, ty: startYear, basis, v: venture, ...extra }).map(([k, v]) => [k, String(v)]))}`;

  const yearPicker = (
    <nav className="mb-4 flex flex-wrap items-center gap-2" aria-label="Tax year">
      <span className="text-sm text-stone-500">Tax year</span>
      {[current - 2, current - 1, current].map((y) => (
        <Link key={y} href={q({ ty: y })} aria-current={y === startYear ? 'page' : undefined}
          className={`inline-flex min-h-11 items-center rounded-full border px-4 text-sm md:min-h-9 ${y === startYear ? 'border-brand-600 bg-brand-50 font-semibold text-brand-700' : 'border-stone-300 bg-white'}`}>
          {ukTaxYear(isoDate(y, 4, 6)).label}
        </Link>
      ))}
      <span className="text-xs text-stone-500">6 April {startYear} to 5 April {startYear + 1}</span>
    </nav>
  );

  return (
    <>
      <PageHeader title="Reports" />
      <Tabs active={tab} tabs={TABS.map((t) => ({ ...t, href: `/reports?tab=${t.key}&ty=${startYear}&basis=${basis}` }))} />
      {tab === 'pl' && <ProfitLoss />}
      {tab === 'visits' && <Visits />}
      {tab === 'popups' && <Popups />}
      {tab === 'licences' && <Licences />}
    </>
  );

  async function ProfitLoss() {
    const { invoices, lines, expenses, sales, sharedCosts } = forVenture(await plData(supabase, ty.start, ty.end), venture);
    const pl = profitAndLoss(startYear, basis, invoices, lines, expenses, sales);
    const ventureName = VENTURES.find((x) => x.key === venture)!.label;
    const cats = EXPENSE_CATEGORIES.map((c) => c.value as ExpenseCategory).filter((c) => pl.total.byCategory[c]);
    const sa = saSummary(pl);
    const monthName = (d: string, i: number) => (i === 11 ? `${fmtMonth(d)} (to 5 Apr)` : i === 0 ? `${fmtMonth(d)} (from 6th)` : fmtMonth(d));
    const unpaid = invoices.filter((i) => i.status === 'issued' && i.issue_date && i.issue_date >= ty.start && i.issue_date <= ty.end);
    return (
      <div className="space-y-5">
        {yearPicker}
        <nav className="flex flex-wrap gap-1 rounded-lg border border-stone-300 bg-white p-1 text-sm sm:w-fit" aria-label="Part of the business">
          {VENTURES.map((x) => (
            <Link key={x.key} href={q({ v: x.key })} aria-current={x.key === venture ? 'page' : undefined}
              className={`inline-flex min-h-10 items-center rounded-md px-3 md:min-h-8 ${x.key === venture ? 'bg-brand-600 font-semibold text-white' : 'text-stone-600 hover:bg-stone-50'}`}>{x.label}</Link>
          ))}
        </nav>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <nav className="flex gap-1 rounded-lg border border-stone-300 bg-white p-1 text-sm" aria-label="Basis">
            {(['cash', 'invoiced'] as const).map((b) => (
              <Link key={b} href={q({ basis: b })} aria-current={b === basis ? 'page' : undefined}
                className={`inline-flex min-h-10 items-center rounded-md px-3 md:min-h-8 ${b === basis ? 'bg-brand-600 font-semibold text-white' : 'text-stone-600 hover:bg-stone-50'}`}>
                {b === 'cash' ? 'Cash basis (when paid)' : 'Invoiced (when issued)'}
              </Link>
            ))}
          </nav>
          <div className="flex flex-wrap gap-2 text-sm">
            <a className="btn-secondary inline-flex min-h-11 items-center rounded-lg border border-stone-300 bg-white px-4 font-semibold md:min-h-9" href={`/reports/pl.csv?ty=${startYear}&basis=${basis}&v=${venture}`}>Download P&amp;L (CSV)</a>
            <a className="inline-flex min-h-11 items-center rounded-lg border border-stone-300 bg-white px-4 font-semibold md:min-h-9" href={`/reports/transactions.csv?ty=${startYear}`}>Every transaction (CSV)</a>
          </div>
        </div>
        {venture !== 'all' && (
          <Alert tone="blue" title={`${ventureName} only`}>
            Its own income and direct costs. Shared costs such as insurance, phone and equipment ({fmtMoney(sharedCosts)} this tax year) aren’t split between the two, so use <Link className="underline" href={q({ v: 'all' })}>Whole business</Link> for your tax return.
          </Alert>
        )}
        {pl.includesDemo && <Alert tone="amber" title="Includes demo data">Clear the demo data in Settings before using these figures for your tax return.</Alert>}

        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          {stat('Income', fmtMoney(pl.total.income), `${basis === 'cash' ? 'Paid invoices' : 'Issued invoices'}${pl.total.tickets ? ' and ticket sales' : ''}`)}
          {stat('Expenses', fmtMoney(pl.total.expenses))}
          {stat('Profit', fmtMoney(pl.total.profit))}
          {stat(basis === 'cash' ? 'Issued, not yet paid' : 'Licence costs paid', basis === 'cash' ? fmtMoney(unpaid.reduce((s, i) => s + i.total_pence, 0)) : fmtMoney(pl.licenceCosts),
            basis === 'cash' ? `${unpaid.length} invoice${unpaid.length === 1 ? '' : 's'} issued this year` : 'Normal Shoes – licence')}
        </div>

        <Card title="Income and expenses by month">
          <ColumnChart title={`Income and expenses by month, tax year ${ty.label}`} format={fmtMoneyShort}
            categories={pl.months.map((m) => fmtMonthShort(m.start))}
            series={[
              { label: 'Income', values: pl.months.map((m) => m.income), colour: SERIES_COLOURS[0] },
              { label: 'Expenses', values: pl.months.map((m) => m.expenses), colour: SERIES_COLOURS[1] },
            ]} />
        </Card>

        <Card title="Month by month">
          <DataTable
            head={['Month', 'Visits', 'Recharges', 'Tickets', 'Other', 'Income', 'Expenses', 'Profit']}
            rows={[
              ...pl.months.map((m, i) => [monthName(m.start, i), fmtMoney(m.visits), fmtMoney(m.recharges), fmtMoney(m.tickets), fmtMoney(m.otherIncome), fmtMoney(m.income), fmtMoney(m.expenses),
                <span key="p" className={m.profit < 0 ? 'text-red-700' : ''}>{fmtMoney(m.profit)}</span>]),
              [<strong key="t">Total</strong>, fmtMoney(pl.total.visits), fmtMoney(pl.total.recharges), fmtMoney(pl.total.tickets), fmtMoney(pl.total.otherIncome),
                <strong key="i">{fmtMoney(pl.total.income)}</strong>, <strong key="e">{fmtMoney(pl.total.expenses)}</strong>,
                <strong key="p" className={pl.total.profit < 0 ? 'text-red-700' : ''}>{fmtMoney(pl.total.profit)}</strong>],
            ]} />
        </Card>

        <div className="grid gap-5 lg:grid-cols-2">
          <Card title="Expenses by category">
            {cats.length === 0 ? <Empty>No expenses this tax year.</Empty> : (
              <DataTable head={['Category', 'Amount']} rows={[
                ...cats.map((c) => [<Link key={c} className="hover:underline" href={`/expenses?ty=${startYear}&cat=${c}`}>{categoryLabel(c)}</Link>, fmtMoney(pl.total.byCategory[c])]),
                [<strong key="t">Total</strong>, <strong key="v">{fmtMoney(pl.total.expenses)}</strong>],
              ]} />
            )}
          </Card>
          <Card title="For your Self Assessment (SA103)">
            <p className="mb-3 text-sm text-stone-600">Your expenses grouped under the self-employment headings. A guide only: check with your accountant or HMRC, especially for equipment.</p>
            <DataTable head={['Heading', 'Amount']} rows={[
              [<strong key="t">Turnover</strong>, <strong key="v">{fmtMoney(pl.total.income)}</strong>],
              ...sa.map((s) => [<span key={s.heading}>{s.heading}<span className="block text-xs text-stone-500">{s.categories.join(', ')}</span></span>, fmtMoney(s.amount)]),
              ['Total allowable expenses', fmtMoney(pl.total.expenses)],
              [<strong key="n">Net profit</strong>, <strong key="v">{fmtMoney(pl.total.profit)}</strong>],
            ]} />
            <p className="mt-3 text-xs text-stone-500">Pop-up ticket sales count on the day they were sold, and the ticketing site’s fees count as costs. Mileage is claimed at the HMRC rates in Settings (simplified expenses), so don’t also claim fuel for the same car. Not VAT registered, so all figures are what you paid and charged.</p>
          </Card>
        </div>
      </div>
    );
  }

  async function Popups() {
    const rows = (await eventMoneyRows(supabase, ty.start, ty.end)).filter((r) => r.status !== 'cancelled' || r.money.income || r.money.costs);
    const tot = rows.reduce((t, r) => ({ income: t.income + r.money.income, fees: t.fees + r.money.ticketFees, costs: t.costs + r.money.costs, profit: t.profit + r.money.profit, tickets: t.tickets + r.money.ticketsSold }), { income: 0, fees: 0, costs: 0, profit: 0, tickets: 0 });
    const byVenue = league(rows, (r) => [r.venue_id, r.venueName]);
    const byFilm = league(rows.filter((r) => r.film_id), (r) => [r.film_id!, r.filmTitle]);
    const done = rows.filter((r) => r.status === 'done');
    return (
      <div className="space-y-5">
        {yearPicker}
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          {stat('Screenings', String(rows.length), `${done.length} done`)}
          {stat('Tickets sold', String(tot.tickets))}
          {stat('Income', fmtMoney(tot.income), 'Tickets and hired fees')}
          {stat('Profit', fmtMoney(tot.profit), `After ${fmtMoney(tot.fees)} ticket fees and ${fmtMoney(tot.costs)} costs`)}
        </div>
        <Card title="Every screening">
          {rows.length === 0 ? <Empty>No pop-up screenings this tax year.</Empty> : (
            <DataTable head={['Date', 'Screening', 'Venue', 'Sold', 'Income', 'Fees and costs', 'Profit']}
              rows={rows.map((r) => [fmtDate(r.event_date), <Link key="l" className="hover:underline" href={`/popups/${r.id}`}>{r.title}{r.status === 'cancelled' ? ' (cancelled)' : ''}</Link>, r.venueName,
                r.kind === 'ticketed' ? `${r.money.ticketsSold}${r.capacity ? ` of ${r.capacity}` : ''}` : 'Hired',
                fmtMoney(r.money.income), fmtMoney(r.money.ticketFees + r.money.costs), <span key="p" className={r.money.profit < 0 ? 'text-red-700' : ''}>{fmtMoney(r.money.profit)}</span>])} />
          )}
        </Card>
        <div className="grid gap-5 lg:grid-cols-2">
          <Card title="By venue">
            {byVenue.length === 0 ? <Empty>Nothing yet.</Empty> : <DataTable head={['Venue', 'Screenings', 'Tickets', 'Income', 'Profit']} rows={byVenue.map((v) => [v.label, v.screenings, v.tickets, fmtMoney(v.income), fmtMoney(v.profit)])} />}
          </Card>
          <Card title="By film">
            {byFilm.length === 0 ? <Empty>Nothing yet.</Empty> : <DataTable head={['Film', 'Screenings', 'Tickets', 'Income', 'Profit']} rows={byFilm.map((v) => [v.label, v.screenings, v.tickets, fmtMoney(v.income), fmtMoney(v.profit)])} />}
          </Card>
        </div>
        <p className="text-xs text-stone-500">By screening date. Costs are the expenses linked to each screening; shared costs aren’t included. Hired screenings show the agreed fee until invoiced.</p>
      </div>
    );
  }

  async function Visits() {
    const rows = await visitRows(supabase, ty.start, ty.end);
    const months = Array.from({ length: 12 }, (_, i) => addMonths(isoDate(startYear, 4, 1), i)).filter((m) => m <= startOfMonth(today) || startYear < current);
    const byMonth = visitsByMonth(rows, months);
    const byHome = visitsByHome(rows);
    const paid = rows.filter((r) => r.type === 'paid').length;
    const audience = rows.reduce((s, r) => s + (r.audience ?? 0), 0);
    return (
      <div className="space-y-5">
        {yearPicker}
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          {stat('Visits logged', String(rows.length))}
          {stat('Paid visits', String(paid))}
          {stat('Free tasters', String(rows.length - paid))}
          {stat('Average audience', rows.length ? String(Math.round(audience / rows.length)) : '—', 'Head count only')}
        </div>
        <Card title="Visits by month">
          <ColumnChart title={`Visits by month, tax year ${ty.label}`} format={(n) => String(Math.round(n))} counts
            categories={byMonth.map((m) => fmtMonthShort(m.start))}
            series={[{ label: 'Visits', values: byMonth.map((m) => m.visits), colour: SERIES_COLOURS[0] }]} />
        </Card>
        <Card title="By home">
          {byHome.length === 0 ? <Empty>No visits logged this tax year.</Empty> : (
            <DataTable head={['Home', 'Visits', 'Of which tasters', 'Films shown', 'Average audience', 'Last visit']}
              rows={byHome.map((h) => [h.home, h.visits, h.tasters, h.films, Math.round(h.audience / h.visits), fmtDate(h.last)])} />
          )}
        </Card>
      </div>
    );
  }

  async function Licences() {
    const settings = await getSettings(supabase);
    const warn = Math.max(...settings.alert_days);
    const rows = await licenceRows(supabase);
    const r = licenceReport(rows, today, warn);
    const managers = [['home', 'Managed by the home'], ['normal_shoes', 'Managed by Normal Shoes']] as const;
    return (
      <div className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-stone-600">Every licence on file, past and present. “Expiring soon” means within {warn} days.</p>
          <a className="inline-flex min-h-11 items-center rounded-lg border border-stone-300 bg-white px-4 text-sm font-semibold md:min-h-9" href="/reports/licences.csv">Download (CSV)</a>
        </div>
        <div className="grid gap-5 lg:grid-cols-2">
          <Card title="By status and manager">
            <DataTable head={['Status', 'Home', 'Normal Shoes', 'Total']} rows={[
              ...LICENCE_STATUSES.map((s) => [s.label, r.counts[s.value].home, r.counts[s.value].normal_shoes, r.counts[s.value].home + r.counts[s.value].normal_shoes]),
              [<strong key="t">Total</strong>, rows.filter((l) => l.managed_by === 'home').length, rows.filter((l) => l.managed_by === 'normal_shoes').length, rows.length],
            ]} />
          </Card>
          <Card title="Costs">
            <DataTable head={['', 'Licence cost', 'Paid by Normal Shoes', 'Recharged', 'Still to recharge']} rows={managers.map(([k, label]) => [
              label, fmtMoney(r.money[k].cost), k === 'normal_shoes' ? fmtMoney(r.money[k].paid) : '—',
              k === 'normal_shoes' ? fmtMoney(r.money[k].recharged) : '—', k === 'normal_shoes' ? fmtMoney(r.money[k].toRecharge) : '—',
            ])} />
            <p className="mt-3 text-xs text-stone-500">Homes that manage their own licence pay Filmbank directly; the cost is shown where you recorded it.</p>
          </Card>
        </div>
        <Card title="All licences">
          {rows.length === 0 ? <Empty>No licences yet.</Empty> : (
            <div className="overflow-x-auto">
              <table className="table">
                <thead><tr><th>Home</th><th>Type</th><th>Dates</th><th>Status</th><th>Managed by</th><th className="text-right">Cost</th><th className="text-right">Recharge</th></tr></thead>
                <tbody>
                  {rows.map((l) => (
                    <tr key={l.id}>
                      <td><Link href={`/licences/${l.id}`} className="hover:underline">{l.homes?.name ?? '—'}</Link>{l.is_demo && <span className="ml-1 text-xs text-stone-400">demo</span>}</td>
                      <td>{l.type}{l.licence_number && <span className="text-xs text-stone-500"> #{l.licence_number}</span>}</td>
                      <td className="whitespace-nowrap">{fmtDate(l.start_date)} – {fmtDate(l.expiry_date)}</td>
                      <td><LicenceBadge status={licenceStatus(l, today, warn)} /></td>
                      <td><ManagerBadge by={l.managed_by} /></td>
                      <td className="text-right tabular-nums">{fmtMoney(l.amount_paid_pence ?? l.cost_pence)}</td>
                      <td className="text-right">{l.recharge === 'none' ? '—' : <>{fmtMoney(rechargeAmount(l))} {l.recharged_at ? <Badge tone="green">Invoiced</Badge> : <Badge tone="amber">Pending</Badge>}</>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      </div>
    );
  }
}
