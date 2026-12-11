import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { getStudios } from './data';
import { addDays, fmtDate, licenceYearFor, todayLondon, weekdayMon0 } from './domain/dates';

/**
 * Realistic demo data, all flagged is_demo so "Clear demo data" removes exactly it.
 * Fictional homes and staff; no residents.
 */
export async function loadDemoData(supabase: SupabaseClient) {
  const today = todayLondon();
  const t = <T,>(r: { data: T | null; error: { message: string } | null }): T => {
    if (r.error) throw new Error(r.error.message);
    return r.data as T;
  };
  const D = { is_demo: true };
  const D_LINE = { quantity: 1 };
  // Rows in one batch leave out different optional fields. Supabase would fill
  // those with NULL (breaking NOT NULL defaults such as is_billing), so ask it
  // to apply each column's default instead.
  const ins = (table: string, rows: Record<string, unknown> | Record<string, unknown>[]) =>
    supabase.from(table).insert(rows, { defaultToNull: false });

  // --- Clients -------------------------------------------------------------
  const homes = t(await ins('homes', [
    { ...D, name: 'Seaview House', address_line1: '14 Marine Parade', town: 'Eastbourne', county: 'East Sussex', postcode: 'BN21 3DX', phone: '01323 555 101', email: 'office@seaview.example', group_name: 'Coastal Care Homes', beds: 42, residents: 38, staff_count: 55, source: 'Referral' },
    { ...D, name: 'The Laurels', address_line1: '3 Priory Lane', town: 'Lewes', county: 'East Sussex', postcode: 'BN7 1AB', phone: '01273 555 202', email: 'manager@laurels.example', beds: 28, residents: 26, staff_count: 34, source: 'Cold call' },
    { ...D, name: 'Downsview Court', address_line1: '88 Dyke Road', town: 'Hove', county: 'East Sussex', postcode: 'BN3 6EH', phone: '01273 555 303', email: 'activities@downsview.example', group_name: 'Southdown Living', beds: 64, residents: 60, staff_count: 80, source: 'Event' },
  ]).select('id, name'));
  const [seaview, laurels, downsview] = homes;

  t(await ins('contacts', [
    { ...D, home_id: seaview.id, name: 'Priya Shah', role: 'manager', phone: '07700 900101', email: 'priya@seaview.example' },
    { ...D, home_id: seaview.id, name: 'Tom Hughes', role: 'activities_coordinator', phone: '07700 900102' },
    { ...D, home_id: seaview.id, name: 'Accounts', role: 'billing', email: 'accounts@coastalcare.example', is_billing: true },
    { ...D, home_id: laurels.id, name: 'Margaret Ellis', role: 'manager', phone: '07700 900201', email: 'margaret@laurels.example', is_billing: true },
    { ...D, home_id: downsview.id, name: 'Jo Bennett', role: 'activities_coordinator', phone: '07700 900301', email: 'jo@downsview.example' },
    { ...D, home_id: downsview.id, name: 'Sam Okafor', role: 'manager', phone: '07700 900302' },
  ]));

  const clients = t(await ins('clients', [
    { ...D, home_id: seaview.id, price_pence: 14900, started_on: addDays(today, -120) },
    { ...D, home_id: laurels.id, price_pence: 13900, started_on: addDays(today, -90), notes: 'Small lounge; screen fits on the left wall.' },
    { ...D, home_id: downsview.id, price_pence: 14900, started_on: addDays(today, -10) },
  ]).select('id, home_id'));
  const clientFor = (homeId: string) => clients.find((c: { home_id: string }) => c.home_id === homeId)!.id;

  const cancel = 'Either party may cancel an individual visit free of charge with at least 7 days’ notice. Either party may end this agreement with 30 days’ written notice.';
  t(await ins('contracts', [
    { ...D, client_id: clientFor(seaview.id), status: 'signed', term_start: addDays(today, -120), term_end: addDays(today, 245), price_pence: 14900, payment_terms_days: 14, cancellation_terms: cancel, licence_variant: 'home', sent_on: addDays(today, -125), signed_on: addDays(today, -121) },
    { ...D, client_id: clientFor(laurels.id), status: 'signed', term_start: addDays(today, -90), term_end: addDays(today, 275), price_pence: 13900, payment_terms_days: 14, cancellation_terms: cancel, licence_variant: 'normal_shoes', recharge_terms: 'The licence fee paid by Normal Shoes will be recharged to the Client at cost on the next invoice after the licence is issued or renewed.', sent_on: addDays(today, -95), signed_on: addDays(today, -92) },
    { ...D, client_id: clientFor(downsview.id), status: 'sent', term_start: addDays(today, -5), term_end: addDays(today, 360), price_pence: 14900, payment_terms_days: 14, cancellation_terms: cancel, licence_variant: 'home', sent_on: addDays(today, -6) },
  ]));

  // Licence years: cover the past six weeks of demo bookings as well as today.
  const year = licenceYearFor(today);
  const start = addDays(today, -45) < year.start ? licenceYearFor(addDays(today, -45)).start : year.start;
  t(await ins('licences', [
    { ...D, home_id: seaview.id, type: 'PVSL', holder_name: 'Seaview House', licence_number: 'PVSL-48213', start_date: start, expiry_date: year.end, group_size: 93, band_label: '1–249', cost_pence: 14667, copy_received_on: year.start, managed_by: 'home' },
    { ...D, home_id: laurels.id, type: 'PVSL', holder_name: 'The Laurels', licence_number: 'PVSL-50977', start_date: start, expiry_date: year.end, group_size: 60, band_label: '1–249', cost_pence: 14667, copy_received_on: addDays(year.start, 3), managed_by: 'normal_shoes', application_date: addDays(year.start, -14), amount_paid_pence: 17600, payment_reference: 'FB-INV-77120', recharge: 'at_cost' },
    { ...D, home_id: downsview.id, type: 'PVSL', holder_name: 'Downsview Court', licence_number: null, start_date: year.start, expiry_date: year.end, group_size: 140, band_label: '1–249', cost_pence: 14667, managed_by: 'home', notes: 'Home says it holds a licence; copy requested.' },
  ]));

  // --- Leads: one per stage -------------------------------------------------
  const leadHomes = t(await ins('homes', [
    { ...D, name: 'Cedar Lodge', town: 'Bexhill-on-Sea', county: 'East Sussex', postcode: 'TN39 3LH', phone: '01424 555 401', beds: 30, source: 'Website' },
    { ...D, name: 'Hollybank Care Home', town: 'Haywards Heath', county: 'West Sussex', postcode: 'RH16 1XU', phone: '01444 555 402', beds: 48, residents: 44, staff_count: 60, group_name: 'Southdown Living', source: 'Group introduction' },
    { ...D, name: 'Orchard View', town: 'Crawley', county: 'West Sussex', postcode: 'RH10 1EG', phone: '01293 555 403', beds: 36, source: 'Cold call' },
    { ...D, name: 'St Anne’s Residential', town: 'Worthing', county: 'West Sussex', postcode: 'BN11 1HD', phone: '01903 555 404', beds: 25, source: 'Referral' },
    { ...D, name: 'Meadowbrook House', town: 'Chichester', county: 'West Sussex', postcode: 'PO19 1RQ', phone: '01243 555 405', beds: 52, source: 'Event' },
    { ...D, name: 'Glenmore Nursing Home', town: 'Hastings', county: 'East Sussex', postcode: 'TN34 1QP', phone: '01424 555 406', beds: 70, source: 'Cold call' },
  ]).select('id, name'));
  const stages = ['new', 'contacted', 'taster_booked', 'taster_done', 'won', 'lost'] as const;
  t(await ins('leads', leadHomes.map((h: { id: string }, i: number) => ({
    ...D, home_id: h.id, stage: stages[i], stage_changed_at: new Date(Date.now() - (6 - i) * 3 * 86400000).toISOString(),
    lost_reason: stages[i] === 'lost' ? 'No budget for activities this year' : null,
  }))));
  t(await ins('contacts', [
    { ...D, home_id: leadHomes[1].id, name: 'Rachel Moore', role: 'activities_coordinator', phone: '07700 900402' },
    { ...D, home_id: leadHomes[2].id, name: 'Dev Patel', role: 'manager', phone: '07700 900403', email: 'dev@orchardview.example' },
    { ...D, home_id: leadHomes[3].id, name: 'Helen Clarke', role: 'manager', phone: '07700 900404' },
    { ...D, home_id: leadHomes[4].id, name: 'Chris Lowe', role: 'manager', email: 'chris@meadowbrook.example', is_billing: true },
  ]));
  t(await ins('activities', [
    { ...D, home_id: leadHomes[0].id, type: 'note', summary: 'Found via website enquiry form', follow_up_on: today },
    { ...D, home_id: leadHomes[1].id, type: 'call', summary: 'Spoke to Rachel, send brochure and prices', follow_up_on: addDays(today, -2), occurred_at: new Date(Date.now() - 5 * 86400000).toISOString() },
    { ...D, home_id: leadHomes[2].id, type: 'call', summary: 'Taster booked for next week', follow_up_on: addDays(today, 8) },
    { ...D, home_id: leadHomes[3].id, type: 'visit', summary: 'Taster went well: residents loved the musical', follow_up_on: today },
    { ...D, home_id: leadHomes[4].id, type: 'email', summary: 'Chris confirmed they want monthly visits' },
    { ...D, home_id: leadHomes[5].id, type: 'call', summary: 'Not this financial year' },
    { ...D, home_id: seaview.id, type: 'call', summary: 'Check DVD list before next visit', follow_up_on: addDays(today, 3) },
  ]));
  // Orchard View holds its own PVSL already (recorded so its taster can go ahead).
  t(await ins('licences', { ...D, home_id: leadHomes[2].id, type: 'PVSL', holder_name: 'Orchard View', start_date: year.start, expiry_date: year.end, managed_by: 'home', copy_received_on: addDays(today, -1) }));

  // --- Kit and a month of bookings -----------------------------------------
  const kits = t(await ins('kits', [
    { ...D, name: 'Demo kit 1', description: 'Epson projector, 100" screen, Bose PA, Blu-ray player' },
  ]).select('id'));
  const kit = kits[0].id;
  const bookings: Record<string, unknown>[] = [];
  for (let d = addDays(today, -14); d <= addDays(today, 16); d = addDays(d, 1)) {
    const wd = weekdayMon0(d);
    const past = d < today;
    if (wd === 1) bookings.push({ ...D, home_id: seaview.id, booking_date: d, arrival_time: '13:30', end_time: '16:30', type: 'paid', status: past ? 'completed' : 'confirmed', kit_id: kit });
    if (wd === 3) bookings.push({ ...D, home_id: laurels.id, booking_date: d, arrival_time: '14:00', end_time: '17:00', type: 'paid', status: past ? 'completed' : 'confirmed', kit_id: kit, notes: 'Park at the rear; use the side door.' });
    if (wd === 2 && !past) bookings.push({ ...D, home_id: downsview.id, booking_date: d, arrival_time: '14:30', end_time: '17:00', type: 'paid', status: 'provisional', kit_id: kit });
  }
  // Two older visits, already invoiced (one paid, one overdue) in the money demo below.
  bookings.push({ ...D, home_id: laurels.id, booking_date: addDays(today, -42), arrival_time: '14:00', end_time: '17:00', type: 'paid', status: 'completed', kit_id: kit });
  bookings.push({ ...D, home_id: seaview.id, booking_date: addDays(today, -35), arrival_time: '13:30', end_time: '16:30', type: 'paid', status: 'completed', kit_id: kit });
  bookings.push({ ...D, home_id: leadHomes[2].id, booking_date: nextWeekday(addDays(today, 7), 4), arrival_time: '14:00', end_time: '16:00', type: 'taster', status: 'provisional', kit_id: kit, notes: 'Free taster: bring the sample DVD list' });
  bookings.push({ ...D, home_id: seaview.id, booking_date: nextWeekday(addDays(today, -10), 4), arrival_time: '10:00', end_time: '12:00', type: 'paid', status: 'cancelled', cancelled_reason: 'Norovirus outbreak, home closed to visitors' });
  const made = t(await ins('bookings', bookings).select('id, home_id, booking_date, status')) as { id: string; home_id: string; booking_date: string; status: string }[];

  // --- Films and logged visits -------------------------------------------
  const studios = await getStudios(supabase);
  const studio = (name: string) => studios.find((s) => s.name === name)?.id ?? null;
  const films = t(await ins('films', [
    { ...D, title: 'Singin’ in the Rain', year: 1952, studio_id: studio('Warner Bros.'), certificate: 'U', runtime_minutes: 103 },
    { ...D, title: 'Casablanca', year: 1942, studio_id: studio('Warner Bros.'), certificate: 'U', runtime_minutes: 102 },
    { ...D, title: 'The Wizard of Oz', year: 1939, studio_id: studio('Warner Bros.'), certificate: 'U', runtime_minutes: 102 },
    { ...D, title: 'Paddington', year: 2014, studio_id: studio('StudioCanal'), certificate: 'PG', runtime_minutes: 95 },
    { ...D, title: 'Paddington 2', year: 2017, studio_id: studio('StudioCanal'), certificate: 'PG', runtime_minutes: 103 },
    { ...D, title: 'The Railway Children', year: 1970, studio_id: studio('StudioCanal'), certificate: 'U', runtime_minutes: 110 },
    { ...D, title: 'Calendar Girls', year: 2003, notes: 'Demo: studio not set yet, so it shows on the return as needing attention' },
  ]).select('id, title')) as { id: string; title: string }[];
  const film = (title: string) => films.find((f) => f.title === title)!.id;
  // Log every past visit except the most recent one, which is left for the "not logged" alert.
  const past = made.filter((b) => b.status === 'completed').sort((a, b) => a.booking_date.localeCompare(b.booking_date));
  const plan: [string[], number, string | null, string | null][] = [
    [['Singin’ in the Rain'], 22, 'Lots of singing along; staff asked for another musical', null],
    [['Calendar Girls'], 19, null, 'Disc skipped near the end'],
    [['Paddington'], 18, 'Big laughs at the bathroom scene', 'Room too bright: ask for the blinds next time'],
    [['Casablanca', 'The Railway Children'], 20, 'Double bill went down well', null],
    [['The Wizard of Oz'], 25, null, null],
  ];
  for (const [i, b] of past.slice(0, -1).entries()) {
    const [titles, audience, highlights, issues] = plan[i % plan.length];
    t(await supabase.rpc('save_visit', {
      p_visit: { booking_id: b.id, safety_check_ok: true, audience, started_at: '14:15', finished_at: '16:00', miles: b.home_id === seaview.id ? 46 : 18.5, highlights, issues },
      p_films: titles.map((x) => ({ film_id: film(x), format: x.startsWith('Paddington') ? 'bluray' : 'dvd' })),
    }));
  }

  // --- Money: two issued invoices, mileage and a few receipts --------------
  const byDate = (home: string, d: string) => made.find((b) => b.home_id === home && b.booking_date === d)!.id;
  const laurelsOld = byDate(laurels.id, addDays(today, -42));
  const seaviewOld = byDate(seaview.id, addDays(today, -35));
  const [laurelsLicence] = t(await supabase.from('licences').select('id').eq('home_id', laurels.id)) as { id: string }[];
  const invoices = t(await ins('invoices', [
    { ...D, home_id: laurels.id, payment_terms_days: 14, period_label: null },
    { ...D, home_id: seaview.id, payment_terms_days: 14, period_label: null },
  ]).select('id, home_id')) as { id: string; home_id: string }[];
  const invFor = (h: string) => invoices.find((i) => i.home_id === h)!.id;
  t(await ins('invoice_lines', [
    { ...D_LINE, invoice_id: invFor(laurels.id), kind: 'visit', booking_id: laurelsOld, description: `Film afternoon, ${fmtDate(addDays(today, -42))}`, unit_pence: 13900, position: 1 },
    { ...D_LINE, invoice_id: invFor(laurels.id), kind: 'licence_recharge', licence_id: laurelsLicence.id, description: 'Public Video Screening Licence arranged on your behalf (PVSL-50977)', unit_pence: 17600, position: 2 },
    { ...D_LINE, invoice_id: invFor(seaview.id), kind: 'visit', booking_id: seaviewOld, description: `Film afternoon, ${fmtDate(addDays(today, -35))}`, unit_pence: 14900, position: 1 },
  ]));
  t(await supabase.rpc('issue_invoice', { p_invoice: invFor(laurels.id), p_issue_date: addDays(today, -40) }));
  t(await supabase.rpc('issue_invoice', { p_invoice: invFor(seaview.id), p_issue_date: addDays(today, -34) }));
  const sentAt = (d: string) => `${d}T10:00:00Z`;
  t(await supabase.from('invoices').update({ sent_at: sentAt(addDays(today, -40)), sent_to: 'margaret@laurels.example' }).eq('id', invFor(laurels.id)));
  t(await supabase.from('invoices').update({ sent_at: sentAt(addDays(today, -34)), sent_to: 'accounts@coastalcare.example', status: 'paid', paid_on: addDays(today, -22), paid_method: 'bank_transfer' }).eq('id', invFor(seaview.id)));

  // Mileage claimed for the two older visits; the recent ones are left to claim.
  t(await ins('expenses', [
    { ...D, spent_on: addDays(today, -42), category: 'mileage', miles: 18.5, amount_pence: 833, booking_id: laurelsOld, method: 'personal', description: `The Laurels visit, ${fmtDate(addDays(today, -42))} (18.5 miles round trip)` },
    { ...D, spent_on: addDays(today, -35), category: 'mileage', miles: 46, amount_pence: 2070, booking_id: seaviewOld, method: 'personal', description: `Seaview House visit, ${fmtDate(addDays(today, -35))} (46 miles round trip)` },
    { ...D, spent_on: addDays(today, -30), category: 'equipment', amount_pence: 1299, method: 'card', supplier: 'Argos', description: 'HDMI cable, 10 m' },
    { ...D, spent_on: addDays(today, -20), category: 'films_media', amount_pence: 2398, method: 'card', supplier: 'HMV', description: 'Paddington and Paddington 2 on Blu-ray' },
    { ...D, spent_on: addDays(today, -60), category: 'insurance', amount_pence: 18500, method: 'bank_transfer', supplier: 'Demo Insurance Ltd', description: 'Public liability insurance, 12 months' },
  ]));

  // --- Equipment, PAT, insurance and DBS --------------------------------------
  const kitItems = t(await ins('equipment', [
    { ...D, kit_id: kit, name: 'Epson projector', category: 'projector', make: 'Epson', model: 'EH-TW7100', serial_number: 'X5DEMO0001', purchased_on: addDays(today, -400), cost_pence: 89900, supplier: 'Projector Point' },
    { ...D, kit_id: kit, name: '100" pull-up screen', category: 'screen', needs_pat: false },
    { ...D, kit_id: kit, name: 'Bose PA speaker', category: 'audio', make: 'Bose', model: 'S1 Pro' },
    { ...D, kit_id: kit, name: 'Blu-ray player', category: 'player', make: 'Sony', model: 'BDP-S3700' },
    { ...D, kit_id: kit, name: '4-way extension reel', category: 'power', notes: 'Demo: failed its last PAT test' },
    { ...D, kit_id: kit, name: 'HDMI cable, 10 m', category: 'cable', needs_pat: false },
  ]).select('id, name')) as { id: string; name: string }[];
  const eq = (name: string) => kitItems.find((e) => e.name === name)!.id;
  t(await ins('pat_tests', [
    { ...D, equipment_id: eq('Epson projector'), tested_on: addDays(today, -340), result: 'pass', tester: 'Sussex PAT Services' },
    { ...D, equipment_id: eq('Bose PA speaker'), tested_on: addDays(today, -60), result: 'pass', tester: 'Sussex PAT Services' },
    { ...D, equipment_id: eq('Blu-ray player'), tested_on: addDays(today, -380), result: 'pass', tester: 'Sussex PAT Services' },
    { ...D, equipment_id: eq('4-way extension reel'), tested_on: addDays(today, -340), result: 'pass', tester: 'Sussex PAT Services' },
    { ...D, equipment_id: eq('4-way extension reel'), tested_on: addDays(today, -5), result: 'fail', tester: 'Callum', notes: 'Cracked plug casing' },
  ]));
  const pols = t(await ins('insurance_policies', [
    { ...D, kind: 'public_liability', insurer: 'Demo Insurance Ltd', policy_number: 'DEMO-PL-1', cover_pence: 500000000, start_date: addDays(today, -60), end_date: addDays(today, 305), premium_pence: 18500 },
    { ...D, kind: 'equipment', insurer: 'Demo Insurance Ltd', policy_number: 'DEMO-EQ-1', cover_pence: 1000000, start_date: addDays(today, -340), end_date: addDays(today, 25), premium_pence: 6400 },
  ]).select('id, kind')) as { id: string; kind: string }[];
  // The public liability premium already in the demo expenses belongs to that policy.
  t(await supabase.from('expenses').update({ policy_id: pols.find((p) => p.kind === 'public_liability')!.id }).eq('is_demo', true).eq('category', 'insurance'));
  t(await ins('dbs_checks', { ...D, person_name: 'Callum', level: 'enhanced', workforce: 'Adult', certificate_number: '001234567890', issued_on: addDays(today, -900) }));

  // --- Pop-up cinema -----------------------------------------------------------
  const venues = t(await ins('venues', [
    { ...D, name: 'Steyning Centre', address_line1: 'Fletchers Croft', town: 'Steyning', county: 'West Sussex', postcode: 'BN44 3XZ', contact_name: 'Hall bookings', phone: '01903 555 401', capacity: 120, hire_basis: 'fixed', hire_fee_pence: 9000, premises_licence_films: true, premises_licence_number: 'DEMO-PL-0417', step_free: true, has_power: true, blackout: true, stage: 'agreed', risk_assessed_on: addDays(today, -30), risk_assessed_by: 'Callum', risk_checks: ['exits', 'evacuation', 'capacity', 'cables', 'pat', 'lighting', 'screen', 'first_aid', 'access', 'safeguarding'], risk_notes: 'Stage steps unlit: gaffer-tape edges and keep a floor light on during the film.' },
    { ...D, name: 'The Old Barn Garden', town: 'Henfield', county: 'West Sussex', capacity: 80, hire_basis: 'share', hire_share_pct: 20, premises_licence_films: false, step_free: true, has_power: false, stage: 'contacted', notes: 'Outdoor: needs the generator and a weather plan.' },
  ]).select('id, name')) as { id: string; name: string }[];
  const venue = (n: string) => venues.find((v) => v.name === n)!.id;
  const popFilm = (title: string) => films.find((f: { title: string }) => f.title === title)?.id ?? films[0].id;
  const events = t(await ins('events', [
    { ...D, venue_id: venue('Steyning Centre'), film_id: popFilm('Singin\u2019 in the Rain'), event_date: nextWeekday(addDays(today, 8), 4), arrival_time: '18:00', start_time: '19:30', end_time: '22:30', kit_id: kit, kind: 'ticketed', ticket_price_pence: 800, capacity: 100, age_rating: 'U', licence_status: 'confirmed', licence_provider: 'Filmbank', licence_reference: 'DEMO-SL-2201', licence_min_fee_pence: 10000, licence_share_pct: 35, agreement_terms: '£90 hall hire, 6pm to 11pm. We stack the chairs. Bar run by the Friends of the Centre.', permission: 'venue_licence', status: 'confirmed' },
    { ...D, venue_id: venue('The Old Barn Garden'), film_id: popFilm('Paddington'), event_date: nextWeekday(addDays(today, 24), 5), arrival_time: '17:00', start_time: '20:30', end_time: '23:00', kind: 'ticketed', ticket_price_pence: 1000, capacity: 70, age_rating: 'PG', licence_status: 'applied', licence_provider: 'Filmbank', licence_min_fee_pence: 10000, licence_share_pct: 35, permission: 'ten', ten_council: 'Horsham District Council', status: 'draft' },
    // Last month the Centre hired Callum for its own members' night: it has happened and is waiting to be invoiced.
    { ...D, venue_id: venue('Steyning Centre'), film_id: popFilm('Paddington'), event_date: nextWeekday(addDays(today, -24), 4), arrival_time: '17:30', start_time: '19:00', end_time: '21:30', kind: 'hired', hire_fee_pence: 22000, capacity: 60, age_rating: 'PG', licence_status: 'confirmed', licence_provider: 'Filmbank', licence_reference: 'DEMO-SL-2188', licence_min_fee_pence: 10000, agreement_terms: 'Members’ night: the Centre pays £220 and sells its own tickets.', permission: 'venue_licence', status: 'done' },
  ]).select('id, status')) as { id: string; status: string }[];
  // Early sales for the confirmed screening: online orders (references only, never buyers' names) and a refund.
  const steyning = events.find((e) => e.status === 'confirmed')!.id;
  const sale = (ref: string, daysAgo: number, qty: number, refunded = false) => ({
    ...D, event_id: steyning, source: 'ticketsource', reference: ref, sold_on: addDays(today, -daysAgo), quantity: qty,
    gross_pence: qty * 800, fees_pence: Math.round(qty * 800 * 0.05), refunded,
  });
  t(await ins('ticket_sales', [
    sale('DEMO-TS-1001', 12, 2), sale('DEMO-TS-1002', 10, 4), sale('DEMO-TS-1003', 9, 1, true), sale('DEMO-TS-1004', 6, 6), sale('DEMO-TS-1005', 3, 2),
  ]));
  t(await ins('expenses', { ...D, spent_on: addDays(today, -14), category: 'advertising', description: 'A3 posters for the Steyning screening', supplier: 'Demo Print Shop', method: 'card', amount_pence: 2400, event_id: steyning }));
}

