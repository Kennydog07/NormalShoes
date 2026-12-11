import { addDays, weekdayMon0, type ISODate } from './dates';

// Pop-up cinema: public screenings at hired venues. Mirrors the Postgres function
// event_blockers(); the database trigger is the backstop and this module gives the
// friendly explanation and the fix in the UI.

export const VENUE_STAGES = [
  { value: 'idea', label: 'Idea' },
  { value: 'contacted', label: 'Contacted' },
  { value: 'agreed', label: 'Agreed' },
  { value: 'used', label: 'Used' },
  { value: 'dropped', label: 'Dropped' },
] as const;
export type VenueStage = (typeof VENUE_STAGES)[number]['value'];

export const HIRE_BASES = [
  { value: 'fixed', label: 'Fixed fee' },
  { value: 'share', label: 'Share of ticket sales' },
  { value: 'free', label: 'Free' },
] as const;
export type HireBasis = (typeof HIRE_BASES)[number]['value'];

export const EVENT_STATUSES = [
  { value: 'draft', label: 'Draft' },
  { value: 'confirmed', label: 'Confirmed' },
  { value: 'on_sale', label: 'On sale' },
  { value: 'done', label: 'Done' },
  { value: 'cancelled', label: 'Cancelled' },
] as const;
export type EventStatus = (typeof EVENT_STATUSES)[number]['value'];
export type EventKind = 'ticketed' | 'hired';
export type FilmLicenceStatus = 'none' | 'applied' | 'confirmed';
export type EventPermission = 'venue_licence' | 'ten';
export const AGE_RATINGS = ['U', 'PG', '12A', '12', '15', '18'] as const;
export type AgeRating = (typeof AGE_RATINGS)[number];

/** Ratings where staff on the door must check ages (12A: under-12s with an adult). */
export function ageCheckNote(r: string | null | undefined): string | null {
  if (r === '12A') return 'Under-12s only with an adult.';
  if (r === '12') return 'No one under 12.';
  if (r === '15') return 'No one under 15: check ID at the door.';
  if (r === '18') return 'Adults only: check ID at the door.';
  return null;
}

/** The standard checks on the venue risk assessment form. */
export const RISK_CHECKS = [
  { value: 'exits', label: 'Fire exits clear, signed and lit; escape routes kept free of seats and kit' },
  { value: 'evacuation', label: 'Venue’s fire alarm and evacuation procedure known; assembly point noted' },
  { value: 'capacity', label: 'Seating within the venue’s capacity; aisles at least as wide as the venue requires' },
  { value: 'cables', label: 'Cables taped down or covered; nothing across walkways' },
  { value: 'pat', label: 'All electrical kit PAT tested; no daisy-chained extension leads' },
  { value: 'lighting', label: 'Enough light to move around safely during the film (steps and exits marked)' },
  { value: 'screen', label: 'Screen and speakers stable, weighted or secured' },
  { value: 'first_aid', label: 'First aid kit on site; first aider or venue contact known' },
  { value: 'access', label: 'Step-free access, accessible toilet and wheelchair spaces checked' },
  { value: 'food', label: 'Food and drink: allergen information available (or none served)' },
  { value: 'safeguarding', label: 'Plan for lost children and vulnerable adults; age checks for the film’s rating' },
  { value: 'weather', label: 'Outdoors only: weather plan, ground conditions and wind limits for the screen' },
] as const;
export const riskCheckLabel = (v: string) => RISK_CHECKS.find((c) => c.value === v)?.label ?? v;

// ---------------------------------------------------------------------------
// The checklist
// ---------------------------------------------------------------------------
export interface EventLike {
  event_date: ISODate;
  film_id: string | null;
  capacity: number | null;
  age_rating: string | null;
  licence_status: FilmLicenceStatus;
  licence_reference: string | null;
  agreement_path: string | null;
  agreement_terms: string | null;
  permission: EventPermission;
  ten_sent_on: ISODate | null;
  ten_accepted_on: ISODate | null;
}
export interface VenueLike {
  capacity: number | null;
  premises_licence_films: boolean;
  risk_assessed_on: ISODate | null;
}
export interface PolicyDates { kind: string; start_date: ISODate; end_date: ISODate }

export type EventBlockerCode = 'no_film' | 'no_licence' | 'no_agreement' | 'no_premises_licence' | 'ten_not_acknowledged'
  | 'ten_over_499' | 'over_capacity' | 'no_age_rating' | 'no_risk_assessment' | 'no_insurance';

export interface EventBlocker { code: EventBlockerCode; message: string; fix: string }

export const TEN_MAX_PEOPLE = 499;

