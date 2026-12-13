import { DraftForm } from '@/components/draft-form';
import { HomeFields } from '@/components/home-fields';
import { Card, PageHeader } from '@/components/ui';
import { getSettings } from '@/lib/data';
import { penceToInput } from '@/lib/domain/money';
import { requireUser } from '@/lib/supabase/server';
import { createClient } from '../actions';

export const metadata = { title: 'New client' };

export default async function NewClientPage() {
  const { supabase } = await requireUser();
  const s = await getSettings(supabase);
  return (
    <>
      <PageHeader title="New client" subtitle="For a home that skipped the leads pipeline. Otherwise convert the lead." back={{ href: '/clients', label: 'Clients' }} />
      <Card>
        <DraftForm action={createClient} draftKey="new-client" submitLabel="Create client">
          <HomeFields withQuickContacts />
          <div className="mt-6 grid max-w-md grid-cols-2 gap-4">
            <div><label className="label" htmlFor="price">Price per visit (£)</label><input id="price" name="price" inputMode="decimal" defaultValue={penceToInput(s.default_price_pence)} className="input" /></div>
            <div><label className="label" htmlFor="payment_terms_days">Payment terms (days)</label><input id="payment_terms_days" name="payment_terms_days" type="number" defaultValue={s.default_payment_terms_days} className="input" /></div>
          </div>
        </DraftForm>
      </Card>
    </>
  );
}
