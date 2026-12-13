import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { blockersFor, complianceByHome } from './compliance';
import { addDays, fmtDate, todayLondon } from './domain/dates';
import { countsAsPvsl, expiryAlerts, hasCopy } from './domain/licence';
import { homeDirectory } from './homes';
import { invoiceView } from './domain/invoicing';
import { fmtMoney } from './domain/money';
import { unbilled } from './invoicing';
import { complianceAlerts } from './domain/kit-compliance';
import { dbsChecks, equipmentList, kitsInUseSoon, policies } from './kit';
import { tenTiming } from './domain/popups';
import { eventsBetween, eventTitle } from './popups';
import { unbilledScreenings } from './popup-money';
import type { Booking, Invoice, Settings } from './types';

export interface AppAlert {
  key: string;
  severity: 'urgent' | 'warning' | 'info';
  title: string;
  detail: string;
  href: string;
}

/** Compliance alerts: licences, contracts and bookings that can't be confirmed. */
export async function getAlerts(supabase: SupabaseClient, settings: Settings): Promise<AppAlert[]> {
  const today = todayLondon();
  // Every query starts at once: the server is far from the database, so waiting for each in turn adds up.
  const [homes, compliance, { data: upcoming }, { data: recentPast }, { data: inv }, waiting, screeningsToBill, [equipment, soon, pols, dbs], eventsSoon] = await Promise.all([
    homeDirectory(supabase),
    complianceByHome(supabase),
    supabase.from('bookings').select('id, home_id, booking_date, type').eq('status', 'provisional')
      .gte('booking_date', today).lte('booking_date', addDays(today, 21)),
    // Visits from the last 90 days that went ahead (confirmed/completed) but haven't been logged.
    supabase.from('bookings').select('id, home_id, booking_date, visits(id)').in('status', ['confirmed', 'completed'])
      .gte('booking_date', addDays(today, -90)).lt('booking_date', today).order('booking_date'),
    supabase.from('invoices').select('id, home_id, number, status, due_date, sent_at, total_pence, venues(name)').in('status', ['issued']),
    unbilled(supabase),
    unbilledScreenings(supabase),
    Promise.all([equipmentList(supabase, today, settings.pat_interval_months), kitsInUseSoon(supabase, today), policies(supabase), dbsChecks(supabase)]),
    eventsBetween(supabase, today, addDays(today, 60)),
  ]);
  const home = (id: string) => homes.find((h) => h.id === id);
  const out: AppAlert[] = [];
  const allLicences = Object.values(compliance).flatMap((c) => c.licences);

  // Expiry alerts: active clients only (a lead's or ended client's licence is their business).
  for (const a of expiryAlerts(allLicences, today, settings.alert_days)) {
    const h = home(a.home_id);
    if (h?.clientStatus !== 'active') continue;
    out.push({
      key: `lic-${a.licence_id}`, severity: a.severity, href: `/licences/${a.licence_id}`,
      title: `${h.name}: licence ${a.days_left < 0 ? `expired ${fmtDate(addDays(today, a.days_left))}` : `expires in ${a.days_left} day${a.days_left === 1 ? '' : 's'}`}`,
      detail: a.action,
    });
  }
  for (const h of homes.filter((x) => x.clientStatus === 'active')) {
    const comp = compliance[h.id];
    const current = (comp?.licences ?? []).filter((l) => countsAsPvsl(l) && l.start_date <= today && l.expiry_date >= today);
    const alreadyAlerted = out.some((a) => (comp?.licences ?? []).some((l) => a.key === `lic-${l.id}`));
    if (current.length === 0 && !alreadyAlerted) {
      out.push({ key: `nolic-${h.id}`, severity: 'urgent', href: `${h.href}?tab=licence`, title: `${h.name}: no current licence`, detail: 'No visits can be confirmed until a PVSL is on file.' });
    } else if (current.length > 0 && !current.some(hasCopy)) {
      const l = current[0];
      out.push({ key: `copy-${l.id}`, severity: 'warning', href: `/licences/${l.id}`, title: `${h.name}: licence copy missing`, detail: l.managed_by === 'home' ? 'Chase the home for a copy.' : 'Upload the licence Filmbank issued.' });
    }
    const signed = (comp?.contracts ?? []).some((k) => k.status === 'signed' && k.term_start <= today && (!k.term_end || k.term_end >= today));
    if (!signed) {
      out.push({ key: `con-${h.id}`, severity: 'warning', href: `${h.href}?tab=contract`, title: `${h.name}: no signed contract`, detail: (comp?.contracts ?? []).some((k) => k.status === 'sent') ? 'Contract sent, awaiting signature.' : 'Create and send the booking agreement.' });
    }
  }
  for (const b of (upcoming ?? []) as Pick<Booking, 'id' | 'home_id' | 'booking_date' | 'type'>[]) {
    const blockers = blockersFor(compliance[b.home_id], b.booking_date, b.type, settings.taster_requires_contract);
    out.push({
      key: `bk-${b.id}`, severity: blockers.length ? (b.booking_date <= addDays(today, 7) ? 'urgent' : 'warning') : 'info', href: `/bookings/${b.id}`,
      title: `${home(b.home_id)?.name ?? 'Booking'} ${fmtDate(b.booking_date)}: still provisional`,
      detail: blockers.length ? blockers.map((x) => x.message).join(' ') : 'Ready to confirm.',
    });
  }
  for (const b of (recentPast ?? []) as (Pick<Booking, 'id' | 'home_id' | 'booking_date'> & { visits: unknown })[]) {
    const has = Array.isArray(b.visits) ? b.visits.length > 0 : Boolean(b.visits);
    if (has) continue;
    out.push({
      key: `log-${b.id}`, severity: 'warning', href: `/bookings/${b.id}/visit`,
      title: `${home(b.home_id)?.name ?? 'Visit'} ${fmtDate(b.booking_date)}: visit not logged`,
      detail: 'Log the films shown so they go on the Filmbank return.',
    });
  }
  // Money: overdue invoices, issued-but-not-sent, and finished visits still to bill.
  for (const i of (inv ?? []) as unknown as (Pick<Invoice, 'id' | 'home_id' | 'number' | 'status' | 'due_date' | 'sent_at' | 'total_pence'> & { venues: { name: string } | null })[]) {
    const v = invoiceView(i, today);
    const who = i.venues?.name ?? (i.home_id ? home(i.home_id)?.name : '') ?? '';
    if (v.view === 'overdue') {
      out.push({
        key: `od-${i.id}`, severity: v.daysOverdue > 14 ? 'urgent' : 'warning', href: `/invoices/${i.id}`,
        title: `${i.number} overdue by ${v.daysOverdue} day${v.daysOverdue === 1 ? '' : 's'}`,
        detail: `${who}: ${fmtMoney(i.total_pence)} was due ${fmtDate(i.due_date)}.`,
      });
    }
    if (!i.sent_at) {
      out.push({ key: `ns-${i.id}`, severity: 'warning', href: `/invoices/${i.id}`, title: `${i.number} not sent yet`, detail: `${who}: email it or mark it as sent.` });
    }
  }
  const monthStart = `${today.slice(0, 8)}01`;
  const toBill = [...waiting.values()].filter((u) => u.visits.some((x) => x.booking_date < monthStart) || u.recharges.length);
  if (toBill.length) {
    out.push({
      key: 'to-bill', severity: 'info', href: '/invoices?view=to_bill',
      title: `${toBill.length} home${toBill.length === 1 ? '' : 's'} to invoice`,
      detail: 'Completed visits from earlier months, or licence recharges, not on an invoice yet.',
    });
  }
  if (screeningsToBill.length) {
    out.push({
      key: 'to-bill-popups', severity: 'info', href: '/invoices?view=to_bill',
      title: `${screeningsToBill.length} hired screening${screeningsToBill.length === 1 ? '' : 's'} to invoice`,
      detail: `${[...new Set(screeningsToBill.map((x) => x.venueName))].join(', ')}: the screening has happened but the venue hasn’t been invoiced.`,
    });
  }

  // Equipment, insurance and DBS.
  out.push(...complianceAlerts({
    today, alertDays: settings.alert_days, patMonths: settings.pat_interval_months, dbsMonths: settings.dbs_recheck_months,
    requiredCoverPence: settings.required_public_liability_pence,
    equipment: equipment.map((e) => ({ ...e, tests: e.pat_tests })), kitsInUseSoon: soon, policies: pols, dbs,
  }));

  // Pop-up screenings: Temporary Event Notices due, and screenings not yet confirmed.
  for (const e of eventsSoon) {
    if (e.status !== 'draft' && e.status !== 'confirmed' && e.status !== 'on_sale') continue;
    const name = `${eventTitle(e)} (${fmtDate(e.event_date)})`;
    const ten = tenTiming(e, today);
    if (e.status === 'draft' && (ten.state === 'late_only' || ten.state === 'too_late' || ten.state === 'sent_too_late')) {
      out.push({ key: `ten-${e.id}`, severity: 'urgent', href: `/popups/${e.id}`, title: `${name}: ${ten.state === 'late_only' ? 'too late for a standard TEN' : 'too late for a TEN'}`, detail: ten.state === 'late_only' ? 'Only a late TEN is possible now, and any objection stops the event.' : 'Move the date, or use a venue licensed for films.' });
    } else if (ten.state === 'to_send' && ten.daysLeft <= 7) {
      out.push({ key: `ten-${e.id}`, severity: 'warning', href: `/popups/${e.id}`, title: `${name}: give the TEN by ${fmtDate(ten.deadline)}`, detail: 'Temporary Event Notice to the council, copied to the police and environmental health.' });
    }
    if (e.blockers.length && e.status !== 'draft') {
      out.push({ key: `pop-${e.id}`, severity: 'urgent', href: `/popups/${e.id}`, title: `${name}: checklist has lapsed`, detail: e.blockers.map((b) => b.message).join(' ') });
    } else if (e.blockers.length && e.event_date <= addDays(today, 21)) {
      out.push({ key: `pop-${e.id}`, severity: 'warning', href: `/popups/${e.id}`, title: `${name}: not confirmed yet`, detail: `${e.blockers.length} to do: ${e.blockers.map((b) => b.message).join(' ')}` });
    }
  }

  const rank = { urgent: 0, warning: 1, info: 2 };
  return out.sort((a, b) => rank[a.severity] - rank[b.severity]);
}
