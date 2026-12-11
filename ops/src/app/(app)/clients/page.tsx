import Link from 'next/link';
import { ClientBadge, ContractBadge, LicenceBadge, ManagerBadge } from '@/components/status';
import { Empty, LinkButton, PageHeader } from '@/components/ui';
import { fmtDate, todayLondon } from '@/lib/domain/dates';
import { countsAsPvsl, licenceStatus } from '@/lib/domain/licence';
import { fmtMoney } from '@/lib/domain/money';
import { requireUser } from '@/lib/supabase/server';
import type { Booking, Client, Contract, Home, Licence } from '@/lib/types';

export const metadata = { title: 'Clients' };

type Row = Client & { homes: Home & { licences: Licence[]; bookings: Booking[] }; contracts: Contract[] };

export default async function ClientsPage({ searchParams }: { searchParams: Promise<{ status?: string }> }) {
  const { status = 'active' } = await searchParams;
  const { supabase } = await requireUser();
  const today = todayLondon();
  let q = supabase.from('clients').select('*, homes(*, licences(*), bookings(id, booking_date, arrival_time, status)), contracts(*)');
  if (status !== 'all') q = q.eq('status', status);
  const { data } = await q;
  const rows = ((data ?? []) as Row[]).sort((a, b) => a.homes.name.localeCompare(b.homes.name));

  const summary = (r: Row) => {
    const contract = [...r.contracts].sort((a, b) => b.term_start.localeCompare(a.term_start))[0];
    const lic = r.homes.licences.filter(countsAsPvsl).sort((a, b) => b.expiry_date.localeCompare(a.expiry_date))[0];
    const next = r.homes.bookings.filter((b) => b.booking_date >= today && b.status !== 'cancelled').sort((a, b) => a.booking_date.localeCompare(b.booking_date))[0];
    return { contract, lic, next };
  };

  return (
    <>
      <PageHeader title="Clients" actions={<LinkButton href="/clients/new" variant="secondary">+ New client</LinkButton>} />
      <nav className="mb-4 flex gap-2" aria-label="Filter">
        {['active', 'paused', 'ended', 'all'].map((s) => (
          <Link key={s} href={`/clients?status=${s}`} className={`rounded-full border px-4 py-2 text-sm capitalize ${status === s ? 'border-brand-600 bg-brand-50 text-brand-700' : 'border-stone-300 bg-white'}`}>{s}</Link>
        ))}
      </nav>
      {rows.length === 0 ? <div className="card"><Empty>No clients. Convert a won lead, or add one.</Empty></div> : (
        <>
          <div className="card hidden overflow-x-auto md:block">
            <table className="table">
              <thead><tr><th>Home</th><th>Status</th><th>Price</th><th>Contract</th><th>Licence</th><th>Next visit</th></tr></thead>
              <tbody>
                {rows.map((r) => {
                  const { contract, lic, next } = summary(r);
                  return (
                    <tr key={r.id}>
                      <td><Link className="font-medium hover:underline" href={`/clients/${r.id}`}>{r.homes.name}</Link><div className="text-xs text-stone-500">{r.homes.town}</div></td>
                      <td><ClientBadge status={r.status} /></td>
                      <td>{fmtMoney(r.price_pence)}</td>
                      <td>{contract ? <ContractBadge status={contract.status} /> : <span className="text-xs text-red-700">None</span>}</td>
                      <td>
                        <div className="flex flex-wrap items-center gap-1">
                          <LicenceBadge status={lic ? licenceStatus(lic, today) : 'none'} />
                          {lic && <ManagerBadge by={lic.managed_by} />}
                        </div>
                        {lic && <div className="text-xs text-stone-500">to {fmtDate(lic.expiry_date)}</div>}
                      </td>
                      <td>{next ? fmtDate(next.booking_date) : <span className="text-stone-400">—</span>}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <ul className="card divide-y divide-stone-100 md:hidden">
            {rows.map((r) => {
              const { lic, next } = summary(r);
              return (
                <li key={r.id}>
                  <Link href={`/clients/${r.id}`} className="flex items-center justify-between gap-3 px-4 py-3.5">
                    <div className="min-w-0">
                      <p className="truncate font-medium">{r.homes.name}</p>
                      <p className="text-xs text-stone-500">{next ? `Next ${fmtDate(next.booking_date)}` : 'No upcoming visit'}</p>
                    </div>
                    <LicenceBadge status={lic ? licenceStatus(lic, today) : 'none'} />
                  </Link>
                </li>
              );
            })}
          </ul>
        </>
      )}
    </>
  );
}
