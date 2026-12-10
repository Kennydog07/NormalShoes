'use server';

import { fail, ok, type ActionResult } from '@/lib/actions';
import { date, str } from '@/lib/form';
import { check, run } from '@/lib/safe-action';
import { stageLabel, type LeadStage } from '@/lib/types';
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
