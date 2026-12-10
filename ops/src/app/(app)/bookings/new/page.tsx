import { Card, PageHeader } from '@/components/ui';
import { getSettings } from '@/lib/data';
import { isISODate, todayLondon } from '@/lib/domain/dates';
import { requireUser } from '@/lib/supabase/server';
import { saveBooking } from '../actions';
import { BookingForm } from '../booking-form';
import { bookingFormData } from '../shared';

export const metadata = { title: 'New booking' };

export default async function NewBookingPage({ searchParams }: { searchParams: Promise<{ home?: string; date?: string }> }) {
  const sp = await searchParams;
  const { supabase } = await requireUser();
  const [{ homes, kits }, settings] = await Promise.all([bookingFormData(supabase), getSettings(supabase)]);
  return (
    <>
      <PageHeader title="New booking" back={{ href: '/calendar', label: 'Calendar' }} />
      <Card>
        <BookingForm action={saveBooking.bind(null, null)} homes={homes} kits={kits} tasterRequiresContract={settings.taster_requires_contract}
          defaults={{ homeId: sp.home, date: isISODate(sp.date) ? sp.date : todayLondon(), arrival: '14:00', visitMinutes: settings.default_visit_minutes }} />
      </Card>
      <p className="mt-4 text-xs text-stone-500">Bookings are private to you and the home. Nothing here is ever published or shareable.</p>
    </>
  );
}
