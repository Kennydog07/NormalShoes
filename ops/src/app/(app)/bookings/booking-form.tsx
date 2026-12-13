'use client';

import { useState } from 'react';
import { DraftForm } from '@/components/draft-form';
import { bookingBlockers, type ContractLike } from '@/lib/domain/booking-rules';
import { addMinutesToTime, isISODate } from '@/lib/domain/dates';
import type { LicenceLike } from '@/lib/domain/licence';
import type { ActionResult } from '@/lib/actions';
import type { Booking, Kit } from '@/lib/types';

export interface BookingHome { id: string; name: string; isLead: boolean; contracts: ContractLike[]; licences: LicenceLike[] }

export function BookingForm({
  action, homes, kits, booking, defaults, tasterRequiresContract,
}: {
  action: (fd: FormData) => Promise<ActionResult>;
  homes: BookingHome[];
  tasterRequiresContract: boolean;
  kits: Pick<Kit, 'id' | 'name'>[];
  booking?: Booking;
  defaults: { homeId?: string; date: string; arrival: string; visitMinutes: number };
}) {
  const [homeId, setHomeId] = useState(booking?.home_id ?? defaults.homeId ?? '');
  const [date, setDate] = useState(booking?.booking_date ?? defaults.date);
  const [arrival, setArrival] = useState(booking?.arrival_time?.slice(0, 5) ?? defaults.arrival);
  const [endTouched, setEndTouched] = useState(Boolean(booking));
  const [end, setEnd] = useState(booking?.end_time?.slice(0, 5) ?? addMinutesToTime(defaults.arrival, defaults.visitMinutes));
  const [wantConfirm, setWantConfirm] = useState(booking?.status === 'confirmed');
  const home = homes.find((c) => c.id === homeId);
  const [type, setType] = useState<'paid' | 'taster'>(booking?.type ?? (home?.isLead ? 'taster' : 'paid'));
  const blockers = home && isISODate(date) ? bookingBlockers({ date, contracts: home.contracts, licences: home.licences, type, tasterRequiresContract }) : [];
  const canConfirm = Boolean(home) && blockers.length === 0;
  const editingDone = booking && (booking.status === 'completed' || booking.status === 'cancelled');

  return (
    <DraftForm action={action} submitLabel={booking ? 'Save booking' : wantConfirm && canConfirm ? 'Save confirmed booking' : 'Save provisional booking'}>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <label className="label" htmlFor="home_id">Care home</label>
          <select id="home_id" name="home_id" required value={homeId} className="input"
            onChange={(e) => { setHomeId(e.target.value); if (homes.find((h) => h.id === e.target.value)?.isLead) setType('taster'); }}>
            <option value="">Choose…</option>
            <optgroup label="Clients">{homes.filter((h) => !h.isLead).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</optgroup>
            <optgroup label="Leads (free tasters)">{homes.filter((h) => h.isLead).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</optgroup>
          </select>
        </div>
        <div><label className="label" htmlFor="booking_date">Date</label><input id="booking_date" name="booking_date" type="date" required value={date} onChange={(e) => setDate(e.target.value)} className="input" /></div>
        <div className="grid grid-cols-2 gap-3">
          <div><label className="label" htmlFor="arrival_time">Arrive</label>
            <input id="arrival_time" name="arrival_time" type="time" required value={arrival} step={300}
              onChange={(e) => { setArrival(e.target.value); if (!endTouched && e.target.value) setEnd(addMinutesToTime(e.target.value, defaults.visitMinutes)); }} className="input" /></div>
          <div><label className="label" htmlFor="end_time">Finish</label>
            <input id="end_time" name="end_time" type="time" required value={end} step={300} onChange={(e) => { setEnd(e.target.value); setEndTouched(true); }} className="input" /></div>
        </div>
        <fieldset>
          <legend className="label">Type</legend>
          <div className="grid grid-cols-2 gap-2">
            {([['paid', 'Paid visit'], ['taster', 'Free taster']] as const).map(([v, l]) => (
              <label key={v} className="cursor-pointer">
                <input type="radio" name="type" value={v} checked={type === v} onChange={() => setType(v)} className="peer sr-only" />
                <span className="flex min-h-12 items-center justify-center rounded-lg border border-stone-300 text-sm peer-checked:border-brand-600 peer-checked:bg-brand-50 peer-checked:font-semibold peer-checked:text-brand-700 peer-focus-visible:ring-2 md:min-h-10">{l}</span>
              </label>
            ))}
          </div>
        </fieldset>
        <div>
          <label className="label" htmlFor="kit_id">Kit</label>
          <select id="kit_id" name="kit_id" defaultValue={booking?.kit_id ?? kits[0]?.id ?? ''} className="input">
            <option value="">None assigned</option>
            {kits.map((k) => <option key={k.id} value={k.id}>{k.name}</option>)}
          </select>
        </div>

        {editingDone ? (
          <input type="hidden" name="status" value={booking!.status} />
        ) : (
          <fieldset className="sm:col-span-2">
            <legend className="label">Status</legend>
            <div className="grid grid-cols-2 gap-2">
              <label className="cursor-pointer">
                <input type="radio" name="status" value="provisional" checked={!wantConfirm || !canConfirm} onChange={() => setWantConfirm(false)} className="peer sr-only" />
                <span className="flex min-h-12 items-center justify-center rounded-lg border border-stone-300 text-sm peer-checked:border-amber-500 peer-checked:bg-amber-50 peer-checked:font-semibold peer-focus-visible:ring-2 md:min-h-10">Provisional</span>
              </label>
              <label className={canConfirm ? 'cursor-pointer' : 'cursor-not-allowed'}>
                <input type="radio" name="status" value="confirmed" disabled={!canConfirm} checked={wantConfirm && canConfirm} onChange={() => setWantConfirm(true)} className="peer sr-only" />
                <span className="flex min-h-12 items-center justify-center rounded-lg border border-stone-300 text-sm peer-checked:border-emerald-600 peer-checked:bg-emerald-50 peer-checked:font-semibold peer-disabled:opacity-40 peer-focus-visible:ring-2 md:min-h-10">Confirmed</span>
              </label>
            </div>
            {home && blockers.length > 0 && (
              <div role="status" className="mt-3 rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-950">
                <p className="font-semibold">Can’t confirm yet. It can be saved as provisional.</p>
                <p className="mt-1">A booking can only be confirmed when the home has {type === 'taster' && !tasterRequiresContract ? <>a valid PVSL on file</> : <>a signed contract <em>and</em> a valid PVSL on file</>} covering the visit date. Films must only be shown under the home’s own licence.</p>
                <ul className="mt-2 list-disc space-y-1 pl-5">{blockers.map((b) => <li key={b.code}><strong>{b.message}</strong> {b.fix}</li>)}</ul>
              </div>
            )}
          </fieldset>
        )}
        <div className="sm:col-span-2"><label className="label" htmlFor="notes">Notes</label><textarea id="notes" name="notes" rows={2} defaultValue={booking?.notes ?? ''} className="input" placeholder="Parking, room, contact on the day… (no resident details)" /></div>
      </div>
    </DraftForm>
  );
}
