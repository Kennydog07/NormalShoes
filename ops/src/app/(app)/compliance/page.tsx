import { ActionButton, DraftForm } from '@/components/draft-form';
import { Alert, Badge, Card, Empty, Field, PageHeader, Tabs } from '@/components/ui';
import { getSettings } from '@/lib/data';
import { fmtDate, todayLondon } from '@/lib/domain/dates';
import { DBS_LEVELS, INSURANCE_KINDS, bestDbs, currentPublicLiability, dbsLevelLabel, dbsStatus, fmtCover, insuranceKindLabel, policyCurrent, policyRenewed } from '@/lib/domain/kit-compliance';
import { fmtMoney, penceToInput } from '@/lib/domain/money';
import { homeDirectory } from '@/lib/homes';
import { dbsChecks, policies } from '@/lib/kit';
import { requireUser } from '@/lib/supabase/server';
import type { DbsCheck, InsurancePolicy } from '@/lib/types';
import { deleteDbs, deletePolicy, markDbsChecked, recordPremiumExpense, saveDbs, savePolicy } from './actions';

export const metadata = { title: 'Compliance' };

const TABS = [
  { key: 'pack', label: 'Compliance pack' },
  { key: 'insurance', label: 'Insurance' },
  { key: 'dbs', label: 'DBS' },
];
const fileInput = 'block w-full text-sm file:mr-3 file:min-h-11 file:rounded-lg file:border-0 file:bg-brand-50 file:px-4 file:font-semibold file:text-brand-700';

