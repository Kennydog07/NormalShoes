import Link from 'next/link';
import { ActionButton, DraftForm } from '@/components/draft-form';
import { Badge, Card, Empty, PageHeader, Tabs } from '@/components/ui';
import { getSettings } from '@/lib/data';
import { fmtDate, isoDate, todayLondon, ukTaxYear } from '@/lib/domain/dates';
import { categoryLabel, methodLabel, priceMileage, totalsByCategory } from '@/lib/domain/invoicing';
import { fmtMoney } from '@/lib/domain/money';
import { claimedMiles, unclaimedTrips, unrecordedLicencePayments } from '@/lib/expenses';
import { requireUser } from '@/lib/supabase/server';
import { screeningOptions } from '@/lib/popups';
import type { Expense } from '@/lib/types';
import { claimMileage, createExpense, recordLicencePayment } from './actions';
import { ExpenseFields } from './expense-fields';

export const metadata = { title: 'Expenses' };

export default async function ExpensesPage({ searchParams }: { searchParams: Promise<{ tab?: string; ty?: string; cat?: string }> }) {
  const sp = await searchParams;
  const { supabase } = await requireUser();
  const today = todayLondon();
  const current = ukTaxYear(today);
  const startYear = /^\d{4}$/.test(sp.ty ?? '') ? Number(sp.ty) : Number(current.label.slice(0, 4));
  const ty = ukTaxYear(isoDate(startYear, 4, 6));
  const [trips, licences] = await Promise.all([unclaimedTrips(supabase), unrecordedLicencePayments(supabase)]);
  const TABS = [
    { key: 'list', label: 'Expenses' },
    { key: 'mileage', label: <>Mileage{trips.length ? <> <Badge tone="amber">{trips.length}</Badge></> : null}</> },
    { key: 'licences', label: <>Licence payments{licences.length ? <> <Badge tone="amber">{licences.length}</Badge></> : null}</> },
  ];
  const tab = TABS.some((t) => t.key === sp.tab) ? sp.tab! : 'list';

  return (
    <>
      <PageHeader title="Expenses" subtitle="Business costs, mileage and the licences Normal Shoes pays for, by UK tax year (6 April to 5 April)." />
      <Tabs active={tab} tabs={TABS.map((t) => ({ ...t, href: `/expenses?tab=${t.key}&ty=${startYear}` }))} />
      {tab === 'list' && <List />}
      {tab === 'mileage' && <Mileage />}
      {tab === 'licences' && <Licences />}
    </>
  );

  async function List() {
    const { data } = await supabase.from('expenses').select('*').gte('spent_on', ty.start).lte('spent_on', ty.end).order('spent_on', { ascending: false }).order('created_at', { ascending: false });
    const rows = (data ?? []) as Expense[];
    const shown = sp.cat ? rows.filter((r) => r.category === sp.cat) : rows;
    const totals = totalsByCategory(rows);
    const total = rows.reduce((s, r) => s + r.amount_pence, 0);
    const years = [0, 1, 2].map((n) => Number(current.label.slice(0, 4)) - n);
    return (
      <div className="grid gap-5 lg:grid-cols-[1fr_22rem]">
        <div className="space-y-4 lg:order-1">
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <span className="text-stone-500">Tax year</span>
            {years.map((y) => (
              <Link key={y} href={`/expenses?ty=${y}`} aria-current={y === startYear ? 'page' : undefined}
                className={`rounded-full px-3 py-1 font-medium ${y === startYear ? 'bg-brand-600 text-white' : 'bg-stone-100 text-stone-700'}`}>
                {ukTaxYear(isoDate(y, 4, 6)).label}
              </Link>
            ))}
          </div>
          <Card title={`${ty.label}: ${fmtMoney(total)}`} actions={sp.cat ? <Link href={`/expenses?ty=${startYear}`} className="text-sm text-brand-700 underline">Show all</Link> : undefined}>
            {totals.length === 0 ? <Empty>No expenses in this tax year.</Empty> : (
              <ul className="grid gap-x-6 gap-y-1 text-sm sm:grid-cols-2">
                {totals.map((t) => (
                  <li key={t.category} className="flex justify-between gap-2">
                    <Link href={`/expenses?ty=${startYear}&cat=${t.category}`} className={`hover:underline ${sp.cat === t.category ? 'font-semibold' : ''}`}>{t.label}</Link>
                    <span className="tabular-nums">{fmtMoney(t.total)}</span>
                  </li>
                ))}
              </ul>
            )}
          </Card>
          <div className="card overflow-x-auto">
            {shown.length === 0 ? <div className="p-4"><Empty>Nothing to show.</Empty></div> : (
              <table className="table">
                <thead><tr><th>Date</th><th>What for</th><th className="hidden sm:table-cell">Category</th><th className="text-right">Amount</th></tr></thead>
                <tbody>
                  {shown.map((e) => (
                    <tr key={e.id}>
                      <td className="whitespace-nowrap">{fmtDate(e.spent_on)}</td>
                      <td>
                        <Link href={`/expenses/${e.id}`} className="font-medium hover:underline">{e.description}</Link>
                        <div className="text-xs text-stone-500">
                          {[e.supplier, methodLabel(e.method), e.miles != null ? `${Number(e.miles)} miles` : null].filter(Boolean).join(' · ')}
                          <span className="sm:hidden"> · {categoryLabel(e.category)}</span>
                        </div>
                        {!e.receipt_path && e.category !== 'mileage' && <Badge tone="amber">No receipt</Badge>}
                        {e.is_demo && <Badge tone="purple">Demo</Badge>}
                      </td>
                      <td className="hidden sm:table-cell">{categoryLabel(e.category)}</td>
                      <td className="text-right tabular-nums">{fmtMoney(e.amount_pence)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>
        <Card title="Add an expense" className="lg:order-2">
          <DraftForm action={createExpense} draftKey="expense:new" resetOnSuccess submitLabel="Save expense">
            <ExpenseFields today={today} screenings={await screeningOptions(supabase)} />
          </DraftForm>
        </Card>
      </div>
    );
  }

  async function Mileage() {
    const s = await getSettings(supabase);
    const claimed = await claimedMiles(supabase);
    const priced = priceMileage(trips.map((t) => ({ booking_id: t.booking_id, date: t.date, miles: t.miles })), claimed, s.mileage_rate_pence, s.mileage_rate_after_10k_pence);
    const home = new Map(trips.map((t) => [t.booking_id, t.home]));
    const total = priced.reduce((x, p) => x + p.amount_pence, 0);
    return (
      <div className="space-y-4">
        <p className="text-sm text-stone-600">
          Miles from your visit logs, at {s.mileage_rate_pence}p a mile for the first 10,000 business miles in a tax year and {s.mileage_rate_after_10k_pence}p after.
          This tax year so far: {(claimed[current.label] ?? 0).toLocaleString('en-GB')} miles claimed.
        </p>
        <Card title={`Waiting to be claimed (${priced.length})`} actions={priced.length > 1 ? <ActionButton action={claimMileage.bind(null, null)} variant="primary">Claim all {fmtMoney(total)}</ActionButton> : undefined}>
          {priced.length === 0 ? <Empty>Nothing waiting. Add the round-trip miles when you log a visit and they appear here.</Empty> : (
            <ul className="divide-y divide-stone-100">
              {priced.map((p) => (
                <li key={p.booking_id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
                  <span><Link href={`/bookings/${p.booking_id}`} className="font-medium hover:underline">{home.get(p.booking_id)}</Link> · {fmtDate(p.date)} · {p.miles} miles</span>
                  <span className="flex items-center gap-3"><span className="tabular-nums">{fmtMoney(p.amount_pence)}</span><ActionButton action={claimMileage.bind(null, [p.booking_id])}>Claim</ActionButton></span>
                </li>
              ))}
            </ul>
          )}
        </Card>
        <p className="text-xs text-stone-500">For a trip that wasn’t a visit (e.g. collecting equipment), add an expense in the Mileage category with the miles.</p>
      </div>
    );
  }

  function Licences() {
    return (
      <Card title="Licences Normal Shoes paid for, not yet in expenses">
        {licences.length === 0 ? <Empty>All recorded. When you enter the amount paid to Filmbank on a licence, it appears here.</Empty> : (
          <ul className="divide-y divide-stone-100">
            {licences.map((l) => (
              <li key={l.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
                <span><Link href={`/licences/${l.id}`} className="font-medium hover:underline">{l.homes?.name}</Link> · {fmtDate(l.start_date)} – {fmtDate(l.expiry_date)}{l.application_date ? ` · paid ${fmtDate(l.application_date)}` : ''}</span>
                <span className="flex items-center gap-3"><span className="tabular-nums">{fmtMoney(l.amount_paid_pence)}</span><ActionButton action={recordLicencePayment.bind(null, l.id)}>Record</ActionButton></span>
              </li>
            ))}
          </ul>
        )}
      </Card>
    );
  }
}
