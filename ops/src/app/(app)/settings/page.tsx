import Link from 'next/link';
import { ActionButton, DraftForm } from '@/components/draft-form';
import { Badge, Card, PageHeader } from '@/components/ui';
import { getSettings } from '@/lib/data';
import { penceToInput } from '@/lib/domain/money';
import { requireUser } from '@/lib/supabase/server';
import { clearDemo, loadDemo, removeLogo, saveLogo, saveSettings } from './actions';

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
  const { count: demo } = await supabase.from('homes').select('id', { count: 'exact', head: true }).eq('is_demo', true);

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
                <F label="Rate after 10,000 miles (£)" name="mileage_rate_after_10k" inputMode="decimal" defaultValue={penceToInput(s.mileage_rate_after_10k_pence)} hint="HMRC: 25p." />
              </section>

              <section className="grid gap-4 sm:grid-cols-3">
                <h3 className="font-semibold sm:col-span-3">Equipment, insurance and DBS</h3>
                <F label="PAT test every (months)" name="pat_interval_months" type="number" defaultValue={s.pat_interval_months} hint="Default for items without their own interval. 12 is usual for portable kit." />
                <F label="DBS counts as current for (months)" name="dbs_recheck_months" type="number" defaultValue={s.dbs_recheck_months} hint="Many care homes ask for a check within 3 years (36), unless you’re on the Update Service." />
                <F label="Public liability cover homes expect (£)" name="required_public_liability" defaultValue={String(s.required_public_liability_pence / 100)} hint="Usually 5,000,000. Lower cover is flagged." />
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

        <Card title="Logo">
          <div className="flex flex-wrap items-start gap-5">
            <div className="flex h-20 w-48 items-center justify-center rounded-lg border border-dashed border-stone-300 bg-white p-2">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={s.logo_path ? `/files?path=${encodeURIComponent(s.logo_path)}` : '/logo.png'} alt="Current logo" className="max-h-full max-w-full object-contain" />
            </div>
            <div className="min-w-0 flex-1">
              <p className="mb-3 text-sm text-stone-600">{s.logo_path ? 'Using your uploaded logo.' : 'Using the built-in Normal Shoes logo. Upload a different one to replace it.'}</p>
              <DraftForm action={saveLogo} submitLabel={s.logo_path ? 'Replace logo' : 'Upload logo'}>
                <label className="label" htmlFor="logo">PNG or JPEG, under 1 MB</label>
                <input id="logo" name="logo" type="file" accept="image/png,image/jpeg" required
                  className="block w-full text-sm file:mr-3 file:min-h-11 file:rounded-lg file:border-0 file:bg-brand-50 file:px-4 file:font-semibold file:text-brand-700" />
                <p className="hint">Shown at the top of invoices, booking agreements and compliance packs. A wide logo on a white or clear background works best.</p>
              </DraftForm>
              {s.logo_path && <div className="mt-3"><ActionButton action={removeLogo} variant="danger" confirm="Remove the uploaded logo? The built-in Normal Shoes logo will be used again.">Use the built-in logo</ActionButton></div>}
            </div>
          </div>
        </Card>

        <Card title="Backup and export">
          <p className="mb-3 text-sm text-stone-600">Download everything in the app as a zip of spreadsheets (CSV), one per table, to keep for your records or give to your accountant. Uploaded files (contracts, licences, receipts, certificates) aren’t included: download those from Supabase → Storage. The README explains a full database backup.</p>
          <a href="/settings/export" className="inline-flex min-h-11 items-center rounded-lg bg-brand-600 px-4 text-sm font-semibold text-white hover:bg-brand-700 md:min-h-9">Download all data (.zip)</a>
          <p className="mt-3 text-xs text-stone-500">For your tax return, use <Link className="link" href="/reports">Reports → Profit and loss</Link> instead: it adds everything up by tax year.</p>
        </Card>

        <Card title="Kit and equipment">
          <p className="text-sm text-stone-600">Kits, equipment and PAT tests are under <Link className="link" href="/equipment?tab=kits">Equipment</Link>. Insurance and DBS are under <Link className="link" href="/compliance?tab=insurance">Compliance</Link>.</p>
        </Card>

        <Card title="Demo data">
          <p className="mb-3 text-sm text-stone-600">Loads 3 client homes (one with a Normal Shoes-managed licence, one not yet confirmable), one lead per stage, a month of bookings with visit logs, invoices and expenses, and equipment with PAT tests, insurance and a DBS check. Everything is tagged so clearing removes only demo records.</p>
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
