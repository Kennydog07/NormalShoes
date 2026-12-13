import { Card, PageHeader } from '@/components/ui';
import { getSettings, getTariff } from '@/lib/data';
import { licenceYearFor, todayLondon } from '@/lib/domain/dates';
import { requireUser } from '@/lib/supabase/server';
import { saveLicence } from '../actions';
import { LicenceForm } from '../licence-form';
import { homeOptions } from '../shared';
import { homeDirectory } from '@/lib/homes';

export const metadata = { title: 'New licence' };

export default async function NewLicencePage({ searchParams }: { searchParams: Promise<{ home?: string }> }) {
  const { home } = await searchParams;
  const { supabase } = await requireUser();
  const [homes, tariff, settings, dir] = await Promise.all([homeOptions(supabase), getTariff(supabase), getSettings(supabase), homeDirectory(supabase)]);
  const ref = dir.find((h) => h.id === home);
  const year = licenceYearFor(todayLondon());
  return (
    <>
      <PageHeader title="Add licence" back={ref ? { href: ref.clientId ? `${ref.href}?tab=licence` : ref.href, label: ref.name } : { href: '/licences', label: 'Licences' }}
        subtitle="Filmbank PVSL licence years run 1 May to 30 April." />
      <Card>
        <LicenceForm action={saveLicence.bind(null, null)} homes={homes} defaultHomeId={home} tariff={tariff}
          defaults={year} nsRecharge={{ mode: settings.ns_recharge_mode, fee: settings.ns_recharge_fee_pence }} />
      </Card>
    </>
  );
}
