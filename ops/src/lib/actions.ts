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
  if (msg.includes('term_order')) return 'The contract end date must be after its start date.';
  return msg;
}
