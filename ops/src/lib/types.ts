import type { ISODate } from './domain/dates';

export type LeadStage = 'new' | 'contacted' | 'taster_booked' | 'taster_done' | 'won' | 'lost';
export const LEAD_STAGES: { value: LeadStage; label: string }[] = [
  { value: 'new', label: 'New' },
  { value: 'contacted', label: 'Contacted' },
  { value: 'taster_booked', label: 'Taster booked' },
  { value: 'taster_done', label: 'Taster done' },
  { value: 'won', label: 'Won' },
  { value: 'lost', label: 'Lost' },
];
export const stageLabel = (s: LeadStage) => LEAD_STAGES.find((x) => x.value === s)?.label ?? s;

export type ContactRole = 'manager' | 'activities_coordinator' | 'billing' | 'deputy_manager' | 'other';
export const CONTACT_ROLES: { value: ContactRole; label: string }[] = [
  { value: 'manager', label: 'Manager' },
  { value: 'deputy_manager', label: 'Deputy manager' },
  { value: 'activities_coordinator', label: 'Activities coordinator' },
  { value: 'billing', label: 'Billing / accounts' },
  { value: 'other', label: 'Other' },
];
export const roleLabel = (r: ContactRole) => CONTACT_ROLES.find((x) => x.value === r)?.label ?? r;

export interface Home {
  id: string;
  name: string;
  address_line1: string | null;
  address_line2: string | null;
  town: string | null;
  county: string | null;
  postcode: string | null;
  phone: string | null;
  email: string | null;
  group_name: string | null;
  beds: number | null;
  residents: number | null;
  staff_count: number | null;
  source: string | null;
  notes: string | null;
  contact_route: import('./domain/lead-import').ContactRoute;
  website: string | null;
  care_type: string | null;
  cqc_rating: string | null;
  cqc_location_id: string | null;
  is_demo: boolean;
}

export interface Contact {
  id: string;
  home_id: string;
  name: string;
  role: ContactRole;
  role_label: string | null;
  phone: string | null;
  email: string | null;
  is_billing: boolean;
  notes: string | null;
}

export interface Lead {
  id: string;
  home_id: string;
  stage: LeadStage;
  lost_reason: string | null;
  stage_changed_at: string;
  converted_at: string | null;
  created_at: string;
}

export type ActivityType = 'call' | 'email' | 'visit' | 'note' | 'stage_change';
export interface Activity {
  id: string;
  home_id: string;
  type: ActivityType;
  occurred_at: string;
  summary: string;
  follow_up_on: ISODate | null;
  follow_up_done: boolean;
}

export type ClientStatus = 'active' | 'paused' | 'ended';
export interface Client {
  id: string;
  home_id: string;
  price_pence: number;
  payment_terms_days: number;
  status: ClientStatus;
  started_on: ISODate;
  notes: string | null;
}

export type ContractStatus = 'draft' | 'sent' | 'signed' | 'expired';
export interface Contract {
  id: string;
  client_id: string;
  status: ContractStatus;
  term_start: ISODate;
  term_end: ISODate | null;
  price_pence: number;
  payment_terms_days: number;
  cancellation_terms: string;
  licence_variant: 'home' | 'normal_shoes';
  recharge_terms: string | null;
  sent_on: ISODate | null;
  signed_on: ISODate | null;
  signed_file_path: string | null;
  notes: string | null;
  created_at: string;
}

export type RechargeMode = 'none' | 'at_cost' | 'fixed_fee';
export interface Licence {
  id: string;
  home_id: string;
  type: 'PVSL' | 'MPLC' | 'other';
  counts_as_pvsl: boolean;
  holder_name: string;
  licence_number: string | null;
  start_date: ISODate;
  expiry_date: ISODate;
  group_size: number | null;
  band_label: string | null;
  cost_pence: number | null;
  copy_file_path: string | null;
  copy_received_on: ISODate | null;
  managed_by: 'home' | 'normal_shoes';
  application_date: ISODate | null;
  amount_paid_pence: number | null;
  payment_reference: string | null;
  recharge: RechargeMode;
  recharge_fee_pence: number | null;
  recharged_at: string | null;
  notes: string | null;
}

export interface TariffRow {
  id: string;
  label: string;
  min_size: number;
  max_size: number | null;
  price_pence: number | null;
  sort_order: number;
}

export interface Kit {
  id: string;
  name: string;
  description: string | null;
  active: boolean;
}

