'use server';

import { fail, ok, type ActionResult } from '@/lib/actions';
import { bool, date, str } from '@/lib/form';
import { check, run } from '@/lib/safe-action';
import { stageLabel, type LeadStage } from '@/lib/types';
import { homeKey, parseLeadSheet, planImport } from '@/lib/domain/lead-import';
import { readSpreadsheet } from '@/lib/sheet-reader';
import { homeFieldsFrom, quickContactsFrom } from '../homes/actions';

export async function createLead(fd: FormData): Promise<ActionResult> {
  return run(async ({ supabase }) => {
    const home = check(await supabase.from('homes').insert(await homeFieldsFrom(fd)).select('id').single());
    const contacts = await quickContactsFrom(fd, home.id);
    if (contacts.length) check(await supabase.from('contacts').insert(contacts));
    const lead = check(await supabase.from('leads').insert({ home_id: home.id, stage: 'new' }).select('id').single());
    const follow_up_on = date(fd, 'follow_up_on');
    check(await supabase.from('activities').insert({ home_id: home.id, type: 'note', summary: 'Lead created', follow_up_on }));
    return ok(`/leads/${lead.id}`);
  });
}

export async function setLeadStage(leadId: string, stage: LeadStage, lostReason?: string | null): Promise<ActionResult> {
  return run(async ({ supabase }) => {
    if (stage === 'lost' && !lostReason?.trim()) return fail('Please give a reason when marking a lead as lost.');
    const lead = check(await supabase.from('leads').select('home_id, stage').eq('id', leadId).single());
    if (lead.stage === stage) return ok();
    check(await supabase.from('leads').update({
      stage, stage_changed_at: new Date().toISOString(), lost_reason: stage === 'lost' ? lostReason!.trim() : null,
    }).eq('id', leadId));
    check(await supabase.from('activities').insert({
      home_id: lead.home_id, type: 'stage_change',
      summary: `${stageLabel(lead.stage)} → ${stageLabel(stage)}${stage === 'lost' ? `: ${lostReason}` : ''}`,
    }));
    return ok();
  });
}

export async function setLeadStageForm(leadId: string, fd: FormData): Promise<ActionResult> {
  return setLeadStage(leadId, str(fd, 'stage') as LeadStage, str(fd, 'lost_reason'));
}

export async function convertLead(leadId: string): Promise<ActionResult> {
  return run(async ({ supabase }) => {
    const clientId = check(await supabase.rpc('convert_lead_to_client', { p_lead: leadId })) as string;
    return ok(`/clients/${clientId}`);
  });
}

export async function deleteLead(leadId: string): Promise<ActionResult> {
  return run(async ({ supabase }) => {
    const lead = check(await supabase.from('leads').select('home_id').eq('id', leadId).single());
    const { count } = await supabase.from('clients').select('id', { count: 'exact', head: true }).eq('home_id', lead.home_id);
    if (count) return fail('This home is already a client, so it cannot be deleted from Leads.');
    check(await supabase.from('homes').delete().eq('id', lead.home_id));
    return ok('/leads');
  });
}

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** Adds every care home in an uploaded .xlsx or .csv list as a new lead. Re-importing the same list adds nothing. */
export async function importLeads(fd: FormData): Promise<ActionResult> {
  return run(async ({ supabase }) => {
    const file = fd.get('file');
    if (!(file instanceof File) || file.size === 0) return fail('Choose a spreadsheet (.xlsx or .csv) to import.');
    if (file.size > 5 * 1024 * 1024) return fail('That file is over 5 MB. Please import a smaller list.');
    let parsed;
    try {
      parsed = parseLeadSheet(readSpreadsheet(file.name, new Uint8Array(await file.arrayBuffer())), str(fd, 'source') ?? 'CQC care home list');
    } catch (e) {
      return fail((e as Error).message);
    }
    if (parsed.leads.length > 1000) return fail('That list has over 1,000 homes. Please split it into smaller files.');

    const existing = check(await supabase.from('homes').select('name, postcode, cqc_location_id')) as { name: string; postcode: string | null; cqc_location_id: string | null }[];
    const plan = planImport(parsed.leads, existing, bool(fd, 'include_all'));
    const skipped = [
      plan.notOlderPeople && `${plural(plan.notOlderPeople, 'home')} not registered for older people`,
      plan.alreadyIn && `${plural(plan.alreadyIn, 'home')} already in the app`,
    ].filter(Boolean).join(' and ');
    if (plan.add.length === 0) return fail(`Nothing new to import${skipped ? `: skipped ${skipped}` : ''}.`);

    const added: string[] = [];
    try {
      for (let i = 0; i < plan.add.length; i += 100) {
        const batch = plan.add.slice(i, i + 100);
        const homes = check(await supabase.from('homes').insert(batch.map((l) => l.home), { defaultToNull: false })
          .select('id, name, postcode')) as { id: string; name: string; postcode: string | null }[];
        const ids = new Map(homes.map((h) => [homeKey(h.name, h.postcode), h.id]));
        added.push(...homes.map((h) => h.id));
        const idOf = (l: (typeof batch)[number]) => ids.get(homeKey(l.home.name, l.home.postcode))!;
        const contacts = batch.flatMap((l) => l.contacts.map((c) => ({ home_id: idOf(l), name: c.name, role: c.role })));
        if (contacts.length) check(await supabase.from('contacts').insert(contacts, { defaultToNull: false }));
        check(await supabase.from('leads').insert(batch.map((l) => ({ home_id: idOf(l), stage: 'new' })), { defaultToNull: false }));
        check(await supabase.from('activities').insert(batch.map((l) => ({
          home_id: idOf(l), type: 'note', summary: `Imported from ${file.name}`,
        })), { defaultToNull: false }));
      }
    } catch (e) {
      // Leave nothing half-imported: removing the homes removes their contacts, leads and notes too.
      if (added.length) await supabase.from('homes').delete().in('id', added);
      throw e;
    }

    const phoneOnly = plan.add.filter((l) => l.home.contact_route === 'phone_only').length;
    const checkFirst = plan.add.filter((l) => l.home.contact_route === 'check_first').length;
    const flags = [phoneOnly && `${phoneOnly} phone only`, checkFirst && `${checkFirst} to check before emailing`].filter(Boolean).join(', ');
    return ok(undefined, `Added ${plural(plan.add.length, 'lead')}${flags ? ` (${flags})` : ''}.${skipped ? ` Skipped ${skipped}.` : ''}`);
  });
}
