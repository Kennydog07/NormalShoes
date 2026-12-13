import { Card, PageHeader } from '@/components/ui';
import { isISODate, todayLondon } from '@/lib/domain/dates';
import { eventFormData } from '@/lib/popups';
import { requireUser } from '@/lib/supabase/server';
import { saveEvent } from '../actions';
import { EventForm } from '../event-form';

export const metadata = { title: 'New screening' };

export default async function NewEventPage({ searchParams }: { searchParams: Promise<{ venue?: string; date?: string }> }) {
  const sp = await searchParams;
  const { supabase } = await requireUser();
  const data = await eventFormData(supabase);
  return (
    <>
      <PageHeader title="New pop-up screening" back={{ href: '/popups', label: 'Pop-up cinema' }} />
      <Card><EventForm action={saveEvent.bind(null, null)} {...data} defaults={{ venueId: sp.venue, date: isISODate(sp.date) ? sp.date : todayLondon() }} /></Card>
    </>
  );
}