export type BookingStatus = 'provisional' | 'confirmed' | 'completed' | 'cancelled';
export interface Booking {
  id: string;
  home_id: string;
  booking_date: ISODate;
  arrival_time: string;
  end_time: string;
  type: 'taster' | 'paid';
  status: BookingStatus;
  kit_id: string | null;
  notes: string | null;
  cancelled_reason: string | null;
}

export interface Settings {
  logo_path: string | null;
  owner_id: string;
  business_name: string;
  business_address: string | null;
  business_email: string | null;
  business_phone: string | null;
  bank_name: string | null;
  bank_account_name: string | null;
  bank_sort_code: string | null;
  bank_account_number: string | null;
  default_price_pence: number;
  default_payment_terms_days: number;
  default_visit_minutes: number;
  mileage_rate_pence: number;
  mileage_rate_after_10k_pence: number;
  alert_days: number[];
  contract_term_months: number;
  contract_cancellation_terms: string;
  ns_contact_name: string | null;
  ns_contact_email: string | null;
  ns_contact_phone: string | null;
  ns_recharge_mode: RechargeMode;
  ns_recharge_fee_pence: number | null;
  filmbank_quarters: 'calendar' | 'licence_year';
  taster_requires_contract: boolean;
  pat_interval_months: number;
  dbs_recheck_months: number;
  required_public_liability_pence: number;
}

export function homeAddress(h: Pick<Home, 'address_line1' | 'address_line2' | 'town' | 'county' | 'postcode'>): string {
  return [h.address_line1, h.address_line2, h.town, h.county, h.postcode].filter(Boolean).join(', ');
}

