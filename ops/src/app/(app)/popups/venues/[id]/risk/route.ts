import { renderToBuffer } from '@react-pdf/renderer';
import { createElement } from 'react';
import { NextResponse } from 'next/server';
import { getSettings } from '@/lib/data';
import { loadLogo } from '@/lib/logo';
import { RiskAssessmentPdf } from '@/lib/pdf/risk-assessment-pdf';
import { supabaseServer, signedInUser } from '@/lib/supabase/server';
import type { Venue } from '@/lib/types';

export const runtime = 'nodejs';

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await supabaseServer();
  const user = { user: await signedInUser(supabase) };
  if (!user.user) return new NextResponse('Not found', { status: 404 });
  const { data: venue } = await supabase.from('venues').select('*').eq('id', id).maybeSingle<Venue>();
  if (!venue?.risk_assessed_on) return new NextResponse('Not found', { status: 404 });
  const settings = await getSettings(supabase);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const pdf = await renderToBuffer(createElement(RiskAssessmentPdf, { businessName: settings.business_name, venue, logo: await loadLogo(supabase, settings.logo_path) }) as any);
  const name = `Risk assessment ${venue.name.replace(/[^A-Za-z0-9 -]+/g, '')} ${venue.risk_assessed_on}.pdf`;
  return new NextResponse(new Uint8Array(pdf), { headers: { 'Content-Type': 'application/pdf', 'Cache-Control': 'private, no-store', 'Content-Disposition': `attachment; filename="${name}"` } });
}
