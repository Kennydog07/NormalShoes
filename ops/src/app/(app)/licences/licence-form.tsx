'use client';

import { useState } from 'react';
import { DraftForm } from '@/components/draft-form';
import { suggestBand, type TariffBand } from '@/lib/domain/licence';
import { fmtMoney, penceToInput } from '@/lib/domain/money';
import type { ActionResult } from '@/lib/actions';
import type { Licence, RechargeMode } from '@/lib/types';

export interface HomeOption { id: string; name: string; groupSize: number | null }

export function LicenceForm({
  action, licence, homes, defaultHomeId, tariff, defaults, nsRecharge,
}: {
  action: (fd: FormData) => Promise<ActionResult>;
  licence?: Licence;
  homes: HomeOption[];
  defaultHomeId?: string;
  tariff: TariffBand[];
  defaults: { start: string; end: string };
  nsRecharge: { mode: RechargeMode; fee: number | null };
}) {
  const initialHome = homes.find((c) => c.id === (licence?.home_id ?? defaultHomeId));
  const [homeId, setHomeId] = useState(initialHome?.id ?? '');
  const [type, setType] = useState(licence?.type ?? 'PVSL');
  const [size, setSize] = useState<string>(String(licence?.group_size ?? initialHome?.groupSize ?? ''));
  const [manager, setManager] = useState(licence?.managed_by ?? 'home');
  const [recharge, setRecharge] = useState<RechargeMode>(licence?.recharge ?? nsRecharge.mode);
  const band = suggestBand(size === '' ? null : Number(size), tariff);
  const selected = homes.find((c) => c.id === homeId);

  return (
    <DraftForm action={action} submitLabel={licence ? 'Save licence' : 'Add licence'}>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <label className="label" htmlFor="home_id">Care home</label>
          <select id="home_id" name="home_id" required className="input" value={homeId}
            onChange={(e) => { setHomeId(e.target.value); const c = homes.find((x) => x.id === e.target.value); if (c?.groupSize != null) setSize(String(c.groupSize)); }}>
            <option value="">Choose…</option>
            {homes.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </div>
        <div>
          <label className="label" htmlFor="type">Licence type</label>
          <select id="type" name="type" className="input" value={type} onChange={(e) => setType(e.target.value as Licence['type'])}>
            <option value="PVSL">PVSL (Filmbank)</option><option value="MPLC">MPLC</option><option value="other">Other</option>
          </select>
        </div>
        {type !== 'PVSL' && (
          <label className="flex min-h-11 items-center gap-2 self-end text-sm">
            <input type="checkbox" name="counts_as_pvsl" defaultChecked={licence?.counts_as_pvsl ?? false} className="h-5 w-5" />
            Counts as equivalent to a PVSL for bookings
          </label>
        )}
        <div className={type === 'PVSL' ? '' : 'sm:col-span-2'}>
          <label className="label" htmlFor="holder_name">Licence holder</label>
          <input id="holder_name" name="holder_name" required className="input" key={selected?.id}
            defaultValue={licence?.holder_name ?? selected?.name.replace(/ \((lead|paused|ended)\)$/, '') ?? ''} />
          <p className="hint">Always the care home, for its own premises.</p>
        </div>
        <div><label className="label" htmlFor="licence_number">Licence number</label><input id="licence_number" name="licence_number" defaultValue={licence?.licence_number ?? ''} className="input" /></div>
        <div className="grid grid-cols-2 gap-3 sm:col-span-1">
          <div><label className="label" htmlFor="start_date">Start</label><input id="start_date" name="start_date" type="date" required defaultValue={licence?.start_date ?? defaults.start} className="input" /></div>
          <div><label className="label" htmlFor="expiry_date">Expiry</label><input id="expiry_date" name="expiry_date" type="date" required defaultValue={licence?.expiry_date ?? defaults.end} className="input" /></div>
        </div>
        <div>
          <label className="label" htmlFor="group_size">Group size (residents + staff)</label>
          <input id="group_size" name="group_size" type="number" inputMode="numeric" min={0} value={size} onChange={(e) => setSize(e.target.value)} className="input" />
          <p className="hint">{band ? <>Suggested band <strong>{band.label}</strong>: {band.price_pence == null ? 'price on quotation' : `${fmtMoney(band.price_pence)} + VAT`}</> : 'Enter a size to get the tariff band.'}</p>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div><label className="label" htmlFor="band_label">Band</label><input id="band_label" name="band_label" key={`b-${band?.label}`} defaultValue={licence?.band_label ?? band?.label ?? ''} className="input" /></div>
          <div><label className="label" htmlFor="cost">Licence cost (£)</label><input id="cost" name="cost" inputMode="decimal" key={`c-${band?.label}`} defaultValue={penceToInput(licence?.cost_pence ?? band?.price_pence ?? null)} className="input" /></div>
        </div>

        <fieldset className="sm:col-span-2">
          <legend className="label">Managed by</legend>
          <div className="grid grid-cols-2 gap-2">
            {([['home', 'The home'], ['normal_shoes', 'Normal Shoes']] as const).map(([v, l]) => (
              <label key={v} className="cursor-pointer">
                <input type="radio" name="managed_by" value={v} checked={manager === v} onChange={() => setManager(v)} className="peer sr-only" />
                <span className="flex min-h-12 items-center justify-center rounded-lg border border-stone-300 text-sm peer-checked:border-brand-600 peer-checked:bg-brand-50 peer-checked:font-semibold peer-checked:text-brand-700 peer-focus-visible:ring-2">{l}</span>
              </label>
            ))}
          </div>
          <p className="hint">{manager === 'home' ? 'The home renews its own licence. You’ll be reminded to chase them for a copy.' : 'You apply and pay on the home’s behalf, in the home’s name. You’ll be reminded to renew.'}</p>
        </fieldset>

        {manager === 'normal_shoes' && (
          <div className="grid gap-4 rounded-lg bg-violet-50 p-4 sm:col-span-2 sm:grid-cols-3">
            <div><label className="label" htmlFor="application_date">Applied on</label><input id="application_date" name="application_date" type="date" defaultValue={licence?.application_date ?? ''} className="input" /></div>
            <div><label className="label" htmlFor="amount_paid">Amount paid (£, incl. VAT)</label><input id="amount_paid" name="amount_paid" inputMode="decimal" defaultValue={penceToInput(licence?.amount_paid_pence)} className="input" /></div>
            <div><label className="label" htmlFor="payment_reference">Payment reference</label><input id="payment_reference" name="payment_reference" defaultValue={licence?.payment_reference ?? ''} className="input" /></div>
            <div>
              <label className="label" htmlFor="recharge">Recharge to the home</label>
              <select id="recharge" name="recharge" className="input" value={recharge} onChange={(e) => setRecharge(e.target.value as RechargeMode)}>
                <option value="none">No recharge</option><option value="at_cost">At cost</option><option value="fixed_fee">Fixed fee</option>
              </select>
            </div>
            {recharge === 'fixed_fee' && (
              <div><label className="label" htmlFor="recharge_fee">Fee (£)</label><input id="recharge_fee" name="recharge_fee" inputMode="decimal" defaultValue={penceToInput(licence?.recharge_fee_pence ?? nsRecharge.fee)} className="input" /></div>
            )}
            <p className="text-xs text-stone-600 sm:col-span-3">
              {licence?.recharged_at ? 'Already added to an invoice.' : recharge === 'none' ? 'Nothing will be added to invoices.' : 'Will be added to the next invoice for this home automatically (invoices arrive in phase 3).'}
            </p>
          </div>
        )}

        <div>
          <label className="label" htmlFor="copy">Licence copy (PDF or photo)</label>
          <input id="copy" name="copy" type="file" accept="application/pdf,image/*" className="input" />
          {licence?.copy_file_path && <p className="hint"><a className="link" href={`/files?path=${encodeURIComponent(licence.copy_file_path)}`} target="_blank" rel="noreferrer">View current copy</a> (uploading replaces it)</p>}
        </div>
        <div><label className="label" htmlFor="copy_received_on">Copy received on</label><input id="copy_received_on" name="copy_received_on" type="date" defaultValue={licence?.copy_received_on ?? ''} className="input" /><p className="hint">Set automatically when you upload a copy.</p></div>
        <div className="sm:col-span-2"><label className="label" htmlFor="notes">Notes</label><textarea id="notes" name="notes" rows={2} defaultValue={licence?.notes ?? ''} className="input" /></div>
      </div>
    </DraftForm>
  );
}
