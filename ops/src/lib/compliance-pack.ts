import 'server-only';
import { renderToBuffer } from '@react-pdf/renderer';
import type { SupabaseClient } from '@supabase/supabase-js';
import { createElement } from 'react';
import { getSettings } from './data';
import { todayLondon } from './domain/dates';
import { bestDbs, dbsLevelLabel, equipmentCategoryLabel, fmtCover, insuranceKindLabel, policyCurrent, unsafeForVisit } from './domain/kit-compliance';
import { countsAsPvsl } from './domain/licence';
import { assemblePack, type PackFile } from './domain/pack-assemble';
import { dbsChecks, equipmentList, policies } from './kit';
import { CompliancePackPdf, type PackInput } from './pdf/compliance-pack-pdf';
import { homeAddress, type Contract, type Home, type Kit, type Licence } from './types';
import { loadLogo } from './logo';

export interface PackOptions { homeId: string | null; insurance: boolean; pat: boolean; licence: boolean; dbs: boolean; contract: boolean }

export async function buildCompliancePack(supabase: SupabaseClient, o: PackOptions): Promise<{ pdf: Uint8Array; filename: string }> {
  const today = todayLondon();
  const settings = await getSettings(supabase);
  const [items, pols, checks, { data: kitRows }] = await Promise.all([
    equipmentList(supabase, today, settings.pat_interval_months), policies(supabase), dbsChecks(supabase),
    supabase.from('kits').select('*').order('name'),
  ]);
  const kits = (kitRows ?? []) as Kit[];

  let home: Home | null = null;
  let licence: Licence | null = null;
  let contract: Contract | null = null;
  let kitIds: string[] = [];
  if (o.homeId) {
    const [{ data: h }, { data: lic }, { data: con }, { data: bk }] = await Promise.all([
      supabase.from('homes').select('*').eq('id', o.homeId).single<Home>(),
      supabase.from('licences').select('*').eq('home_id', o.homeId).order('expiry_date', { ascending: false }),
      supabase.from('contracts').select('*, clients!inner(home_id)').eq('clients.home_id', o.homeId).eq('status', 'signed').order('term_start', { ascending: false }),
      supabase.from('bookings').select('kit_id').eq('home_id', o.homeId).neq('status', 'cancelled').gte('booking_date', today).not('kit_id', 'is', null),
    ]);
    home = h;
    const pvsl = ((lic ?? []) as Licence[]).filter(countsAsPvsl);
    licence = pvsl.find((l) => l.start_date <= today && l.expiry_date >= today) ?? pvsl.find((l) => l.start_date > today) ?? null;
    contract = ((con ?? []) as Contract[]).find((c) => c.term_start <= today && (!c.term_end || c.term_end >= today)) ?? ((con ?? []) as Contract[])[0] ?? null;
    kitIds = [...new Set((bk ?? []).map((b) => b.kit_id as string))];
  }
  if (!kitIds.length) kitIds = kits.filter((k) => k.active).map((k) => k.id);

  const current = pols.filter((p) => policyCurrent(p, today)).sort((a, b) => (a.kind === 'public_liability' ? -1 : b.kind === 'public_liability' ? 1 : 0));
  const dbs = bestDbs(checks, today, settings.dbs_recheck_months);
  const packKits = kitIds.map((id) => kits.find((k) => k.id === id)).filter((k): k is Kit => Boolean(k)).map((k) => ({
    kit: k,
    items: items.filter((i) => i.kit_id === k.id && i.status !== 'retired'),
  })).filter((k) => k.items.length);

  // Files to attach, in the order they're listed.
  const wanted: { label: string; path: string }[] = [];
  if (o.insurance) for (const p of current) if (p.certificate_path) wanted.push({ label: `${insuranceKindLabel(p.kind)} insurance certificate (${p.insurer})`, path: p.certificate_path });
  if (o.dbs && dbs?.certificate_path) wanted.push({ label: 'DBS certificate', path: dbs.certificate_path });
  if (o.pat) {
    const seen = new Set<string>();
    for (const k of packKits) for (const i of k.items) {
      const t = i.pat_tests.find((x) => x.certificate_path);
      if (t?.certificate_path && !seen.has(t.certificate_path)) { seen.add(t.certificate_path); wanted.push({ label: `PAT certificate, ${t.tested_on.split('-').reverse().join('/')}`, path: t.certificate_path }); }
    }
  }
  if (o.licence && licence?.copy_file_path) wanted.push({ label: 'Screening licence (PVSL) copy', path: licence.copy_file_path });
  if (o.contract && contract?.signed_file_path) wanted.push({ label: 'Signed booking agreement', path: contract.signed_file_path });

  const files: PackFile[] = [];
  const missing: { label: string; reason: string }[] = [];
  for (const w of wanted) {
    const { data, error } = await supabase.storage.from('documents').download(w.path);
    if (error || !data) { missing.push({ label: w.label, reason: 'the file couldn’t be found' }); continue; }
    files.push({ label: w.label, bytes: new Uint8Array(await data.arrayBuffer()), contentType: data.type || '' });
  }

  const logo = await loadLogo(supabase, settings.logo_path);
  const input = (failed: { label: string; reason: string }[]): PackInput => ({
    business: { name: settings.business_name, address: settings.business_address, email: settings.business_email, phone: settings.business_phone, logo },
    preparedOn: today,
    home: home ? { name: home.name, address: homeAddress(home) } : null,
    insurance: current.map((p) => ({ kind: insuranceKindLabel(p.kind), insurer: p.insurer, policyNumber: p.policy_number, cover: fmtCover(p.cover_pence), start: p.start_date, end: p.end_date })),
    dbs: dbs ? { name: dbs.person_name, level: dbsLevelLabel(dbs.level), workforce: dbs.workforce, number: dbs.certificate_number, issued: dbs.issued_on, updateService: dbs.update_service, renews: dbs.update_service_renews_on, lastChecked: dbs.last_checked_on } : null,
    kits: packKits.map((k) => ({
      name: k.kit.name,
      items: k.items.map((i) => ({
        name: i.name,
        detail: [equipmentCategoryLabel(i.category), i.make, i.model].filter(Boolean).join(' · '),
        lastTest: i.needs_pat ? i.pat.lastTest?.tested_on ?? null : null,
        result: i.needs_pat ? (i.pat.lastTest ? (i.pat.lastTest.result === 'pass' ? 'Pass' : 'Fail') : '—') : null,
        nextDue: i.needs_pat ? i.pat.nextDue : null,
        flag: !i.needs_pat ? null : unsafeForVisit(i.pat) ? 'Not taken to visits until it passes a retest' : null,
      })),
    })),
    licence: licence ? { holder: licence.holder_name, number: licence.licence_number, start: licence.start_date, end: licence.expiry_date, managedBy: licence.managed_by === 'normal_shoes' ? `${settings.business_name}, on the home’s behalf` : 'The home' } : null,
    contract: contract ? { signedOn: contract.signed_on, start: contract.term_start, end: contract.term_end } : null,
    attachments: [
      ...wanted.map((w) => {
        const f = [...missing, ...failed].find((x) => x.label === w.label);
        return { label: w.label, attached: !f, reason: f?.reason };
      }),
    ],
  });
  const render = async (failed: { label: string; reason: string }[]) =>
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    new Uint8Array(await renderToBuffer(createElement(CompliancePackPdf, { p: input(failed) }) as any));
  // First pass finds files that can't be attached; if any, re-render so the summary says so.
  let result = await assemblePack(await render([]), files);
  if (result.failed.length) result = await assemblePack(await render(result.failed), files.filter((f) => !result.failed.some((x) => x.label === f.label)));
  const filename = `Compliance pack${home ? ` - ${home.name}` : ''} - ${today}.pdf`.replace(/[^\w .-]/g, '');
  return { pdf: result.pdf, filename };
}