function nextWeekday(from: string, wd: number) {
  let d = from;
  while (weekdayMon0(d) !== wd) d = addDays(d, 1);
  return d;
}

export async function clearDemoData(supabase: SupabaseClient) {
  // Invoices first: they hold on to homes, bookings and licences. Demo invoices
  // (and any raised for a demo home) may be deleted even once issued.
  const r0 = await supabase.from('invoices').delete().eq('is_demo', true);
  if (r0.error) throw new Error(r0.error.message);
  const r00 = await supabase.from('expenses').delete().eq('is_demo', true);
  if (r00.error) throw new Error(r00.error.message);
  // Pop-ups before kits, films and venues: events hold on to all three. Ticket sales go with their screening.
  for (const table of ['ticket_sales', 'events', 'venues']) {
    const r = await supabase.from(table).delete().eq('is_demo', true);
    if (r.error) throw new Error(r.error.message);
  }
  for (const table of ['equipment', 'insurance_policies', 'dbs_checks']) {
    const r = await supabase.from(table).delete().eq('is_demo', true);   // PAT tests go with their equipment
    if (r.error) throw new Error(r.error.message);
  }
  // Homes cascade to contacts, leads, activities, clients (and their contracts), licences and bookings.
  const r1 = await supabase.from('homes').delete().eq('is_demo', true);
  if (r1.error) throw new Error(r1.error.message);
  const r2 = await supabase.from('kits').delete().eq('is_demo', true);
  if (r2.error) throw new Error(r2.error.message);
  // Demo films go too, unless Callum has since logged one at a real visit (the return needs it).
  const used = await supabase.from('visit_films').select('film_id');
  if (used.error) throw new Error(used.error.message);
  const popUsed = await supabase.from('events').select('film_id');
  if (popUsed.error) throw new Error(popUsed.error.message);
  const keep = new Set([...((used.data ?? []) as { film_id: string }[]), ...((popUsed.data ?? []) as { film_id: string | null }[])].map((r) => r.film_id).filter(Boolean));
  const demoFilms = await supabase.from('films').select('id').eq('is_demo', true);
  if (demoFilms.error) throw new Error(demoFilms.error.message);
  const drop = ((demoFilms.data ?? []) as { id: string }[]).map((f) => f.id).filter((id) => !keep.has(id));
  if (drop.length) {
    const r3 = await supabase.from('films').delete().in('id', drop);
    if (r3.error) throw new Error(r3.error.message);
  }
}
