import { DraftForm } from '@/components/draft-form';
import { HomeFields } from '@/components/home-fields';
import { Card, PageHeader } from '@/components/ui';
import { createLead } from '../actions';

export const metadata = { title: 'New lead' };

export default function NewLeadPage() {
  return (
    <>
      <PageHeader title="New lead" back={{ href: '/leads', label: 'Leads' }} />
      <Card>
        <DraftForm action={createLead} draftKey="new-lead" submitLabel="Create lead">
          <HomeFields withQuickContacts />
          <div className="mt-6 max-w-xs">
            <label className="label" htmlFor="follow_up_on">First follow-up</label>
            <input id="follow_up_on" name="follow_up_on" type="date" className="input" />
          </div>
        </DraftForm>
      </Card>
    </>
  );
}
