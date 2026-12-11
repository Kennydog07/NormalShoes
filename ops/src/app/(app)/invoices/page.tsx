import Link from 'next/link';
import { ActionButton } from '@/components/draft-form';
import { InvoiceBadge } from '@/components/status';
import { Alert, Badge, Card, Empty, PageHeader, Tabs } from '@/components/ui';
import { fmtDate, todayLondon } from '@/lib/domain/dates';
import { invoiceView, previousMonth } from '@/lib/domain/invoicing';
import { fmtMoney } from '@/lib/domain/money';
import { homeDirectory } from '@/lib/homes';
import { unbilled } from '@/lib/invoicing';
import { unbilledScreenings } from '@/lib/popup-money';
import { invoiceVenue } from '../popups/money-actions';
import { requireUser } from '@/lib/supabase/server';
import type { Client, Invoice } from '@/lib/types';
import { draftAllLastMonth, newDraft } from './actions';

export const metadata = { title: 'Invoices' };

const TABS = [
  { key: 'to_bill', label: 'To bill' },
  { key: 'draft', label: 'Drafts' },
  { key: 'unpaid', label: 'Unpaid' },
  { key: 'paid', label: 'Paid' },
  { key: 'all', label: 'All' },
];

export default async function InvoicesPage({ searchParams }: { searchParams: Promise<{ view?: string }> }) {
  const sp = await searchParams;
  const tab = TABS.some((t) => t.key === sp.view) ? sp.view! : 'to_bill';
  const { supabase } = await requireUser();
  const today = todayLondon();
  const [homes, { data: inv }] = await Promise.all([
    homeDirectory(supabase),
    supabase.from('invoices').select('*, venues(name)').order('created_at', { ascending: false }),
  ]);
  const homeName = (id: string | null) => homes.find((h) => h.id === id)?.name ?? 'Unknown home';
  const all = ((inv ?? []) as (Invoice & { venues: { name: string } | null })[]).map((i) => ({ ...i, ...invoiceView(i, today) }));
  const unpaid = all.filter((i) => i.view === 'unpaid' || i.view === 'overdue');
  const overdue = all.filter((i) => i.view === 'overdue');
  const outstanding = unpaid.reduce((s, i) => s + i.total_pence, 0);
  const last = previousMonth(today);

  const list = tab === 'draft' ? all.filter((i) => i.view === 'draft')
    : tab === 'unpaid' ? unpaid.sort((a, b) => (a.due_date ?? '').localeCompare(b.due_date ?? ''))
    : tab === 'paid' ? all.filter((i) => i.view === 'paid')
    : all;

  return (
    <>
      <PageHeader title="Invoices"
        subtitle="Bill completed visits and licence recharges. Invoices are drafts until you issue them, which gives them their number." />
      <div className="mb-5 grid grid-cols-2 gap-3 sm:grid-cols-3">
        <div className="card p-4"><p className="text-xs uppercase tracking-wide text-stone-500">Outstanding</p><p className="text-xl font-bold">{fmtMoney(outstanding)}</p><p className="text-xs text-stone-500">{unpaid.length} invoice{unpaid.length === 1 ? '' : 's'}</p></div>
        <div className="card p-4"><p className="text-xs uppercase tracking-wide text-stone-500">Overdue</p><p className={`text-xl font-bold ${overdue.length ? 'text-red-700' : ''}`}>{fmtMoney(overdue.reduce((s, i) => s + i.total_pence, 0))}</p><p className="text-xs text-stone-500">{overdue.length} invoice{overdue.length === 1 ? '' : 's'}</p></div>
        <div className="card col-span-2 p-4 sm:col-span-1"><p className="text-xs uppercase tracking-wide text-stone-500">Drafts</p><p className="text-xl font-bold">{all.filter((i) => i.view === 'draft').length}</p><p className="text-xs text-stone-500">not yet issued</p></div>
      </div>
      <Tabs active={tab} tabs={TABS.map((t) => ({ ...t, href: `/invoices?view=${t.key}` }))} />
      {tab === 'to_bill' ? <ToBill /> : (
        <div className="card overflow-x-auto">
          {list.length === 0 ? <div className="p-4"><Empty>No invoices here.</Empty></div> : (
            <table className="table">
              <thead><tr><th>Invoice</th><th>Customer</th><th className="hidden sm:table-cell">Issued</th><th className="hidden sm:table-cell">Due</th><th className="text-right">Total</th><th>Status</th></tr></thead>
              <tbody>
                {list.map((i) => (
                  <tr key={i.id}>
                    <td><Link href={`/invoices/${i.id}`} className="font-medium hover:underline">{i.number ?? 'Draft'}</Link>{i.period_label && <div className="text-xs text-stone-500">{i.period_label}</div>}</td>
                    <td>{i.venues ? <>{i.venues.name} <Badge tone="purple">Pop-up</Badge></> : homeName(i.home_id)}{i.is_demo && <> <Badge tone="purple">Demo</Badge></>}</td>
                    <td className="hidden sm:table-cell">{fmtDate(i.issue_date)}</td>
                    <td className="hidden sm:table-cell">{fmtDate(i.due_date)}</td>
                    <td className="text-right tabular-nums">{fmtMoney(i.total_pence)}</td>
                    <td><InvoiceBadge view={i.view} daysOverdue={i.daysOverdue} />{i.status === 'issued' && !i.sent_at && <div className="mt-1"><Badge tone="amber">Not sent</Badge></div>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}
    </>
  );

  async function ToBill() {
    const [waiting, { data: clients }, screenings] = await Promise.all([
      unbilled(supabase),
      supabase.from('clients').select('home_id, price_pence, status'),
      unbilledScreenings(supabase),
    ]);
    const price = new Map(((clients ?? []) as Pick<Client, 'home_id' | 'price_pence' | 'status'>[]).map((c) => [c.home_id, c.price_pence]));
    const drafts = new Map(all.filter((i) => i.view === 'draft').map((i) => [i.home_id, i.id]));
    const rows = [...waiting.values()].filter((u) => u.visits.length || u.recharges.length)
      .map((u) => ({ ...u, name: homeName(u.homeId), total: u.visits.length * (price.get(u.homeId) ?? 0) + u.recharges.reduce((s, r) => s + r.amount, 0) }))
      .sort((a, b) => a.name.localeCompare(b.name));
    const lastMonthCount = rows.filter((r) => r.visits.some((v) => v.booking_date >= last.start && v.booking_date <= last.end) || r.recharges.length).length;
    return (
      <div className="space-y-4">
        {screenings.length > 0 && (
          <Card title="Pop-up screenings to invoice">
            <ul className="divide-y divide-stone-100">
              {screenings.map((x) => (
                <li key={x.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
                  <span><Link href={`/popups/${x.id}`} className="font-medium hover:underline">{x.venueName}</Link> · {x.title} · {fmtDate(x.date)}</span>
                  <span className="flex items-center gap-3">
                    <span className="tabular-nums">{x.fee != null ? fmtMoney(x.fee) : 'No fee set'}</span>
                    {x.fee != null && <ActionButton action={invoiceVenue.bind(null, x.id)}>Create invoice</ActionButton>}
                  </span>
                </li>
              ))}
            </ul>
          </Card>
        )}
        {rows.length === 0 ? screenings.length > 0 ? null : <Card><Empty>Nothing waiting to be billed. Completed visits and Normal Shoes licence recharges appear here.</Empty></Card> : (
          <>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-sm text-stone-600">{rows.length} home{rows.length === 1 ? '' : 's'} with work not yet invoiced. Free tasters are never billed.</p>
              {lastMonthCount > 0 && <ActionButton action={draftAllLastMonth} variant="primary">Draft all for {last.label}</ActionButton>}
            </div>
            <ul className="grid gap-3 md:grid-cols-2">
              {rows.map((r) => (
                <li key={r.homeId} className="card p-4">
                  <div className="flex items-start justify-between gap-2">
                    <p className="font-semibold">{r.name}</p>
                    <p className="font-semibold tabular-nums">{fmtMoney(r.total)}</p>
                  </div>
                  <ul className="mt-2 space-y-0.5 text-sm text-stone-600">
                    {r.visits.map((v) => <li key={v.id}>Visit {fmtDate(v.booking_date)}</li>)}
                    {r.recharges.map((x) => <li key={x.id}>Licence recharge {fmtMoney(x.amount)}</li>)}
                  </ul>
                  <div className="mt-3 flex flex-wrap gap-2">
                    {drafts.has(r.homeId) ? (
                      <Link href={`/invoices/${drafts.get(r.homeId)}`} className="inline-flex min-h-11 items-center rounded-lg border border-stone-300 px-4 text-sm font-semibold md:min-h-9">Open draft</Link>
                    ) : (
                      <>
                        <ActionButton action={newDraft.bind(null, r.homeId, 'all')} variant="primary">Create draft</ActionButton>
                        {r.visits.some((v) => v.booking_date >= last.start && v.booking_date <= last.end) && r.visits.some((v) => v.booking_date < last.start || v.booking_date > last.end) && (
                          <ActionButton action={newDraft.bind(null, r.homeId, 'last_month')}>{last.label} only</ActionButton>
                        )}
                      </>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          </>
        )}
        {overdue.length > 0 && <Alert tone="red" title={`${overdue.length} invoice${overdue.length === 1 ? ' is' : 's are'} overdue`}><Link className="underline" href="/invoices?view=unpaid">See unpaid invoices</Link></Alert>}
      </div>
    );
  }
}
