import { CONTACT_ROUTES } from '@/lib/domain/lead-import';
import type { Home } from '@/lib/types';

/** Shared care-home fields for lead, client and edit forms. */
export function HomeFields({ home, withQuickContacts = false }: { home?: Partial<Home>; withQuickContacts?: boolean }) {
  const h = home ?? {};
  const f = (name: keyof Home, label: string, props: React.InputHTMLAttributes<HTMLInputElement> = {}, cls = '') => (
    <div className={cls}>
      <label className="label" htmlFor={name}>{label}</label>
      <input id={name} name={name} className="input" defaultValue={(h[name] as string | number | null) ?? ''} {...props} />
    </div>
  );
  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        {f('name', 'Care home name', { required: true, autoComplete: 'organization' }, 'sm:col-span-2')}
        {f('address_line1', 'Address', { autoComplete: 'address-line1' }, 'sm:col-span-2')}
        {f('address_line2', 'Address line 2', { autoComplete: 'address-line2' }, 'sm:col-span-2')}
        {f('town', 'Town', { autoComplete: 'address-level2' })}
        {f('county', 'County')}
        {f('postcode', 'Postcode', { autoComplete: 'postal-code', autoCapitalize: 'characters' })}
        {f('phone', 'Phone', { type: 'tel', inputMode: 'tel' })}
        {f('email', 'Email', { type: 'email' }, 'sm:col-span-2')}
        <div className="sm:col-span-2">
          <label className="label" htmlFor="contact_route">How to contact</label>
          <select id="contact_route" name="contact_route" className="input" defaultValue={h.contact_route ?? 'any'}>
            {CONTACT_ROUTES.map((r) => <option key={r.value} value={r.value}>{r.label}: {r.hint}</option>)}
          </select>
        </div>
        {f('website', 'Website', { inputMode: 'url', placeholder: 'www.example.co.uk' }, 'sm:col-span-2')}
        {f('group_name', 'Group / chain')}
        {f('source', 'Source', { placeholder: 'e.g. referral, cold call, event', list: 'sources' })}
        <datalist id="sources">
          <option value="Referral" /><option value="Cold call" /><option value="Email" /><option value="Event" /><option value="Website" /><option value="Group introduction" />
        </datalist>
        {f('beds', 'Beds', { type: 'number', inputMode: 'numeric', min: 0 })}
        {f('residents', 'Residents (approx.)', { type: 'number', inputMode: 'numeric', min: 0 })}
        {f('staff_count', 'Staff (approx.)', { type: 'number', inputMode: 'numeric', min: 0 })}
      </div>
      {withQuickContacts && (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <p className="text-sm font-semibold sm:col-span-3">Manager</p>
          <input name="manager_name" placeholder="Name" className="input" aria-label="Manager name" />
          <input name="manager_phone" placeholder="Phone" type="tel" className="input" aria-label="Manager phone" />
          <input name="manager_email" placeholder="Email" type="email" className="input" aria-label="Manager email" />
          <p className="text-sm font-semibold sm:col-span-3">Activities coordinator</p>
          <input name="coordinator_name" placeholder="Name" className="input" aria-label="Activities coordinator name" />
          <input name="coordinator_phone" placeholder="Phone" type="tel" className="input" aria-label="Activities coordinator phone" />
          <input name="coordinator_email" placeholder="Email" type="email" className="input" aria-label="Activities coordinator email" />
        </div>
      )}
      <div>
        <label className="label" htmlFor="notes">Notes</label>
        <textarea id="notes" name="notes" rows={3} className="input" defaultValue={h.notes ?? ''} />
        <p className="hint">Staff and home details only. Never record anything about residents.</p>
      </div>
    </div>
  );
}
