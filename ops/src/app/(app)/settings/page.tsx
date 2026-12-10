import { ActionButton, DraftForm } from '@/components/draft-form';
import { Badge, Card, PageHeader } from '@/components/ui';
import { getSettings } from '@/lib/data';
import { penceToInput } from '@/lib/domain/money';
import { requireUser } from '@/lib/supabase/server';
import type { Kit } from '@/lib/types';
import { addKit, clearDemo, loadDemo, saveSettings, setKitActive } from './actions';

export const metadata = { title: 'Settings' };

function F({ label, name, hint, ...p }: { label: string; name: string; hint?: string } & React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <div>
      <label className="label" htmlFor={name}>{label}</label>
      <input id={name} name={name} className="input" {...p} />
      {hint && <p className="hint">{hint}</p>}
    </div>
  );
}

export default async function SettingsPage() {
  const { supabase } = await requireUser();
  const s = await getSettings(supabase);
  const [{ data: kits }, { count: demo }] = await Promise.all([
    supabase.from('kits').select('*').order('name'),
    supabase.from('homes').select('id', { count: 'exact', head: true }).eq('is_demo', true),
  ]);

  return (
    <>
      <PageHeader title="Settings" />
      <div className="space-y-5">
        <Card title="Business and defaults">
          <DraftForm action={saveSettings} submitLabel="Save settings">
            <div className="space-y-8">
              <section className="grid gap-4 sm:grid-cols-2">
                <h3 className="font-semibold sm:col-span-2">Business</h3>
                <F label="Business name" name="business_name" defaultValue={s.business_name} required />
                <F label="Email" name="business_email" type="email" defaultValue={s.business_email ?? ''} />
                <F label="Phone" name="business_phone" type="tel" defaultValue={s.business_phone ?? ''} />
                <div className="sm:col-span-2"><label className="label" htmlFor="business_address">Address</label><textarea id="business_address" name="business_address" rows={2} defaultValue={s.business_address ?? ''} className="input" /></div>
                <F label="Bank" name="bank_name" defaultValue={s.bank_name ?? ''} />
                <F label="Account name" name="bank_account_name" defaultValue={s.bank_account_name ?? ''} />
                <F label="Sort code" name="bank_sort_code" defaultValue={s.bank_sort_code ?? ''} placeholder="00-00-00" />
                <F label="Account number" name="bank_account_number" defaultValue={s.bank_account_number ?? ''} inputMode="numeric" />
              </section>

              <section className="grid gap-4 sm:grid-cols-3">
                <h3 className="font-semibold sm:col-span-3">Visits and contracts</h3>
                <F label="Default price per visit (£)" name="default_price" inputMode="decimal" defaultValue={penceToInput(s.default_price_pence)} />
                <F label="Payment terms (days)" name="default_payment_terms_days" type="number" defaultValue={s.default_payment_terms_days} />
                <F label="Default visit length (minutes)" name="default_visit_minutes" type="number" defaultValue={s.default_visit_minutes} hint="Arrival to pack-away." />
                <F label="Contract term (months)" name="contract_term_months" type="number" defaultValue={s.contract_term_months} />
                <div className="sm:col-span-3"><label className="label" htmlFor="contract_cancellation_terms">Default cancellation terms</label><textarea id="contract_cancellation_terms" name="contract_cancellation_terms" rows={3} defaultValue={s.contract_cancellation_terms} className="input" /></div>
              </section>

              <section className="space-y-3">
                <h3 className="font-semibold">Booking rule</h3>
                <p className="text-sm text-stone-600">A booking can only be confirmed when the home has a valid PVSL on file covering the visit date, and a signed contract.</p>
                <label className="flex min-h-11 items-center gap-3 text-sm">
                  <input type="checkbox" name="taster_requires_contract" defaultChecked={s.taster_requires_contract} className="h-5 w-5" />
                  Free tasters also need a signed contract (untick to allow tasters with just a valid PVSL)
                </label>
              </section>

              <section className="grid gap-4 sm:grid-cols-3">
                <h3 className="font-semibold sm:col-span-3">Alerts and reporting</h3>
                <F label="Licence alert lead times (days)" name="alert_days" defaultValue={s.alert_days.join(', ')} hint="e.g. 60, 30, 7" />
                <div>
                  <label className="label" htmlFor="filmbank_quarters">Filmbank return quarters</label>
                  <select id="filmbank_quarters" name="filmbank_quarters" defaultValue={s.filmbank_quarters} className="input">
                    <option value="calendar">Calendar (Jan–Mar, Apr–Jun…)</option>
                    <option value="licence_year">Licence year (May–Jul, Aug–Oct…)</option>
                  </select>
                  <p className="hint">Sets the quarters on Films → Filmbank return. Check with Filmbank which they want.</p>
                </div>
                <div />
                <F label="Mileage rate (£ per mile)" name="mileage_rate" inputMode="decimal" defaultValue={penceToInput(s.mileage_rate_pence)} hint="HMRC: 45p for the first 10,000 business miles." />
                <F label="Rate after 10,000 miles (£)" name="mileage_rate_after_10k" inputMode="decimal" defaultValue={penceToInput(s.mileage_rate_after_10k_pence)} hint="HMRC: 25p. Used from phase 3." />
              </section>

              <section className="grid gap-4 sm:grid-cols-3">
                <h3 className="font-semibold sm:col-span-3">Normal Shoes licence management</h3>
                <F label="Contact name" name="ns_contact_name" defaultValue={s.ns_contact_name ?? ''} />
                <F label="Contact email" name="ns_contact_email" type="email" defaultValue={s.ns_contact_email ?? ''} />
                <F label="Contact phone" name="ns_contact_phone" type="tel" defaultValue={s.ns_contact_phone ?? ''} />
                <div>
                  <label className="label" htmlFor="ns_recharge_mode">Default recharge</label>
                  <select id="ns_recharge_mode" name="ns_recharge_mode" defaultValue={s.ns_recharge_mode} className="input">
                    <option value="at_cost">At cost</option><option value="fixed_fee">Fixed fee</option><option value="none">No recharge</option>
                  </select>
                </div>
                <F label="Fixed fee (£)" name="ns_recharge_fee" inputMode="decimal" defaultValue={penceToInput(s.ns_recharge_fee_pence)} hint="Only used for “fixed fee”." />
              </section>
            </div>
          </DraftForm>
        </Card>

        <Card title="Kit">
          <ul className="mb-4 divide-y divide-stone-100">
            {((kits ?? []) as Kit[]).map((k) => (
              <li key={k.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                <div><p className="font-medium">{k.name} {!k.active && <Badge>Retired</Badge>}</p><p className="text-sm text-stone-500">{k.description}</p></div>
                <ActionButton action={setKitActive.bind(null, k.id, !k.active)}>{k.active ? 'Retire' : 'Reactivate'}</ActionButton>
              </li>
            ))}
          </ul>
          <DraftForm action={addKit} resetOnSuccess submitLabel="Add kit" className="grid gap-3 sm:grid-cols-[1fr_2fr]">
            <input name="name" required placeholder="Kit name" className="input" aria-label="Kit name" />
            <input name="description" placeholder="What’s in it" className="input" aria-label="Description" />
          </DraftForm>
          <p className="mt-3 text-xs text-stone-500">Full asset register and PAT testing arrive in phase 4.</p>
        </Card>

        <Card title="Demo data">
          <p className="mb-3 text-sm text-stone-600">Loads 3 client homes (one with a Normal Shoes-managed licence, one not yet confirmable), one lead per stage and a month of bookings. Everything is tagged so clearing removes only demo records.</p>
          <div className="flex flex-wrap gap-2">
            {demo ? (
              <ActionButton action={clearDemo} variant="danger" confirm="Remove all demo data? Your own records are kept.">Clear demo data</ActionButton>
            ) : (
              <ActionButton action={loadDemo} variant="primary">Load demo data</ActionButton>
            )}
          </div>
        </Card>
      </div>
    </>
  );
}
