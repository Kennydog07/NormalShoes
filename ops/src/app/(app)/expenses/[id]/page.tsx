import { notFound } from 'next/navigation';
import { ActionButton, DraftForm } from '@/components/draft-form';
import { Alert, Card, PageHeader } from '@/components/ui';
import { todayLondon } from '@/lib/domain/dates';
import { categoryLabel } from '@/lib/domain/invoicing';
import { fmtMoney } from '@/lib/domain/money';
import { requireUser } from '@/lib/supabase/server';
import { screeningOptions } from '@/lib/popups';
import type { Expense } from '@/lib/types';
import { deleteExpense, updateExpense } from '../actions';
import { ExpenseFields } from '../expense-fields';

export const metadata = { title: 'Expense' };

export default async function ExpensePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { supabase } = await requireUser();
  const { data: e } = await supabase.from('expenses').select('*').eq('id', id).maybeSingle<Expense>();
  if (!e) notFound();
  const screenings = await screeningOptions(supabase, e.event_id);
  return (
    <>
      <PageHeader back={{ href: '/expenses', label: 'Expenses' }} title={e.description} subtitle={`${categoryLabel(e.category)} · ${fmtMoney(e.amount_pence)}`}
        actions={e.receipt_path ? <a href={`/files?path=${encodeURIComponent(e.receipt_path)}`} target="_blank" rel="noopener" className="inline-flex min-h-11 items-center rounded-lg border border-stone-300 bg-white px-4 text-sm font-semibold md:min-h-9">View receipt</a> : undefined} />
      <div className="max-w-xl space-y-4">
        {(e.booking_id || e.licence_id) && <Alert tone="blue">This was created from {e.booking_id ? 'a visit log' : 'a licence'}. Deleting it puts it back on the list to claim.</Alert>}
        {e.event_id && <Alert tone="blue">This is a cost of a <a href={`/popups/${e.event_id}`} className="underline">pop-up screening</a>.</Alert>}
        <Card>
          <DraftForm action={updateExpense.bind(null, e.id)} draftKey={`expense:${e.id}`}>
            <ExpenseFields e={e} today={todayLondon()} screenings={screenings} />
          </DraftForm>
        </Card>
        <ActionButton action={deleteExpense.bind(null, e.id)} variant="danger" confirm="Delete this expense?">Delete expense</ActionButton>
      </div>
    </>
  );
}