/** Has the venue been risk-assessed in the year up to the event? */
export function riskAssessmentCovers(assessedOn: ISODate | null, eventDate: ISODate): boolean {
  return assessedOn != null && assessedOn <= eventDate && assessedOn >= addDays(eventDate, -365);
}

export function eventBlockers(e: EventLike, v: VenueLike, policies: PolicyDates[]): EventBlocker[] {
  const out: EventBlocker[] = [];
  if (!e.film_id) out.push({ code: 'no_film', message: 'No film chosen.', fix: 'Pick the film from the library (add it there first if it’s new).' });
  if (e.licence_status !== 'confirmed' || !e.licence_reference?.trim()) {
    out.push({
      code: 'no_licence',
      message: e.licence_status === 'applied' ? 'The film licence has been applied for but isn’t confirmed yet.' : 'No film licence for this screening.',
      fix: 'Get a single-title public screening licence for this film and date (Filmbank or the distributor), then record it as confirmed with its reference.',
    });
  }
  if (!e.agreement_path && !e.agreement_terms?.trim()) {
    out.push({ code: 'no_agreement', message: 'No venue agreement on file.', fix: 'Upload the hire agreement, or write down the agreed terms (fee, times, who does what).' });
  }
  if (e.permission === 'venue_licence' && !v.premises_licence_films) {
    out.push({
      code: 'no_premises_licence',
      message: 'The venue’s premises licence isn’t recorded as covering films.',
      fix: 'Ask the venue whether its premises licence includes “exhibition of films”, and tick that on the venue. If it doesn’t, give a Temporary Event Notice instead. If unsure, check with the council.',
    });
  }
  const people = e.capacity ?? v.capacity ?? 0;
  if (e.permission === 'ten') {
    if (!e.ten_accepted_on) {
      out.push({
        code: 'ten_not_acknowledged',
        message: e.ten_sent_on ? 'The Temporary Event Notice hasn’t been acknowledged by the council yet.' : 'No Temporary Event Notice given yet.',
        fix: 'Give the TEN to the council (copies to the police and environmental health) at least 10 working days before, then record the date it was acknowledged.',
      });
    }
    if (people > TEN_MAX_PEOPLE) {
      out.push({ code: 'ten_over_499', message: `A Temporary Event Notice allows at most ${TEN_MAX_PEOPLE} people, including staff.`, fix: 'Cut the number of tickets, or use a venue whose own licence covers films.' });
    }
  }
  if (e.capacity != null && v.capacity != null && e.capacity > v.capacity) {
    out.push({ code: 'over_capacity', message: `${e.capacity} tickets but the venue holds ${v.capacity}.`, fix: 'Lower the number of tickets, or update the venue’s capacity if it has changed.' });
  }
  if (!e.age_rating) out.push({ code: 'no_age_rating', message: 'No age rating recorded.', fix: 'Record the BBFC rating (it comes from the film’s certificate in the library).' });
  if (!riskAssessmentCovers(v.risk_assessed_on, e.event_date)) {
    out.push({
      code: 'no_risk_assessment',
      message: v.risk_assessed_on ? 'The venue’s risk assessment is more than a year old (or dated after the event).' : 'No risk assessment for this venue.',
      fix: 'Fill in the risk assessment on the venue page; it gives a PDF to keep and to show the venue.',
    });
  }
  if (!policies.some((p) => p.kind === 'public_liability' && p.start_date <= e.event_date && p.end_date >= e.event_date)) {
    out.push({ code: 'no_insurance', message: 'No public liability insurance covering this date.', fix: 'Add or renew the policy under Compliance. Check it covers public events, not just care-home visits.' });
  }
  return out;
}

// ---------------------------------------------------------------------------
// Temporary Event Notice timing
// ---------------------------------------------------------------------------

/** Bank holidays in England and Wales, 2026 to 2028 (gov.uk). */
export const BANK_HOLIDAYS: ReadonlySet<ISODate> = new Set([
  '2026-01-01', '2026-04-03', '2026-04-06', '2026-05-04', '2026-05-25', '2026-08-31', '2026-12-25', '2026-12-28',
  '2027-01-01', '2027-03-26', '2027-03-29', '2027-05-03', '2027-05-31', '2027-08-30', '2027-12-27', '2027-12-28',
  '2028-01-03', '2028-04-14', '2028-04-17', '2028-05-01', '2028-05-29', '2028-08-28', '2028-12-25', '2028-12-26',
]);
const KNOWN_UNTIL: ISODate = '2028-12-31';

export function isWorkingDay(d: ISODate): boolean {
  return weekdayMon0(d) < 5 && !BANK_HOLIDAYS.has(d);
}

/**
 * Clear working days between two dates: neither the day the council gets the
 * notice nor the day of the event counts.
 */
