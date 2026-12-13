import { notFound } from 'next/navigation';
import { DraftForm } from '@/components/draft-form';
import { Alert, Card, Field, PageHeader } from '@/components/ui';
import { fmtDateLong } from '@/lib/domain/dates';
import { TICKET_SOURCES } from '@/lib/domain/ticket-import';
import { eventTitle } from '@/lib/popups';
import { requireUser } from '@/lib/supabase/server';
import type { Film, PopEvent } from '@/lib/types';
import { importSales } from '../../money-actions';

export const metadata = { title: 'Import ticket sales' };

export default async function ImportSalesPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { supabase } = await requireUser();
  const { data: e } = await supabase.from('events').select('id, title, event_date, kind, status, films(title), venues(name)').eq('id', id)
    .maybeSingle<Pick<PopEvent, 'id' | 'title' | 'event_date' | 'kind' | 'status'> & { films: Pick<Film, 'title'> | null; venues: { name: string } | null }>();
  if (!e) notFound();
  const title = eventTitle(e);
  return (
    <>
      <PageHeader back={{ href: `/popups/${id}`, label: title }} title="Import ticket sales" subtitle={`${title} · ${fmtDateLong(e.event_date)}${e.venues ? ` · ${e.venues.name}` : ''}`} />
      <div className="max-w-xl space-y-4">
        {e.kind !== 'ticketed' ? <Alert tone="amber">This screening was hired by the venue, so it has no ticket sales. Invoice the venue instead.</Alert>
          : !['confirmed', 'on_sale', 'done'].includes(e.status) ? <Alert tone="amber">Confirm the screening before recording ticket sales.</Alert> : (
            <Card>
              <ol className="mb-4 list-decimal space-y-1 pl-5 text-sm text-stone-600">
                <li><strong>TicketSource:</strong> open the event, then Bookings, and export the bookings as CSV.</li>
                <li><strong>Eventbrite:</strong> open the event, then Orders (under Reporting), and export the orders as CSV or Excel.</li>
                <li>Upload the file here. You can import the same file again later: orders already recorded are skipped.</li>
              </ol>
              <p className="mb-4 text-sm text-stone-600">Only order references, dates, numbers of tickets and amounts are kept. Buyers’ names and emails in the file are ignored.</p>
              <DraftForm action={importSales.bind(null, id)} submitLabel="Import" resetOnSuccess className="space-y-3">
                <Field label="Orders file" name="file"><input id="file" name="file" type="file" required accept=".csv,.xlsx,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" className="block w-full text-sm" /></Field>
                <Field label="Ticketing site" name="source">
                  <select id="source" name="source" defaultValue="auto" className="input">
                    <option value="auto">Work it out from the file</option>
                    {TICKET_SOURCES.filter((t) => t.value !== 'door').map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
                  </select>
                </Field>
                <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="several" className="h-5 w-5" /> The file is only this screening (even if it names several events)</label>
              </DraftForm>
              <p className="mt-4 text-sm"><a href={`/popups/${id}`} className="link">Back to the screening</a></p>
            </Card>
          )}
      </div>
    </>
  );
}
