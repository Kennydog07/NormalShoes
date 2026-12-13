import Link from 'next/link';
import { ActionButton, DraftForm } from '@/components/draft-form';
import { LicenceBadge, ManagerBadge } from '@/components/status';
import { Alert, Badge, Card, Empty, LinkButton, PageHeader, Tabs } from '@/components/ui';
import { getSettings, getTariff } from '@/lib/data';
import { daysBetween, fmtDate, todayLondon } from '@/lib/domain/dates';
import { countsAsPvsl, expiryAlerts, hasCopy, licenceStatus, normalShoesSummary, rechargeAmount, renewalsDue } from '@/lib/domain/licence';
import { fmtMoney, penceToInput } from '@/lib/domain/money';
import { requireUser } from '@/lib/supabase/server';
import { homeDirectory } from '@/lib/homes';
import type { Licence } from '@/lib/types';
import { deleteTariffBand, saveTariffBand } from './actions';

export const metadata = { title: 'Licences' };

const TABS = [
  { key: 'overview', label: 'Overview' },
  { key: 'renewals', label: 'Renewals' },
  { key: 'normal-shoes', label: 'Normal Shoes' },
  { key: 'tariff', label: 'Tariff' },
];

export default async function LicencesPage({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const { tab = 'overview' } = await searchParams;
  const { supabase } = await requireUser();
  const today = todayLondon();
  const settings = await getSettings(supabase);
  const [{ data: lic }, homes] = await Promise.all([
    supabase.from('licences').select('*').order('expiry_date', { ascending: false }),
    homeDirectory(supabase),
  ]);
  const licences = (lic ?? []) as Licence[];
  const name = (homeId: string) => {
    const h = homes.find((x) => x.id === homeId);
    return h ? (h.clientId ? h.name : `${h.name} (lead)`) : '—';
  };
  const warn = Math.max(...settings.alert_days);

  const row = (l: Licence, extra?: React.ReactNode) => (
    <tr key={l.id}>
      <td><Link href={`/licences/${l.id}`} className="font-medium hover:underline">{name(l.home_id)}</Link><div className="text-xs text-stone-500">{l.type}{l.licence_number && ` #${l.licence_number}`}</div></td>
      <td>{fmtDate(l.start_date)} – {fmtDate(l.expiry_date)}</td>
      <td><div className="flex flex-wrap gap-1"><LicenceBadge status={licenceStatus(l, today, warn)} />{!hasCopy(l) && <Badge tone="red">No copy</Badge>}</div></td>
      <td><ManagerBadge by={l.managed_by} /></td>
      <td>{l.band_label}</td>
      {extra}
    </tr>
  );

  return (
    <>
      <PageHeader title="Licences" subtitle="Every home must hold a PVSL in its own name for its premises. Screenings must never be advertised outside the home."
        actions={<LinkButton href="/licences/new">+ Licence</LinkButton>} />
      <Tabs active={tab} tabs={TABS.map((t) => ({ ...t, href: `/licences?tab=${t.key}` }))} />

      {tab === 'overview' && <Overview />}
      {tab === 'renewals' && <Renewals />}
      {tab === 'normal-shoes' && <NormalShoes />}
      {tab === 'tariff' && <Tariff />}
    </>
  );

  function Overview() {
    const alerts = expiryAlerts(licences.filter((l) => homes.find((h) => h.id === l.home_id)?.clientStatus === 'active'), today, settings.alert_days);
    const active = homes.filter((h) => h.clientStatus === 'active');
    const uncovered = active.filter((h) => !licences.some((l) => l.home_id === h.id && countsAsPvsl(l) && l.start_date <= today && l.expiry_date >= today));
    const noCopy = licences.filter((l) => countsAsPvsl(l) && l.expiry_date >= today && !hasCopy(l));
    return (
      <div className="space-y-5">
        {(alerts.length > 0 || uncovered.length > 0 || noCopy.length > 0) ? (
          <Card title="Needs attention">
            <ul className="space-y-2 text-sm">
              {uncovered.map((h) => <li key={h.id}><Badge tone="red">No current licence</Badge> <Link className="link" href={`${h.href}?tab=licence`}>{h.name}</Link></li>)}
              {alerts.map((a) => (
                <li key={a.licence_id}>
                  <Badge tone={a.severity === 'urgent' ? 'red' : a.severity === 'warning' ? 'amber' : 'blue'}>{a.days_left < 0 ? `Expired ${-a.days_left} days ago` : `${a.days_left} days left`}</Badge>{' '}
                  <Link className="link" href={`/licences/${a.licence_id}`}>{name(a.home_id)}</Link> · {a.action}
                </li>
              ))}
              {noCopy.map((l) => <li key={l.id}><Badge tone="amber">No copy</Badge> <Link className="link" href={`/licences/${l.id}`}>{name(l.home_id)}</Link> · {l.managed_by === 'home' ? 'chase the home for a copy' : 'upload the issued licence'}</li>)}
            </ul>
          </Card>
        ) : <Alert tone="green">All active clients have a current licence with a copy on file.</Alert>}
        <div className="card overflow-x-auto">
          {licences.length === 0 ? <Empty>No licences yet.</Empty> : (
            <table className="table"><thead><tr><th>Home</th><th>Dates</th><th>Status</th><th>Managed by</th><th>Band</th></tr></thead>
              <tbody>{licences.map((l) => row(l))}</tbody></table>
          )}
        </div>
      </div>
    );
  }

  function Renewals() {
    const r = renewalsDue(licences, today);
    const list = (items: Licence[], hint: string) => items.length === 0 ? <Empty>None.</Empty> : (
      <table className="table"><thead><tr><th>Home</th><th>Dates</th><th>Status</th><th>Managed by</th><th>Band</th></tr></thead>
        <tbody>{items.map((l) => row(l))}</tbody>
        <caption className="caption-bottom pt-2 text-left text-xs text-stone-500">{hint}</caption></table>
    );
    return (
      <div className="space-y-5">
        <Alert tone={r.open ? 'amber' : 'blue'} title={r.open ? `Renewal season: ${daysBetween(today, r.expiry)} days until ${fmtDate(r.expiry)}` : `Next renewal season opens ${fmtDate(r.opensOn)}`}>
          Every PVSL ending {fmtDate(r.expiry)} is listed below, split by who renews it.
        </Alert>
        <Card title={`Managed by Normal Shoes (${r.normal_shoes.length})`}>{list(r.normal_shoes, 'Your task: apply and pay with Filmbank in each home’s name, then upload the new licence.')}</Card>
        <Card title={`Managed by the home (${r.home.length})`}>{list(r.home, 'Chase each home to renew and send you a copy of the new licence.')}</Card>
      </div>
    );
  }

  function NormalShoes() {
    const ns = licences.filter((l) => l.managed_by === 'normal_shoes');
    const s = normalShoesSummary(ns);
    return (
      <div className="space-y-5">
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          {[['Licences managed', String(s.count)], ['Total paid', fmtMoney(s.paid)], ['Recharged', fmtMoney(s.recharged)], ['Still to recharge', fmtMoney(s.outstanding)]].map(([k, v]) => (
            <div key={k} className="card p-4"><p className="text-xs uppercase tracking-wide text-stone-500">{k}</p><p className="mt-1 text-xl font-bold">{v}</p></div>
          ))}
        </div>
        <div className="card overflow-x-auto">
          {ns.length === 0 ? <Empty>Normal Shoes doesn’t manage any licences yet.</Empty> : (
            <table className="table">
              <thead><tr><th>Home</th><th>Dates</th><th>Status</th><th>Managed by</th><th>Band</th><th>Applied</th><th>Paid</th><th>Ref</th><th>Recharge</th></tr></thead>
              <tbody>{ns.map((l) => row(l, <>
                <td>{fmtDate(l.application_date)}</td>
                <td>{fmtMoney(l.amount_paid_pence)}</td>
                <td className="text-xs">{l.payment_reference}</td>
                <td>{l.recharge === 'none' ? 'None' : <>{fmtMoney(rechargeAmount(l))} {l.recharged_at ? <Badge tone="green">Invoiced</Badge> : <Badge tone="amber">Pending</Badge>}</>}</td>
              </>))}</tbody>
            </table>
          )}
        </div>
      </div>
    );
  }

  async function Tariff() {
    const tariff = await getTariff(supabase);
    return (
      <Card title="Filmbank PVSL care home tariff (excl. VAT)">
        <p className="mb-4 text-sm text-stone-600">Used to suggest a band from residents + staff. Leave the price blank for “on quotation”. Check Filmbank’s current prices each renewal season.</p>
        <div className="space-y-3">
          {tariff.map((b) => (
            <div key={b.id} className="flex flex-wrap items-start gap-2">
              <DraftForm action={saveTariffBand.bind(null, b.id)} submitLabel="Save" className="flex flex-1 flex-wrap items-end gap-2">
                <TariffInputs label={b.label} min={b.min_size} max={b.max_size} price={b.price_pence} />
              </DraftForm>
              <div className="pt-6"><ActionButton action={deleteTariffBand.bind(null, b.id)} variant="danger" confirm={`Delete band ${b.label}?`}>Delete</ActionButton></div>
            </div>
          ))}
          <details>
            <summary className="cursor-pointer text-sm font-semibold text-brand-700">+ Add band</summary>
            <DraftForm action={saveTariffBand.bind(null, null)} resetOnSuccess submitLabel="Add" className="mt-3 flex flex-wrap items-end gap-2">
              <TariffInputs />
            </DraftForm>
          </details>
        </div>
      </Card>
    );
  }
}

function TariffInputs({ label = '', min, max, price }: { label?: string; min?: number; max?: number | null; price?: number | null }) {
  return (
    <>
      <div><label className="label">Label</label><input name="label" defaultValue={label} required className="input w-32" /></div>
      <div><label className="label">From</label><input name="min_size" type="number" defaultValue={min ?? ''} required className="input w-24" /></div>
      <div><label className="label">To</label><input name="max_size" type="number" defaultValue={max ?? ''} placeholder="no limit" className="input w-24" /></div>
      <div><label className="label">Price (£)</label><input name="price" inputMode="decimal" defaultValue={penceToInput(price)} placeholder="quote" className="input w-28" /></div>
    </>
  );
}
