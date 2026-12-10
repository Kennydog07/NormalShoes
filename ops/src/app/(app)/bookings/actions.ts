'use server';

import { fail, ok, type ActionResult } from '@/lib/actions';
import { addMinutesToTime } from '@/lib/domain/dates';
import { getSettings } from '@/lib/data';
import { reqDate, reqStr, str, time } from '@/lib/form';
import { check, run } from '@/lib/safe-action';
import type { BookingStatus } from '@/lib/types';

export async function saveBooking(id: string | null, fd: FormData): Promise<ActionResult> {
  return run(async ({ supabase }) => {
    const settings = await getSettings(supabase);
    const arrival = time(fd, 'arrival_time', 'Arrival time');
    const endRaw = str(fd, 'end_time');
    const status = (str(fd, 'status') ?? 'provisional') as BookingStatus;
    const row = {
      home_id: reqStr(fd, 'home_id', 'Care home'),
      booking_date: reqDate(fd, 'booking_date', 'Date'),
      arrival_time: arrival,
      end_time: endRaw ? time(fd, 'end_time', 'Finish time') : addMinutesToTime(arrival, settings.default_visit_minutes),
      type: str(fd, 'type') === 'taster' ? 'taster' : 'paid',
      status: status === 'confirmed' ? 'confirmed' : id ? status : 'provisional',
      kit_id: str(fd, 'kit_id'),
      notes: str(fd, 'notes'),
    };
    if (id) {
      check(await supabase.from('bookings').update(row).eq('id', id));
      return ok(`/bookings/${id}`);
    }
    const created = check(await supabase.from('bookings').insert(row).select('id').single());
    return ok(`/bookings/${created.id}`);
  });
}

export async function setBookingStatus(id: string, status: BookingStatus, reason?: string): Promise<ActionResult> {
  return run(async ({ supabase }) => {
    if (status === 'cancelled' && !reason) return fail('Give a reason for cancelling.');
    check(await supabase.from('bookings').update({ status, cancelled_reason: status === 'cancelled' ? reason : null }).eq('id', id));
    return ok();
  });
}

export async function cancelBooking(id: string, fd: FormData): Promise<ActionResult> {
  return setBookingStatus(id, 'cancelled', str(fd, 'reason') ?? undefined);
}

/** Remove a visit log; the booking goes back to confirmed so it can be logged again. */
export async function deleteVisit(bookingId: string): Promise<ActionResult> {
  return run(async ({ supabase }) => {
    check(await supabase.from('visits').delete().eq('booking_id', bookingId));
    check(await supabase.from('bookings').update({ status: 'confirmed' }).eq('id', bookingId).eq('status', 'completed'));
    return ok(`/bookings/${bookingId}`);
  });
}
