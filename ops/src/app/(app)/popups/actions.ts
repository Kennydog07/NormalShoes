'use server';

import { fail, ok, type ActionResult } from '@/lib/actions';
import { todayLondon } from '@/lib/domain/dates';
import { AGE_RATINGS, HIRE_BASES, RISK_CHECKS, VENUE_STAGES, type EventStatus } from '@/lib/domain/popups';
import { uploadDocument } from '@/lib/files';
import { FormError, bool, date, int, pence, reqDate, reqStr, str, time } from '@/lib/form';
import { check, run } from '@/lib/safe-action';

// ---------------------------------------------------------------------------
// Venues
// ---------------------------------------------------------------------------
function pct(fd: FormData, k: string, label: string): number | null {
  const s = str(fd, k);
  if (s == null) return null;
  const n = Number(s.replace('%', ''));
  if (!Number.isFinite(n) || n < 0 || n > 100) throw new FormError(`${label} must be a percentage between 0 and 100.`);
  return Math.round(n * 100) / 100;
}

/** "yes" / "no" / "" (not known) from a select. */
function tri(fd: FormData, k: string): boolean | null {
  const s = str(fd, k);
  return s === 'yes' ? true : s === 'no' ? false : null;
}

function websiteUrl(s: string | null): string | null {
  if (!s) return null;
  return /^https?:\/\//i.test(s) ? s : `https://${s}`;
}

function venueRow(fd: FormData) {
  const hire_basis = str(fd, 'hire_basis') ?? 'fixed';
  if (!HIRE_BASES.some((b) => b.value === hire_basis)) throw new FormError('Pick how the venue is paid.');
  const stage = str(fd, 'stage') ?? 'idea';
  if (!VENUE_STAGES.some((s) => s.value === stage)) throw new FormError('Pick a stage.');
  const capacity = int(fd, 'capacity');
  if (capacity != null && (capacity < 1 || capacity > 5000)) throw new FormError('Capacity must be between 1 and 5,000.');
  return {
    name: reqStr(fd, 'name', 'Venue name'),
    address_line1: str(fd, 'address_line1'), address_line2: str(fd, 'address_line2'), town: str(fd, 'town'), county: str(fd, 'county'),
    postcode: str(fd, 'postcode')?.toUpperCase() ?? null,
    contact_name: str(fd, 'contact_name'), phone: str(fd, 'phone'), email: str(fd, 'email'), website: websiteUrl(str(fd, 'website')),
    capacity,
    hire_basis,
    hire_fee_pence: hire_basis === 'fixed' ? pence(fd, 'hire_fee') : null,
    hire_share_pct: hire_basis === 'share' ? pct(fd, 'hire_share_pct', 'The venue’s share') : null,
    premises_licence_films: bool(fd, 'premises_licence_films'),
    premises_licence_number: str(fd, 'premises_licence_number'),
    step_free: tri(fd, 'step_free'), has_power: tri(fd, 'has_power'), blackout: tri(fd, 'blackout'),
    stage,
    notes: str(fd, 'notes'),
  };
}

export async function saveVenue(id: string | null, fd: FormData): Promise<ActionResult> {
  return run(async ({ supabase }) => {
    const row = venueRow(fd);
    if (id) {
      check(await supabase.from('venues').update(row).eq('id', id));
      return ok(`/popups/venues/${id}`);
    }
    const made = check(await supabase.from('venues').insert(row).select('id').single());
    return ok(`/popups/venues/${made.id}`);
  });
}

export async function deleteVenue(id: string): Promise<ActionResult> {
  return run(async ({ supabase }) => {
    check(await supabase.from('venues').delete().eq('id', id));
    return ok('/popups/venues');
  });
}

export async function saveRiskAssessment(id: string, fd: FormData): Promise<ActionResult> {
  return run(async ({ supabase }) => {
    const assessed = reqDate(fd, 'risk_assessed_on', 'Date assessed');
    if (assessed > todayLondon()) throw new FormError('The assessment date can’t be in the future.');
    const checks = fd.getAll('risk_checks').map(String).filter((c) => RISK_CHECKS.some((r) => r.value === c));
    check(await supabase.from('venues').update({
      risk_assessed_on: assessed, risk_assessed_by: reqStr(fd, 'risk_assessed_by', 'Assessed by'), risk_checks: checks, risk_notes: str(fd, 'risk_notes'),
    }).eq('id', id));
    return ok(undefined, 'Risk assessment saved.');
  });
}

