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
  if (msg.includes('term_order')) return 'The contract end date must be after its start date.';
  return msg;
}