export function mapsUrl(h: Pick<Home, 'name' | 'address_line1' | 'address_line2' | 'town' | 'county' | 'postcode'>): string {
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent([h.name, homeAddress(h)].filter(Boolean).join(', '))}`;
}

// ---------------------------------------------------------------------------
// Phase 2: films and visits
// ---------------------------------------------------------------------------
export type FilmFormat = 'dvd' | 'bluray' | 'digital';
export const FILM_FORMATS: { value: FilmFormat; label: string }[] = [
  { value: 'dvd', label: 'DVD' },
  { value: 'bluray', label: 'Blu-ray' },
  { value: 'digital', label: 'Digital' },
];
export const CERTIFICATES = ['U', 'PG', '12', '12A', '15', '18'] as const;

export interface Studio {
  id: string;
  name: string;
  pvsl_participating: boolean;
  notes: string | null;
}

export interface Film {
  id: string;
  title: string;
  year: number | null;
  studio_id: string | null;
  certificate: string | null;
  runtime_minutes: number | null;
  notes: string | null;
  is_demo: boolean;
}

export interface Visit {
  id: string;
  booking_id: string;
  safety_check_ok: boolean;
  safety_notes: string | null;
  audience: number | null;
  started_at: string | null;
  finished_at: string | null;
  miles: number | null;
  issues: string | null;
  highlights: string | null;
  created_at: string;
  updated_at: string;
}

export interface VisitFilm {
  id: string;
  visit_id: string;
  film_id: string;
  format: FilmFormat;
  position: number;
}

export const filmLabel = (f: Pick<Film, 'title' | 'year'>) => (f.year ? `${f.title} (${f.year})` : f.title);

// ---------------------------------------------------------------------------
// Phase 3: invoices and expenses
// ---------------------------------------------------------------------------
export interface Invoice {
  id: string;
  /** A care home, or (for a hired pop-up screening) a venue: exactly one is set. */
  home_id: string | null;
  venue_id: string | null;
  number: string | null;
  status: 'draft' | 'issued' | 'paid' | 'void';
  issue_date: ISODate | null;
  due_date: ISODate | null;
  payment_terms_days: number;
  period_label: string | null;
  bill_to_name: string | null;
  bill_to_email: string | null;
  bill_to_address: string | null;
  notes: string | null;
  sent_at: string | null;
  sent_to: string | null;
  paid_on: ISODate | null;
  paid_method: string | null;
  voided_at: string | null;
  void_reason: string | null;
  total_pence: number;
  is_demo: boolean;
  created_at: string;
}

export interface InvoiceLine {
  id: string;
  invoice_id: string;
  kind: 'visit' | 'licence_recharge' | 'other';
  booking_id: string | null;
  licence_id: string | null;
  event_id: string | null;
  description: string;
  quantity: number;
  unit_pence: number;
  amount_pence: number;
  position: number;
}

export interface Expense {
  id: string;
  spent_on: ISODate;
  category: string;
  description: string;
  supplier: string | null;
  amount_pence: number;
  method: string | null;
  receipt_path: string | null;
  booking_id: string | null;
  licence_id: string | null;
  event_id: string | null;
  miles: number | null;
  notes: string | null;
  is_demo: boolean;
}

// ---------------------------------------------------------------------------
// Phase 4: equipment, PAT, insurance, DBS
// ---------------------------------------------------------------------------
export interface Equipment {
  id: string;
  kit_id: string | null;
  name: string;
  category: string;
  make: string | null;
  model: string | null;
  serial_number: string | null;
  purchased_on: ISODate | null;
  cost_pence: number | null;
  supplier: string | null;
  warranty_until: ISODate | null;
  needs_pat: boolean;
  pat_interval_months: number | null;
  status: 'in_service' | 'repair' | 'retired';
  retired_on: ISODate | null;
  notes: string | null;
  is_demo: boolean;
}

export interface PatTest {
  id: string;
  equipment_id: string;
  tested_on: ISODate;
  result: 'pass' | 'fail';
  tester: string | null;
  certificate_path: string | null;
  notes: string | null;
}

export interface InsurancePolicy {
  id: string;
  kind: string;
  insurer: string;
  policy_number: string | null;
  cover_pence: number | null;
  start_date: ISODate;
  end_date: ISODate;
  premium_pence: number | null;
  certificate_path: string | null;
  notes: string | null;
  is_demo: boolean;
}

export interface DbsCheck {
  id: string;
  person_name: string;
  level: string;
  workforce: string;
  certificate_number: string | null;
  issued_on: ISODate;
  update_service: boolean;
  update_service_renews_on: ISODate | null;
  last_checked_on: ISODate | null;
  certificate_path: string | null;
  notes: string | null;
  is_demo: boolean;
}

// ---------------------------------------------------------------------------
// Pop-up cinema
// ---------------------------------------------------------------------------
export interface Venue {
  id: string;
  name: string;
  address_line1: string | null;
  address_line2: string | null;
  town: string | null;
  county: string | null;
  postcode: string | null;
  contact_name: string | null;
  phone: string | null;
  email: string | null;
  website: string | null;
  capacity: number | null;
  hire_basis: import('./domain/popups').HireBasis;
  hire_fee_pence: number | null;
  hire_share_pct: number | null;
  premises_licence_films: boolean;
  premises_licence_number: string | null;
  step_free: boolean | null;
  has_power: boolean | null;
  blackout: boolean | null;
  stage: import('./domain/popups').VenueStage;
  risk_assessed_on: ISODate | null;
  risk_assessed_by: string | null;
  risk_checks: string[];
  risk_notes: string | null;
  notes: string | null;
  is_demo: boolean;
  created_at: string;
}

export interface PopEvent {
  id: string;
  venue_id: string;
  film_id: string | null;
  title: string | null;
  event_date: ISODate;
  arrival_time: string;
  start_time: string | null;
  end_time: string;
  kit_id: string | null;
  kind: import('./domain/popups').EventKind;
  ticket_price_pence: number | null;
  capacity: number | null;
  hire_fee_pence: number | null;
  age_rating: string | null;
  status: import('./domain/popups').EventStatus;
  cancelled_reason: string | null;
  licence_status: import('./domain/popups').FilmLicenceStatus;
  licence_provider: string | null;
  licence_reference: string | null;
  licence_min_fee_pence: number | null;
  licence_share_pct: number | null;
  licence_copy_path: string | null;
  agreement_path: string | null;
  agreement_terms: string | null;
  permission: import('./domain/popups').EventPermission;
  ten_council: string | null;
  ten_reference: string | null;
  ten_sent_on: ISODate | null;
  ten_accepted_on: ISODate | null;
  notes: string | null;
  is_demo: boolean;
}

/** Who an invoice is to: a care home, or a venue for a hired pop-up screening. */
export function invoiceCustomer(inv: { homes?: Home | null; venues?: Venue | null; venue_id?: string | null; home_id?: string | null }): { name: string; address: string; email: string | null; href: string | null; kind: 'home' | 'venue' } {
  if (inv.venues) return { name: inv.venues.name, address: venueAddress(inv.venues), email: inv.venues.email, href: `/popups/venues/${inv.venues.id}`, kind: 'venue' };
  if (inv.homes) return { name: inv.homes.name, address: homeAddress(inv.homes), email: inv.homes.email, href: null, kind: 'home' };
  return { name: inv.venue_id ? 'Unknown venue' : 'Unknown home', address: '', email: null, href: null, kind: inv.venue_id ? 'venue' : 'home' };
}

export function venueAddress(v: Pick<Venue, 'address_line1' | 'address_line2' | 'town' | 'postcode'>): string {
  return [v.address_line1, v.address_line2, v.town, v.postcode].filter(Boolean).join(', ');
}
