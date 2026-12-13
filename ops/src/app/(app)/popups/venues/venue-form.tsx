'use client';

import { useState } from 'react';
import { DraftForm } from '@/components/draft-form';
import { HIRE_BASES, VENUE_STAGES, type HireBasis } from '@/lib/domain/popups';
import { penceToInput } from '@/lib/domain/money';
import type { ActionResult } from '@/lib/actions';
import type { Venue } from '@/lib/types';

const triValue = (b: boolean | null | undefined) => (b === true ? 'yes' : b === false ? 'no' : '');

export function VenueForm({ action, venue }: { action: (fd: FormData) => Promise<ActionResult>; venue?: Venue }) {
  const [basis, setBasis] = useState<HireBasis>(venue?.hire_basis ?? 'fixed');
  const tri = (name: string, label: string, v: boolean | null | undefined) => (
    <div>
      <label className="label" htmlFor={name}>{label}</label>
      <select id={name} name={name} defaultValue={triValue(v)} className="input">
        <option value="">Not known</option><option value="yes">Yes</option><option value="no">No</option>
      </select>
    </div>
  );
  return (
    <DraftForm action={action} draftKey={venue ? `venue-${venue.id}` : 'venue-new'} submitLabel={venue ? 'Save venue' : 'Add venue'}>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="sm:col-span-2"><label className="label" htmlFor="name">Venue name</label><input id="name" name="name" required defaultValue={venue?.name} className="input" /></div>
        <div><label className="label" htmlFor="address_line1">Address</label><input id="address_line1" name="address_line1" defaultValue={venue?.address_line1 ?? ''} className="input" /></div>
        <div><label className="label" htmlFor="address_line2">Address line 2</label><input id="address_line2" name="address_line2" defaultValue={venue?.address_line2 ?? ''} className="input" /></div>
        <div><label className="label" htmlFor="town">Town</label><input id="town" name="town" defaultValue={venue?.town ?? ''} className="input" /></div>
        <div className="grid grid-cols-2 gap-3">
          <div><label className="label" htmlFor="county">County</label><input id="county" name="county" defaultValue={venue?.county ?? ''} className="input" /></div>
          <div><label className="label" htmlFor="postcode">Postcode</label><input id="postcode" name="postcode" defaultValue={venue?.postcode ?? ''} className="input" /></div>
        </div>
        <div><label className="label" htmlFor="contact_name">Contact</label><input id="contact_name" name="contact_name" defaultValue={venue?.contact_name ?? ''} className="input" /></div>
        <div><label className="label" htmlFor="phone">Phone</label><input id="phone" name="phone" type="tel" defaultValue={venue?.phone ?? ''} className="input" /></div>
        <div><label className="label" htmlFor="email">Email</label><input id="email" name="email" type="email" defaultValue={venue?.email ?? ''} className="input" /></div>
        <div><label className="label" htmlFor="website">Website</label><input id="website" name="website" defaultValue={venue?.website ?? ''} className="input" /></div>

        <div><label className="label" htmlFor="capacity">Capacity (seated)</label><input id="capacity" name="capacity" inputMode="numeric" defaultValue={venue?.capacity ?? ''} className="input" /><p className="hint">As the venue states it. Tickets can’t go above this.</p></div>
        <div>
          <label className="label" htmlFor="stage">Stage</label>
          <select id="stage" name="stage" defaultValue={venue?.stage ?? 'idea'} className="input">
            {VENUE_STAGES.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
          </select>
        </div>

        <fieldset className="sm:col-span-2">
          <legend className="label">Venue hire</legend>
          <div className="grid gap-3 sm:grid-cols-3">
            <select name="hire_basis" aria-label="How the venue is paid" value={basis} onChange={(e) => setBasis(e.target.value as HireBasis)} className="input">
              {HIRE_BASES.map((b) => <option key={b.value} value={b.value}>{b.label}</option>)}
            </select>
            {basis === 'fixed' && <input name="hire_fee" aria-label="Hire fee (£)" placeholder="Fee, e.g. 60" defaultValue={penceToInput(venue?.hire_fee_pence)} className="input" />}
            {basis === 'share' && <input name="hire_share_pct" aria-label="Venue’s share of ticket sales (%)" placeholder="Share %, e.g. 20" defaultValue={venue?.hire_share_pct ?? ''} className="input" />}
          </div>
        </fieldset>

        <div className="sm:col-span-2 rounded-lg border border-stone-200 p-3">
          <label className="flex items-start gap-3 text-sm">
            <input type="checkbox" name="premises_licence_films" defaultChecked={venue?.premises_licence_films} className="mt-1 h-5 w-5" />
            <span><strong>The venue’s premises licence covers showing films to the public</strong> (“exhibition of films”). Ask to see it. If it doesn’t, each screening needs a Temporary Event Notice. If unsure, check with the council.</span>
          </label>
          <div className="mt-3 max-w-sm"><label className="label" htmlFor="premises_licence_number">Premises licence number</label><input id="premises_licence_number" name="premises_licence_number" defaultValue={venue?.premises_licence_number ?? ''} className="input" /></div>
        </div>

        <div className="grid grid-cols-3 gap-3 sm:col-span-2">
          {tri('step_free', 'Step-free', venue?.step_free)}
          {tri('has_power', 'Power near screen', venue?.has_power)}
          {tri('blackout', 'Blackout', venue?.blackout)}
        </div>
        <div className="sm:col-span-2"><label className="label" htmlFor="notes">Notes</label><textarea id="notes" name="notes" rows={3} defaultValue={venue?.notes ?? ''} className="input" placeholder="Parking, get-in, keys, bar, who to ask on the night…" /></div>
      </div>
    </DraftForm>
  );
}
