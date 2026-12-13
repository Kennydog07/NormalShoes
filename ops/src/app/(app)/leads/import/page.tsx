import Link from 'next/link';
import { DraftForm } from '@/components/draft-form';
import { Card, PageHeader } from '@/components/ui';
import { importLeads } from '../actions';

export const metadata = { title: 'Import leads' };

const fileInput = 'block w-full text-sm file:mr-3 file:min-h-11 file:rounded-lg file:border-0 file:bg-brand-50 file:px-4 file:font-semibold file:text-brand-700';

export default function ImportLeadsPage() {
  return (
    <>
      <PageHeader title="Import leads" back={{ href: '/leads', label: 'Leads' }}
        subtitle="Add a list of care homes, such as a CQC directory export, as new leads." />
      <div className="grid gap-5 lg:grid-cols-[1.2fr_1fr]">
        <Card>
          <DraftForm action={importLeads} submitLabel="Import">
            <div className="space-y-5">
              <div>
                <label className="label" htmlFor="file">Spreadsheet</label>
                <input id="file" name="file" type="file" required className={fileInput}
                  accept=".xlsx,.csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv" />
                <p className="hint">.xlsx or .csv, with a “Home name” column. Other columns are picked up by their headings.</p>
              </div>
              <div>
                <label className="label" htmlFor="source">Source</label>
                <input id="source" name="source" className="input" defaultValue="CQC care home list" />
              </div>
              <label className="flex items-start gap-3 text-sm">
                <input type="checkbox" name="include_all" className="mt-1 size-4" />
                <span>Also import homes <strong>not</strong> registered for older people
                  <span className="block text-stone-500">Learning disability, mental health and younger-adult homes are left out by default.</span></span>
              </label>
            </div>
          </DraftForm>
          <p className="mt-4 text-sm"><Link href="/leads" className="link">Back to Leads →</Link></p>
        </Card>
        <Card title="What gets imported">
          <ul className="list-disc space-y-1.5 pl-5 text-sm text-stone-700">
            <li>Each home becomes a lead at the <strong>New</strong> stage, with its address, phone, email, website, operator, beds and CQC rating.</li>
            <li>The registered manager and any named activities contact are added as contacts.</li>
            <li>Sole traders and partnerships are marked <strong className="text-red-700">Phone only</strong>: under PECR they must not get marketing emails. Charities, councils and companies in doubt are marked <strong className="text-amber-700">Check before emailing</strong>.</li>
            <li>Homes already in the app are skipped, so importing the same list twice adds nothing.</li>
            <li>Only staff and home details are imported. Nothing about residents.</li>
          </ul>
        </Card>
      </div>
    </>
  );
}
