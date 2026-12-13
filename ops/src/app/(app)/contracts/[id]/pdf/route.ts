import { renderToBuffer } from '@react-pdf/renderer';
import { createElement } from 'react';
import { NextResponse } from 'next/server';
import { getSettings } from '@/lib/data';
import { ContractPdf } from '@/lib/pdf/contract-pdf';
import { supabaseServer, signedInUser } from '@/lib/supabase/server';
import { homeAddress, type Client, type Contract, type Home } from '@/lib/types';
import { loadLogo } from '@/lib/logo';

export const runtime = 'nodejs';

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await supabaseServer();
  const user = { user: await signedInUser(supabase) };
  if (!user.user) return new NextResponse('Not found', { status: 404 });
  const { data: contract } = await supabase.from('contracts').select('*, clients(*, homes(*))').eq('id', id)
    .maybeSingle<Contract & { clients: Client & { homes: Home } }>();
  if (!contract) return new NextResponse('Not found', { status: 404 });
  const settings = await getSettings(supabase);
  const home = contract.clients.homes;
  const doc = createElement(ContractPdf, {
    reference: contract.id.slice(0, 8).toUpperCase(),
    c: {
      businessName: settings.business_name,
      businessAddress: settings.business_address,
      logo: await loadLogo(supabase, settings.logo_path),
      homeName: home.name,
      homeAddress: homeAddress(home),
      termStart: contract.term_start,
      termEnd: contract.term_end,
      pricePence: contract.price_pence,
      paymentTermsDays: contract.payment_terms_days,
      cancellationTerms: contract.cancellation_terms,
      licenceVariant: contract.licence_variant,
      rechargeTerms: contract.recharge_terms,
    },
  });
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const pdf = await renderToBuffer(doc as any);
  const filename = `Booking agreement - ${home.name}.pdf`.replace(/[^\w .-]/g, '');
  return new NextResponse(new Uint8Array(pdf), {
    headers: {
      'Content-Type': 'application/pdf',
      'Content-Disposition': `inline; filename="${filename}"`,
      'Cache-Control': 'private, no-store',
    },
  });
}