export function clearWorkingDaysBetween(from: ISODate, to: ISODate): number {
  let n = 0;
  for (let d = addDays(from, 1); d < to; d = addDays(d, 1)) if (isWorkingDay(d)) n++;
  return n;
}

/** The last working day a TEN can reach the council for an event (10 clear working days for a standard one, 5 for a late one). */
export function tenDeadline(eventDate: ISODate, clearDays = 10): ISODate {
  let d = addDays(eventDate, -1);
  let n = 0;
  for (;;) {
    if (isWorkingDay(d)) n++;
    if (n === clearDays) {
      // The day before the first clear day, moved back to a working day so the council has it.
      let last = addDays(d, -1);
      while (!isWorkingDay(last)) last = addDays(last, -1);
      return last;
    }
    d = addDays(d, -1);
  }
}

export type TenTiming =
  | { state: 'not_needed' }
  | { state: 'acknowledged' }
  | { state: 'sent_standard' | 'sent_late' | 'sent_too_late'; clearDays: number }
  | { state: 'to_send'; deadline: ISODate; lateDeadline: ISODate; daysLeft: number }
  | { state: 'late_only'; lateDeadline: ISODate }
  | { state: 'too_late' };

/**
 * Where an event's TEN stands. A standard TEN needs 10 clear working days; a late
 * TEN 5 to 9 (and only a limited number are allowed each year, and the police or
 * environmental health can stop it outright). Fewer than 5 is not valid.
 */
export function tenTiming(e: Pick<EventLike, 'permission' | 'event_date' | 'ten_sent_on' | 'ten_accepted_on'>, today: ISODate): TenTiming {
  if (e.permission !== 'ten') return { state: 'not_needed' };
  if (e.ten_accepted_on) return { state: 'acknowledged' };
  if (e.ten_sent_on) {
    const clearDays = clearWorkingDaysBetween(e.ten_sent_on, e.event_date);
    return { state: clearDays >= 10 ? 'sent_standard' : clearDays >= 5 ? 'sent_late' : 'sent_too_late', clearDays };
  }
  const deadline = tenDeadline(e.event_date, 10);
  const lateDeadline = tenDeadline(e.event_date, 5);
  if (today <= deadline) {
    let daysLeft = 0;
    for (let d = today; d < deadline; d = addDays(d, 1)) daysLeft++;
    return { state: 'to_send', deadline, lateDeadline, daysLeft };
  }
  if (today <= lateDeadline) return { state: 'late_only', lateDeadline };
  return { state: 'too_late' };
}

/** True when the bank holiday list doesn't reach the event date, so the count may be off. */
export function holidaysUnknown(eventDate: ISODate): boolean {
  return eventDate > KNOWN_UNTIL;
}

// ---------------------------------------------------------------------------
// Money (estimates for Part 1; real ticket sales come in Part 2)
// ---------------------------------------------------------------------------

/** Film fee: the share of ticket takings or the minimum, whichever is more. */
export function filmFee(takingsPence: number, minPence: number | null, sharePct: number | null): number {
  const share = sharePct ? Math.round((takingsPence * sharePct) / 100) : 0;
  return Math.max(minPence ?? 0, share);
}

export function venueHire(takingsPence: number, basis: HireBasis, feePence: number | null, sharePct: number | null): number {
  if (basis === 'free') return 0;
  if (basis === 'share') return Math.round((takingsPence * (sharePct ?? 0)) / 100);
  return feePence ?? 0;
}

export interface EventEstimate { takings: number; filmFee: number; venueHire: number; net: number }

/**
 * A rough profit for a sold-out (or part-full) ticketed screening, or a hired
 * one. Hired: the venue pays the fee and sells any tickets itself, so Normal
 * Shoes pays no hire; who pays the film licence depends on the deal, so it is
 * counted here only if a fee is recorded.
 */
export function estimateEvent(
  e: { kind: EventKind; ticket_price_pence: number | null; capacity: number | null; hire_fee_pence: number | null; licence_min_fee_pence: number | null; licence_share_pct: number | null },
  v: { hire_basis: HireBasis; hire_fee_pence: number | null; hire_share_pct: number | null },
  fill = 1,
): EventEstimate {
  if (e.kind === 'hired') {
    const takings = e.hire_fee_pence ?? 0;
    const fee = e.licence_min_fee_pence ?? 0;
    return { takings, filmFee: fee, venueHire: 0, net: takings - fee };
  }
  const tickets = Math.floor((e.capacity ?? 0) * fill);
  const takings = tickets * (e.ticket_price_pence ?? 0);
  const fee = filmFee(takings, e.licence_min_fee_pence, e.licence_share_pct);
  const hire = venueHire(takings, v.hire_basis, v.hire_fee_pence, v.hire_share_pct);
  return { takings, filmFee: fee, venueHire: hire, net: takings - fee - hire };
}