export default async function CompliancePage({ searchParams }: { searchParams: Promise<{ tab?: string; edit?: string; home?: string }> }) {
  const sp = await searchParams;
  const tab = TABS.some((t) => t.key === sp.tab) ? sp.tab! : 'pack';
  const { supabase } = await requireUser();
  const settings = await getSettings(supabase);
  const today = todayLondon();
  const [pols, checks] = await Promise.all([policies(supabase), dbsChecks(supabase)]);

  return (
    <>
      <PageHeader title="Compliance" subtitle="Your insurance and DBS, and a pack to send care homes that ask for paperwork." />
      <Tabs active={tab} tabs={TABS.map((t) => ({ ...t, href: `/compliance?tab=${t.key}` }))} />
      {tab === 'pack' && <Pack />}
      {tab === 'insurance' && <Insurance />}
      {tab === 'dbs' && <Dbs />}
    </>
  );

  async function Pack() {
    const homes = (await homeDirectory(supabase)).filter((h) => h.clientStatus === 'active' || h.leadId);
    const pl = currentPublicLiability(pols, today);
    const dbs = bestDbs(checks, today, settings.dbs_recheck_months);
    return (
      <div className="grid gap-5 lg:grid-cols-[1fr_22rem]">
        <Card title="Make a compliance pack">
          <form action="/compliance/pack" method="get" className="space-y-4">
            <Field label="For" name="home" hint="Pick a home to add its licence and agreement, and the kit booked for it.">
              <select id="home" name="home" defaultValue={sp.home ?? ''} className="input">
                <option value="">No particular home (general pack)</option>
                {homes.map((h) => <option key={h.id} value={h.id}>{h.name}{h.clientStatus ? '' : ' (lead)'}</option>)}
              </select>
            </Field>
            <fieldset className="space-y-1">
              <legend className="label">Attach copies of</legend>
              {[
                ['ins', 'Insurance certificates', true],
                ['pat', 'PAT certificates', true],
                ['lic', 'The home’s screening licence', true],
                ['con', 'The signed booking agreement', false],
                ['dbs', 'DBS certificate (it holds your personal details; the summary always gives its number and date)', false],
              ].map(([k, label, on]) => (
                <label key={k as string} className="flex min-h-11 items-center gap-3 text-sm md:min-h-8">
                  <input type="checkbox" name={k as string} defaultChecked={on as boolean} className="h-5 w-5" />{label}
                </label>
              ))}
            </fieldset>
            <button className="inline-flex min-h-12 w-full items-center justify-center rounded-lg bg-brand-600 px-5 font-semibold text-white hover:bg-brand-700 sm:w-auto md:min-h-10 md:text-sm">Download pack (PDF)</button>
          </form>
        </Card>
        <Card title="What it will say">
          <ul className="space-y-2 text-sm">
            <li>{pl ? <>Public liability: <b>{pl.insurer}</b>, {fmtCover(pl.cover_pence) || 'cover not entered'}, to {fmtDate(pl.end_date)}{!pl.certificate_path && <> <Badge tone="amber">No certificate</Badge></>}</> : <span className="text-red-700">No current public liability insurance.</span>}</li>
            <li>{dbs ? <>DBS: {dbsLevelLabel(dbs.level)}, issued {fmtDate(dbs.issued_on)}{dbs.status.daysLeft < 0 && <> <Badge tone="red">Out of date</Badge></>}</> : <span className="text-red-700">No DBS check on record.</span>}</li>
            <li>Equipment: every in-service item in the kit, with its PAT dates. Items that are failed or overdue are marked as not taken to visits.</li>
          </ul>
        </Card>
      </div>
    );
  }

  function PolicyForm({ p }: { p?: InsurancePolicy }) {
    return (
      <DraftForm action={savePolicy.bind(null, p?.id ?? null)} draftKey={`policy:${p?.id ?? 'new'}`} resetOnSuccess={!p} submitLabel={p ? 'Save policy' : 'Add policy'} className="space-y-3">
        <div className="grid grid-cols-2 gap-3">
          <Field label="Type" name="kind">
            <select id="kind" name="kind" defaultValue={p?.kind ?? 'public_liability'} className="input">{INSURANCE_KINDS.map((k) => <option key={k.value} value={k.value}>{k.label}</option>)}</select>
          </Field>
          <Field label="Insurer" name="insurer"><input id="insurer" name="insurer" defaultValue={p?.insurer ?? ''} className="input" required /></Field>
          <Field label="Policy number" name="policy_number"><input id="policy_number" name="policy_number" defaultValue={p?.policy_number ?? ''} className="input" /></Field>
          <Field label="Cover (£)" name="cover" hint="e.g. 5m or 5,000,000"><input id="cover" name="cover" defaultValue={p?.cover_pence != null ? fmtCover(p.cover_pence).replace('£', '') : ''} className="input" /></Field>
          <Field label="Starts" name="start_date"><input id="start_date" name="start_date" type="date" defaultValue={p?.start_date ?? today} className="input" required /></Field>
          <Field label="Ends" name="end_date"><input id="end_date" name="end_date" type="date" defaultValue={p?.end_date ?? ''} className="input" required /></Field>
          <Field label="Premium (£)" name="premium"><input id="premium" name="premium" inputMode="decimal" defaultValue={penceToInput(p?.premium_pence)} className="input" /></Field>
        </div>
        <Field label={p?.certificate_path ? 'Replace certificate' : 'Certificate'} name="certificate" hint="PDF or photo."><input id="certificate" name="certificate" type="file" accept="image/*,application/pdf" className={fileInput} /></Field>
        <Field label="Notes" name="notes"><input id="notes" name="notes" defaultValue={p?.notes ?? ''} className="input" /></Field>
      </DraftForm>
    );
  }

  async function Insurance() {
    const { data: exp } = await supabase.from('expenses').select('policy_id').not('policy_id', 'is', null);
    const expensed = new Set((exp ?? []).map((e) => e.policy_id as string));
    const editing = pols.find((p) => p.id === sp.edit);
    const pl = currentPublicLiability(pols, today);
    return (
      <div className="grid gap-5 lg:grid-cols-[1fr_24rem]">
        <div className="space-y-4">
          {!pl && <Alert tone="red" title="No current public liability insurance">Care homes will ask for it. Add your policy and its certificate.</Alert>}
          {pl && pl.cover_pence != null && pl.cover_pence < settings.required_public_liability_pence && <Alert tone="amber">Your public liability cover ({fmtCover(pl.cover_pence)}) is below the {fmtCover(settings.required_public_liability_pence)} set in Settings.</Alert>}
          <Card title="Policies">
            {pols.length === 0 ? <Empty>No policies yet.</Empty> : (
              <ul className="divide-y divide-stone-100">
                {pols.map((p) => {
                  const live = policyCurrent(p, today);
                  return (
                    <li key={p.id} className="py-3 text-sm">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div>
                          <p className="font-semibold">{insuranceKindLabel(p.kind)} · {p.insurer} {live ? <Badge tone="green">Current</Badge> : p.start_date > today ? <Badge tone="blue">Starts {fmtDate(p.start_date)}</Badge> : <Badge>{policyRenewed(p, pols) ? 'Renewed' : 'Ended'}</Badge>}{p.is_demo && <> <Badge tone="purple">Demo</Badge></>}</p>
                          <p className="text-stone-600">{[p.policy_number, fmtCover(p.cover_pence) && `${fmtCover(p.cover_pence)} cover`, `${fmtDate(p.start_date)} – ${fmtDate(p.end_date)}`, p.premium_pence != null && `premium ${fmtMoney(p.premium_pence)}`].filter(Boolean).join(' · ')}</p>
                          {p.certificate_path ? <a className="underline" target="_blank" rel="noopener" href={`/files?path=${encodeURIComponent(p.certificate_path)}`}>Certificate</a> : <Badge tone="amber">No certificate</Badge>}
                        </div>
                        <div className="flex flex-wrap gap-2">
                          <a href={`/compliance?tab=insurance&edit=${p.id}`} className="inline-flex min-h-11 items-center rounded-lg border border-stone-300 px-4 text-sm font-semibold md:min-h-9">Edit</a>
                          {p.premium_pence ? (expensed.has(p.id) ? null : <ActionButton action={recordPremiumExpense.bind(null, p.id)}>Add premium to expenses</ActionButton>) : null}
                          <ActionButton action={deletePolicy.bind(null, p.id)} variant="danger" confirm="Delete this policy and its certificate?">Delete</ActionButton>
                        </div>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </Card>
        </div>
        <Card title={editing ? 'Edit policy' : 'Add a policy'}>
          <PolicyForm key={editing?.id ?? 'new'} p={editing} />
        </Card>
      </div>
    );
  }

  function DbsForm({ d }: { d?: DbsCheck }) {
    return (
      <DraftForm action={saveDbs.bind(null, d?.id ?? null)} draftKey={`dbs:${d?.id ?? 'new'}`} resetOnSuccess={!d} submitLabel={d ? 'Save' : 'Add DBS check'} className="space-y-3">
        <div className="grid grid-cols-2 gap-3">
          <Field label="Name on certificate" name="person_name"><input id="person_name" name="person_name" defaultValue={d?.person_name ?? settings.ns_contact_name ?? 'Callum'} className="input" required /></Field>
          <Field label="Level" name="level">
            <select id="level" name="level" defaultValue={d?.level ?? 'enhanced'} className="input">{DBS_LEVELS.map((l) => <option key={l.value} value={l.value}>{l.label}</option>)}</select>
          </Field>
          <Field label="Workforce" name="workforce"><input id="workforce" name="workforce" defaultValue={d?.workforce ?? 'Adult'} className="input" /></Field>
          <Field label="Certificate number" name="certificate_number"><input id="certificate_number" name="certificate_number" defaultValue={d?.certificate_number ?? ''} inputMode="numeric" className="input" /></Field>
          <Field label="Issued on" name="issued_on"><input id="issued_on" name="issued_on" type="date" max={today} defaultValue={d?.issued_on ?? ''} className="input" required /></Field>
          <Field label="Last status check" name="last_checked_on"><input id="last_checked_on" name="last_checked_on" type="date" max={today} defaultValue={d?.last_checked_on ?? ''} className="input" /></Field>
        </div>
        <label className="flex min-h-11 items-center gap-3 text-sm"><input type="checkbox" name="update_service" defaultChecked={d?.update_service} className="h-5 w-5" />On the DBS Update Service</label>
        <Field label="Update Service renews on" name="update_service_renews_on"><input id="update_service_renews_on" name="update_service_renews_on" type="date" defaultValue={d?.update_service_renews_on ?? ''} className="input" /></Field>
        <Field label={d?.certificate_path ? 'Replace certificate copy' : 'Certificate copy (optional)'} name="certificate"><input id="certificate" name="certificate" type="file" accept="image/*,application/pdf" className={fileInput} /></Field>
        <Field label="Notes" name="notes"><input id="notes" name="notes" defaultValue={d?.notes ?? ''} className="input" /></Field>
      </DraftForm>
    );
  }

  function Dbs() {
    const editing = checks.find((d) => d.id === sp.edit);
    const best = bestDbs(checks, today, settings.dbs_recheck_months);
    return (
      <div className="grid gap-5 lg:grid-cols-[1fr_24rem]">
        <Card title="DBS checks">
          <p className="mb-3 text-sm text-stone-600">Treated as current for {settings.dbs_recheck_months} months from issue (change in Settings), or while the Update Service subscription is renewed.</p>
          {checks.length === 0 ? <Empty>No DBS checks yet.</Empty> : (
            <ul className="divide-y divide-stone-100">
              {checks.map((d) => {
                const st = dbsStatus(d, today, settings.dbs_recheck_months);
                return (
                  <li key={d.id} className="py-3 text-sm">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <p className="font-semibold">{dbsLevelLabel(d.level)} · {d.person_name} {st.daysLeft < 0 ? <Badge tone="red">Out of date</Badge> : best?.id === d.id ? <Badge tone="green">Current</Badge> : <Badge>Older</Badge>}{d.is_demo && <> <Badge tone="purple">Demo</Badge></>}</p>
                        <p className="text-stone-600">{[d.certificate_number && `No. ${d.certificate_number}`, `issued ${fmtDate(d.issued_on)}`, `${st.viaUpdateService ? 'Update Service renews' : 'renew by'} ${fmtDate(st.validUntil)}`, d.last_checked_on && `status checked ${fmtDate(d.last_checked_on)}`].filter(Boolean).join(' · ')}</p>
                        {d.certificate_path && <a className="underline" target="_blank" rel="noopener" href={`/files?path=${encodeURIComponent(d.certificate_path)}`}>Certificate copy</a>}
                      </div>
                      <div className="flex flex-wrap gap-2">
                        {d.update_service && <ActionButton action={markDbsChecked.bind(null, d.id)}>Checked today</ActionButton>}
                        <a href={`/compliance?tab=dbs&edit=${d.id}`} className="inline-flex min-h-11 items-center rounded-lg border border-stone-300 px-4 text-sm font-semibold md:min-h-9">Edit</a>
                        <ActionButton action={deleteDbs.bind(null, d.id)} variant="danger" confirm="Delete this DBS record?">Delete</ActionButton>
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </Card>
        <Card title={editing ? 'Edit DBS check' : 'Add a DBS check'}>
          <DbsForm key={editing?.id ?? 'new'} d={editing} />
        </Card>
      </div>
    );
  }
}