// ---------------------------------------------------------------------------
// Events
// ---------------------------------------------------------------------------
function eventRow(fd: FormData) {
  const kind = str(fd, 'kind') === 'hired' ? 'hired' : 'ticketed';
  const age = str(fd, 'age_rating');
  if (age && !(AGE_RATINGS as readonly string[]).includes(age)) throw new FormError('Pick an age rating.');
  const capacity = int(fd, 'capacity');
  if (capacity != null && (capacity < 1 || capacity > 5000)) throw new FormError('Tickets must be between 1 and 5,000.');
  const startRaw = str(fd, 'start_time');
  const licence_status = str(fd, 'licence_status') ?? 'none';
  if (!['none', 'applied', 'confirmed'].includes(licence_status)) throw new FormError('Pick the licence status.');
  const permission = str(fd, 'permission') === 'ten' ? 'ten' : 'venue_licence';
  return {
    venue_id: reqStr(fd, 'venue_id', 'Venue'),
    film_id: str(fd, 'film_id'),
    title: str(fd, 'title'),
    event_date: reqDate(fd, 'event_date', 'Date'),
    arrival_time: time(fd, 'arrival_time', 'Get-in time'),
    start_time: startRaw ? time(fd, 'start_time', 'Film start') : null,
    end_time: time(fd, 'end_time', 'Clear-out time'),
    kit_id: str(fd, 'kit_id'),
    kind,
    ticket_price_pence: kind === 'ticketed' ? pence(fd, 'ticket_price') : null,
    capacity,
    hire_fee_pence: kind === 'hired' ? pence(fd, 'hire_fee') : null,
    age_rating: age,
    licence_status,
    licence_provider: str(fd, 'licence_provider'),
    licence_reference: str(fd, 'licence_reference'),
    licence_min_fee_pence: pence(fd, 'licence_min_fee'),
    licence_share_pct: pct(fd, 'licence_share_pct', 'The film’s share'),
    agreement_terms: str(fd, 'agreement_terms'),
    permission,
    ten_council: permission === 'ten' ? str(fd, 'ten_council') : null,
    ten_reference: permission === 'ten' ? str(fd, 'ten_reference') : null,
    ten_sent_on: permission === 'ten' ? date(fd, 'ten_sent_on') : null,
    ten_accepted_on: permission === 'ten' ? date(fd, 'ten_accepted_on') : null,
    notes: str(fd, 'notes'),
  };
}

export async function saveEvent(id: string | null, fd: FormData): Promise<ActionResult> {
  return run(async ({ supabase }) => {
    const row = eventRow(fd);
    if (id) {
      check(await supabase.from('events').update(row).eq('id', id));
      return ok(`/popups/${id}`);
    }
    const made = check(await supabase.from('events').insert(row).select('id').single());
    return ok(`/popups/${made.id}`);
  });
}

export async function setEventStatus(id: string, status: Exclude<EventStatus, 'cancelled'>): Promise<ActionResult> {
  return run(async ({ supabase }) => {
    if (status === 'done') {
      const ev = check(await supabase.from('events').select('event_date').eq('id', id).single());
      if (ev.event_date > todayLondon()) return fail('A screening can only be marked done on or after its date.');
    }
    check(await supabase.from('events').update({ status }).eq('id', id));
    return ok();
  });
}

export async function cancelEvent(id: string, fd: FormData): Promise<ActionResult> {
  return run(async ({ supabase }) => {
    const reason = str(fd, 'reason');
    if (!reason) return fail('Give a reason for cancelling.');
    check(await supabase.from('events').update({ status: 'cancelled', cancelled_reason: reason }).eq('id', id));
    return ok();
  });
}

/** Only drafts and cancelled screenings can be deleted; anything that went ahead stays on record. */
export async function deleteEvent(id: string): Promise<ActionResult> {
  return run(async ({ supabase }) => {
    const ev = check(await supabase.from('events').select('status, agreement_path, licence_copy_path').eq('id', id).single());
    if (ev.status !== 'draft' && ev.status !== 'cancelled') return fail('Only draft or cancelled screenings can be deleted.');
    check(await supabase.from('events').delete().eq('id', id));
    const files = [ev.agreement_path, ev.licence_copy_path].filter((x): x is string => Boolean(x));
    if (files.length) await supabase.storage.from('documents').remove(files);
    return ok('/popups');
  });
}

const FILE_COLUMNS = { agreement: 'agreement_path', licence: 'licence_copy_path' } as const;

export async function uploadEventFile(id: string, which: keyof typeof FILE_COLUMNS, fd: FormData): Promise<ActionResult> {
  return run(async ({ supabase, user }) => {
    const col = FILE_COLUMNS[which];
    const path = await uploadDocument(supabase, user.id, `events/${id}`, fd.get('file'));
    if (!path) return fail('Choose a file to upload.');
    const before = check(await supabase.from('events').select(col).eq('id', id).single()) as Record<string, string | null>;
    const res = await supabase.from('events').update({ [col]: path }).eq('id', id);
    if (res.error) {
      await supabase.storage.from('documents').remove([path]);
      throw new Error(res.error.message);
    }
    if (before[col]) await supabase.storage.from('documents').remove([before[col]!]);
    return ok(undefined, 'Uploaded.');
  });
}

export async function removeEventFile(id: string, which: keyof typeof FILE_COLUMNS): Promise<ActionResult> {
  return run(async ({ supabase }) => {
    const col = FILE_COLUMNS[which];
    const before = check(await supabase.from('events').select(col).eq('id', id).single()) as Record<string, string | null>;
    // The database refuses this if the agreement was the only thing keeping a confirmed screening's checklist clear.
    check(await supabase.from('events').update({ [col]: null }).eq('id', id));
    if (before[col]) await supabase.storage.from('documents').remove([before[col]!]);
    return ok();
  });
}
