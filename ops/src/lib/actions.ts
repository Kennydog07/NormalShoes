// Shape returned by every form server action, so the DraftForm component can keep
// the user's input on failure and only clear it once the server has saved.
export type ActionResult =
  | { ok: true; redirectTo?: string; message?: string }
  | { ok: false; error: string };

export const ok = (redirectTo?: string, message?: string): ActionResult => ({ ok: true, redirectTo, message });
export const fail = (error: string): ActionResult => ({ ok: false, error });

/** Turn Postgres / Supabase errors into plain English. */
export function friendlyDbError(e: { message?: string; code?: string } | null | undefined): string {
  const msg = e?.message ?? 'Something went wrong';
  if (msg.includes('Booking cannot be confirmed:')) {
    return msg.replace('Booking cannot be confirmed:', 'This booking cannot be confirmed yet:');
  }
  if (msg.includes('Event cannot be confirmed:')) {
    return msg.replace('Event cannot be confirmed:', 'This screening can’t be confirmed yet:');
  }
  if (msg.includes('would break a confirmed event')) return msg.replace(/^.*?(This change would break)/, '$1');
  if (msg.includes('diary_clash')) {
    return msg.includes('pop-up')
      ? 'This clashes with a pop-up screening at the same time. You can only be in one place at a time, so pick another time or cancel the screening first.'
      : 'This clashes with a care-home booking at the same time. You can only be in one place at a time, so pick another time or cancel that booking first.';
  }
  if (msg.includes('no_double_event')) return 'This clashes with another pop-up screening at the same time.';
  if (msg.includes('event_end_after_arrival')) return 'The clear-out time must be after the get-in time.';
  if (msg.includes('event_start_in_slot')) return 'The film must start between the get-in and clear-out times.';
  if (msg.includes('event_cancel_reason')) return 'Give a reason for cancelling.';
  if (msg.includes('event_on_sale_ticketed')) return 'Only ticketed screenings go on sale. A hired screening is sold by the venue.';
  if (msg.includes('event_ten_dates')) return 'The council can’t acknowledge the notice before it was sent.';
  if (msg.includes('events_venue_id_fkey')) return 'This venue has screenings, so it can’t be deleted. Mark it as dropped instead.';
  if (msg.includes('events_film_id_fkey')) return 'This film is booked for a pop-up screening, so it stays in the library.';
  if (msg.includes('no_double_booking')) {
    return 'This clashes with another booking at the same time. You can only be at one visit at a time, so pick another time or cancel the other booking first.';
  }
  if (msg.includes('end_after_arrival')) return 'The finish time must be after the arrival time.';
  if (msg.includes('lost_needs_reason')) return 'Please give a reason when marking a lead as lost.';
  if (msg.includes('signed_needs_date')) return 'Enter the date the contract was signed.';
  if (msg.includes('licence_dates')) return 'The licence expiry date must be after its start date.';
  if (msg.includes('fixed_fee_needs_amount')) return 'Enter the fixed recharge fee.';
  if (msg.includes('safety_needs_note')) return 'Say what was wrong with the safety check.';
  if (msg.includes('visit_times')) return 'The film must finish after it starts.';
  if (msg.includes('films_owner_title_year')) return 'That film is already in the library.';
  if (msg.includes('studios_owner_name')) return 'There is already a studio with that name.';
  if (msg.includes('visit_films') && msg.includes('foreign key')) return 'This film has been shown at a visit, so it stays in the library (the Filmbank return needs it).';
  if (msg.includes('films_studio_id_fkey')) return 'Films in the library use this studio, so it can’t be deleted. Mark it as not on the PVSL list instead.';
  if (msg.includes('expenses_one_mileage_per_visit')) return 'The mileage for that visit is already in your expenses.';
  if (msg.includes('expenses_one_per_licence')) return 'That licence payment is already in your expenses.';
  if (msg.includes('mileage_has_miles')) return 'Enter the miles for a mileage claim.';
  if (msg.includes('void_has_reason')) return 'Say why the invoice is being voided.';
  if (msg.includes('paid_has_date')) return 'Enter the date it was paid.';
  if (msg.includes('invoice_lines_booking_id_fkey')) return 'This visit is on an invoice, so it can’t be deleted. Void the invoice first.';
  if (msg.includes('invoice_lines_licence_id_fkey')) return 'This licence has been recharged on an invoice, so it can’t be deleted. Void the invoice first.';
  if (msg.includes('invoices_home_id_fkey')) return 'This home has invoices, so it can’t be deleted. Mark the client as ended instead.';
  if (msg.includes('ticket_rule:')) {
    const m = msg.replace(/^.*ticket_rule:\s*/, '');
    return m.charAt(0).toUpperCase() + m.slice(1) + '.';
  }
  if (msg.includes('ticket_sales_one_per_order')) return 'That order is already recorded for this screening (same ticketing site and reference).';
  if (msg.includes('sale_fees_within_gross')) return 'The fees can’t be more than what the buyer paid.';
  if (msg.includes('ticket_sales_quantity')) return 'Enter between 1 and 5,000 tickets.';
  if (msg.includes('invoice_one_customer')) return 'An invoice is to either a care home or a venue.';
  if (msg.includes('event_line_kind')) return 'A screening line can’t also be a visit or a licence recharge.';
  if (msg.includes('invoice_lines_event_id_fkey')) return 'This screening is on an invoice, so it can’t be deleted. Void the invoice first.';
  if (msg.includes('invoices_venue_id_fkey')) return 'This venue has invoices, so it can’t be deleted. Mark it as dropped instead.';
  if (msg.includes('term_order')) return 'The contract end date must be after its start date.';
  return msg;
}
