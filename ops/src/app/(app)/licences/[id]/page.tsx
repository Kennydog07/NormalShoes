import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ActionButton } from '@/components/draft-form';
import { LicenceBadge, ManagerBadge } from '@/components/status';
import { Alert, Card, PageHeader } from '@/components/ui';
import { getSettings, getTariff } from '@/lib/data';
import { addDays, fmtDate, licenceYearFor, todayLondon } from '@/lib/domain/dates';
import { hasCopy, licenceStatus } from '@/lib/domain/licence';
import { requireUser } from '@/lib/supabase/server';
import type { Licence } from '@/lib/types';
import { deleteLicence, markCopyReceived, saveLicence } from '../actions';
import { LicenceForm } from '../licence-form';
import { homeOptions } from '../shared';
import { homeDirectory } from '@/lib/homes';

export default async function LicencePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { supabase } = await requireUser();
  const { data: licence } = await supabase.from('licences').select('*').eq('id', id).maybeSingle<Licence>();
  if (!licence) notFound();
  const [homes, tariff, settings, dir] = await Promise.all([homeOptions(supabase), getTariff(supabase), getSettings(supabase), homeDirectory(supabase)]);
  const today = todayLondon();
  const ref = dir.find((h) => h.id === licence.home_id);
  const back = ref ? (ref.clientId ? `${ref.href}?tab=licence` : ref.href) : '/licences';
  const next = licenceYearFor(addDays(licence.expiry_date, 1));
  return (
    <>
      <PageHeader back={{ href: back, label: ref?.name ?? 'Licences' }}
        title={`${licence.type} · ${ref?.name ?? ''}`}
        subtitle={<span className="flex flex-wrap items-center gap-2"><LicenceBadge status={licenceStatus(licence, today, Math.max(...settings.alert_days))} /><ManagerBadge by={licence.managed_by} /> {fmtDate(licence.start_date)} – {fmtDate(licence.expiry_date)}</span>}
        actions={<Link href={`/licences/new?home=${licence.home_id}`} className="link text-sm">Add renewal ({fmtDate(next.start)} – {fmtDate(next.end)})</Link>} />
      {!hasCopy(licence) && (
        <div className="mb-4">
          <Alert tone="red" title="No copy on file">
            {licence.managed_by === 'home' ? 'Ask the home for a copy of their licence.' : 'Upload the licence Filmbank issued.'} Bookings can’t be confirmed until a copy is on file.
            <div className="mt-2"><ActionButton action={markCopyReceived.bind(null, licence.id)}>Mark copy received today</ActionButton></div>
          </Alert>
        </div>
      )}
      <Card>
        <LicenceForm action={saveLicence.bind(null, licence.id)} licence={licence} homes={homes} tariff={tariff}
          defaults={{ start: licence.start_date, end: licence.expiry_date }} nsRecharge={{ mode: settings.ns_recharge_mode, fee: settings.ns_recharge_fee_pence }} />
      </Card>
      <div className="mt-4 text-right">
        <ActionButton action={deleteLicence.bind(null, licence.id, back)} variant="danger" confirm="Delete this licence record?">Delete licence</ActionButton>
      </div>
    </>
  );
}
