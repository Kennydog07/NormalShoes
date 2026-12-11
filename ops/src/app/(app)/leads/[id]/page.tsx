import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ActivityCard } from '@/components/activity-card';
import { ContactsCard } from '@/components/contacts-card';
import { ActionButton, DraftForm } from '@/components/draft-form';
import { HomeFields } from '@/components/home-fields';
import { RouteBadge } from '@/components/status';
import { Alert, Badge, Card, Dl, PageHeader } from '@/components/ui';
import { fmtDate } from '@/lib/domain/dates';
import { requireUser } from '@/lib/supabase/server';
import { homeAddress, LEAD_STAGES, mapsUrl, stageLabel, type Activity, type Contact, type Home, type Lead } from '@/lib/types';
import { updateHome } from '../../homes/actions';
import { convertLead, deleteLead, setLeadStageForm } from '../actions';

export default async function LeadPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ edit?: string }> }) {
  const { id } = await params;
  const { edit } = await searchParams;
  const { supabase } = await requireUser();
  const { data: lead } = await supabase.from('leads').select('*').eq('id', id).maybeSingle<Lead>();
  if (!lead) notFound();
  const [{ data: home }, { data: contacts }, { data: activities }, { data: client }] = await Promise.all([
    supabase.from('homes').select('*').eq('id', lead.home_id).single<Home>(),
    supabase.from('contacts').select('*').eq('home_id', lead.home_id).order('created_at'),
    supabase.from('activities').select('*').eq('home_id', lead.home_id).order('occurred_at', { ascending: false }),
    supabase.from('clients').select('id').eq('home_id', lead.home_id).maybeSingle(),
  ]);
  if (!home) notFound();

  return (
    <>
      <PageHeader
        back={{ href: '/leads', label: 'Leads' }}
        title={home.name}
        subtitle={<span className="flex flex-wrap items-center gap-2"><Badge tone={lead.stage === 'won' ? 'green' : lead.stage === 'lost' ? 'red' : 'blue'}>{stageLabel(lead.stage)}</Badge><RouteBadge route={home.contact_route} />{home.group_name}</span>}
        actions={client ? <Link href={`/clients/${client.id}`} className="link text-sm">Open client record →</Link> : (
          <ActionButton action={convertLead.bind(null, lead.id)} variant="primary"
            confirm={`Convert ${home.name} into a client? Contacts and history are kept.`}>Convert to client</ActionButton>
        )}
      />

      {lead.stage === 'won' && !client && <div className="mb-4"><Alert tone="green" title="Won!">Tap “Convert to client” to set up their contract, licence and bookings.</Alert></div>}
      {home.contact_route === 'phone_only' && (
        <div className="mb-4"><Alert tone="red" title="Phone or letter only">
          This home is run by a sole trader or partnership, so it must not get marketing emails (PECR). Call{home.phone ? <> on <a className="font-semibold underline" href={`tel:${home.phone.replace(/\s/g, '')}`}>{home.phone}</a></> : ''} or write instead.
        </Alert></div>
      )}
      {home.contact_route === 'check_first' && (
        <div className="mb-4"><Alert tone="amber" title="Check before emailing">A charity, council or company in doubt: check it can receive marketing emails before you email. Phoning is fine.</Alert></div>
      )}
      {lead.stage === 'lost' && <div className="mb-4"><Alert tone="red" title="Lost">{lead.lost_reason}</Alert></div>}

      <div className="grid gap-5 lg:grid-cols-[1fr_1.2fr]">
        <div className="space-y-5">
          <Card title="Stage">
            <DraftForm action={setLeadStageForm.bind(null, lead.id)} submitLabel="Update stage">
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                {LEAD_STAGES.map((s) => (
                  <label key={s.value} className="cursor-pointer">
                    <input type="radio" name="stage" value={s.value} defaultChecked={lead.stage === s.value} className="peer sr-only" />
                    <span className="flex min-h-11 items-center justify-center rounded-lg border border-stone-300 px-2 text-sm peer-checked:border-brand-600 peer-checked:bg-brand-50 peer-checked:font-semibold peer-checked:text-brand-700 peer-focus-visible:ring-2">{s.label}</span>
                  </label>
                ))}
              </div>
              <input name="lost_reason" placeholder="Reason (required if lost)" defaultValue={lead.lost_reason ?? ''} className="input mt-3" aria-label="Lost reason" />
            </DraftForm>
            <p className="mt-2 text-xs text-stone-500">In this stage since {fmtDate(lead.stage_changed_at.slice(0, 10))}</p>
          </Card>

          <Card title="Home" actions={<Link href={edit ? `/leads/${id}` : `/leads/${id}?edit=1`} className="link text-sm">{edit ? 'Cancel' : 'Edit'}</Link>}>
            {edit ? (
              <DraftForm action={updateHome.bind(null, home.id, `/leads/${id}`)} draftKey={`home:${home.id}`}>
                <HomeFields home={home} />
              </DraftForm>
            ) : (
              <Dl items={[
                ['Address', homeAddress(home) && <a className="link" href={mapsUrl(home)} target="_blank" rel="noreferrer">{homeAddress(home)}</a>],
                ['Phone', home.phone && <a className="link" href={`tel:${home.phone.replace(/\s/g, '')}`}>{home.phone}</a>],
                ['Email', home.email && (home.contact_route === 'phone_only'
                  ? <span><span className="text-stone-500 line-through">{home.email}</span> <span className="text-xs font-semibold text-red-700">Do not email</span></span>
                  : <a className="link" href={`mailto:${home.email}`}>{home.email}</a>)],
                ['Website', home.website && <a className="link break-all" href={home.website} target="_blank" rel="noreferrer">{home.website.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '')}</a>],
                ['Care type', home.care_type],
                ['CQC rating', home.cqc_rating && (home.cqc_location_id
                  ? <a className="link" href={`https://www.cqc.org.uk/location/${home.cqc_location_id}`} target="_blank" rel="noreferrer">{home.cqc_rating}</a>
                  : home.cqc_rating)],
                ['Group', home.group_name],
                ['Beds / residents', [home.beds, home.residents].map((n) => n ?? '—').join(' / ')],
                ['Staff', home.staff_count],
                ['Source', home.source],
                ['Notes', home.notes && <span className="whitespace-pre-line">{home.notes}</span>],
              ]} />
            )}
          </Card>
          <ContactsCard homeId={home.id} contacts={(contacts ?? []) as Contact[]} />
          {!client && (
            <div className="text-right">
              <ActionButton action={deleteLead.bind(null, lead.id)} variant="danger" confirm={`Delete ${home.name} and all its history? This cannot be undone.`}>Delete lead</ActionButton>
            </div>
          )}
        </div>
        <ActivityCard homeId={home.id} activities={(activities ?? []) as Activity[]} />
      </div>
    </>
  );
}