/** Text for posters and the ticketing site. Pop-ups only: care-home visits are never advertised. */
export function listingText(x: {
  filmTitle: string; year: number | null; rating: string | null; runtime: number | null;
  venueName: string; venueAddress: string; date: string; doors: string | null; start: string | null; price: string | null; access: string | null;
}): string {
  const lines = [
    `${x.filmTitle}${x.year ? ` (${x.year})` : ''}${x.rating ? ` [${x.rating}]` : ''}`,
    `${x.date}${x.start ? `, film starts ${x.start}` : ''}${x.doors ? ` (doors ${x.doors})` : ''}`,
    `${x.venueName}${x.venueAddress ? `, ${x.venueAddress}` : ''}`,
  ];
  if (x.runtime) lines.push(`Running time ${x.runtime} minutes.`);
  if (x.price) lines.push(`Tickets ${x.price}.`);
  const note = ageCheckNote(x.rating);
  if (note) lines.push(note);
  if (x.access) lines.push(x.access);
  return lines.join('\n');
}

// ---------------------------------------------------------------------------
// Money per screening (Part 2)
// ---------------------------------------------------------------------------
export interface SaleLike { quantity: number; gross_pence: number; fees_pence: number; refunded: boolean }
export interface CostLike { category: string; amount_pence: number }

export interface EventMoney {
  ticketsSold: number;
  /** Ticketed: what buyers paid (refunds left out). Hired: the venue's fee, invoiced or expected. */
  income: number;
  ticketFees: number;
  costs: number;
  costsByCategory: Record<string, number>;
  profit: number;
  /** Hired screenings: is the fee on a live invoice yet? */
  invoiced: boolean;
}

/**
 * The money for one screening. Ticket-site fees are a cost. For a hired screening the income is the
 * invoiced amount once it's on a live invoice, otherwise the agreed fee.
 */
export function eventMoney(
  e: { kind: EventKind; hire_fee_pence: number | null },
  sales: SaleLike[],
  costs: CostLike[],
  invoicedPence: number | null,
): EventMoney {
  const live = sales.filter((s) => !s.refunded);
  const ticketsSold = live.reduce((n, s) => n + s.quantity, 0);
  const income = e.kind === 'ticketed' ? live.reduce((n, s) => n + s.gross_pence, 0) : invoicedPence ?? e.hire_fee_pence ?? 0;
  const ticketFees = live.reduce((n, s) => n + s.fees_pence, 0);
  const costsByCategory: Record<string, number> = {};
  for (const c of costs) costsByCategory[c.category] = (costsByCategory[c.category] ?? 0) + c.amount_pence;
  const costTotal = costs.reduce((n, c) => n + c.amount_pence, 0);
  return { ticketsSold, income, ticketFees, costs: costTotal, costsByCategory, profit: income - ticketFees - costTotal, invoiced: invoicedPence != null };
}

export type SalesWarning = { code: 'over_capacity' | 'over_ten' | 'over_venue'; message: string };

/** More tickets sold than offered, than the venue holds, or than a TEN allows. */
export function salesWarnings(sold: number, e: { capacity: number | null; permission: EventPermission }, venueCapacity: number | null): SalesWarning[] {
  const out: SalesWarning[] = [];
  if (e.permission === 'ten' && sold > TEN_MAX_PEOPLE) out.push({ code: 'over_ten', message: `${sold} tickets sold, but a Temporary Event Notice allows at most ${TEN_MAX_PEOPLE} people, staff included.` });
  if (venueCapacity != null && sold > venueCapacity) out.push({ code: 'over_venue', message: `${sold} tickets sold, but the venue holds ${venueCapacity}.` });
  else if (e.capacity != null && sold > e.capacity) out.push({ code: 'over_capacity', message: `${sold} tickets sold, more than the ${e.capacity} on offer.` });
  return out;
}

export interface LeagueRow { key: string; label: string; screenings: number; tickets: number; income: number; profit: number }

/** Screenings added up by venue or by film, most profitable first. */
export function league<T extends { money: EventMoney }>(rows: T[], keyOf: (r: T) => [string, string]): LeagueRow[] {
  const by = new Map<string, LeagueRow>();
  for (const r of rows) {
    const [key, label] = keyOf(r);
    const row = by.get(key) ?? { key, label, screenings: 0, tickets: 0, income: 0, profit: 0 };
    row.screenings++; row.tickets += r.money.ticketsSold; row.income += r.money.income; row.profit += r.money.profit;
    by.set(key, row);
  }
  return [...by.values()].sort((a, b) => b.profit - a.profit);
}
