'use server';

import { ok, type ActionResult } from '@/lib/actions';
import { bool, date, int, reqStr, str } from '@/lib/form';
import { check, run } from '@/lib/safe-action';
import type { ActivityType, ContactRole } from '@/lib/types';
import { CONTACT_ROUTES, type ContactRoute } from '@/lib/domain/lead-import';

function contactRoute(v: string | null): ContactRoute {
  return CONTACT_ROUTES.some((r) => r.value === v) ? (v as ContactRoute) : 'any';
}

function websiteUrl(v: string | null): string | null {
  return v && !/^https?:\/\//i.test(v) ? `https://${v}` : v;
}

export async function homeFieldsFrom(fd: FormData) {
  return {
    name: reqStr(fd, 'name', 'Home name'),
    address_line1: str(fd, 'address_line1'),
    address_line2: str(fd, 'address_line2'),
    town: str(fd, 'town'),
    county: str(fd, 'county'),
    postcode: str(fd, 'postcode')?.toUpperCase() ?? null,
    phone: str(fd, 'phone'),
    email: str(fd, 'email'),
    group_name: str(fd, 'group_name'),
    beds: int(fd, 'beds'),
    residents: int(fd, 'residents'),
    staff_count: int(fd, 'staff_count'),
    source: str(fd, 'source'),
    notes: str(fd, 'notes'),
    website: websiteUrl(str(fd, 'website')),
    contact_route: contactRoute(str(fd, 'contact_route')),
  };
}

/** Optional manager / activities coordinator captured on the new-home forms. */
export async function quickContactsFrom(fd: FormData, homeId: string) {
  const rows: { home_id: string; name: string; role: ContactRole; phone: string | null; email: string | null }[] = [];
  for (const [prefix, role] of [['manager', 'manager'], ['coordinator', 'activities_coordinator']] as const) {
    const name = str(fd, `${prefix}_name`);
    if (name) rows.push({ home_id: homeId, name, role, phone: str(fd, `${prefix}_phone`), email: str(fd, `${prefix}_email`) });
  }
  return rows;
}

export async function updateHome(homeId: string, back: string, fd: FormData): Promise<ActionResult> {
  return run(async ({ supabase }) => {
    check(await supabase.from('homes').update(await homeFieldsFrom(fd)).eq('id', homeId));
    return ok(back);
  });
}

export async function addContact(homeId: string, fd: FormData): Promise<ActionResult> {
  return run(async ({ supabase }) => {
    check(await supabase.from('contacts').insert({
      home_id: homeId,
      name: reqStr(fd, 'name', 'Name'),
      role: (str(fd, 'role') ?? 'other') as ContactRole,
      phone: str(fd, 'phone'),
      email: str(fd, 'email'),
      is_billing: bool(fd, 'is_billing'),
    }));
    return ok(undefined, 'Contact added.');
  });
}

export async function deleteContact(id: string): Promise<ActionResult> {
  return run(async ({ supabase }) => {
    check(await supabase.from('contacts').delete().eq('id', id));
    return ok();
  });
}

export async function logActivity(homeId: string, fd: FormData): Promise<ActionResult> {
  return run(async ({ supabase }) => {
    const type = (str(fd, 'type') ?? 'note') as ActivityType;
    const summary = str(fd, 'summary') ?? '';
    const follow_up_on = date(fd, 'follow_up_on');
    if (!summary && !follow_up_on) return { ok: false, error: 'Add a note or a follow-up date.' };
    // Logging new contact closes any earlier open follow-ups for this home.
    if (bool(fd, 'close_previous')) {
      check(await supabase.from('activities').update({ follow_up_done: true }).eq('home_id', homeId).eq('follow_up_done', false).not('follow_up_on', 'is', null));
    }
    check(await supabase.from('activities').insert({ home_id: homeId, type, summary, follow_up_on }));
    return ok(undefined, 'Logged.');
  });
}

export async function completeFollowUp(activityId: string): Promise<ActionResult> {
  return run(async ({ supabase }) => {
    check(await supabase.from('activities').update({ follow_up_done: true }).eq('id', activityId));
    return ok();
  });
}
