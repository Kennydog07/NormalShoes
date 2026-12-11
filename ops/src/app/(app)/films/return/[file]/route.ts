import { renderToBuffer } from '@react-pdf/renderer';
import { createElement } from 'react';
import { NextResponse } from 'next/server';
import { getSettings } from '@/lib/data';
import { todayLondon } from '@/lib/domain/dates';
import { quarterFileName, quarterFor, quarterStartingOn, RETURN_COLUMNS, returnRowCells, toCsv } from '@/lib/domain/filmbank';
import { filmbankReturn } from '@/lib/filmbank-return';
import { FilmbankPdf } from '@/lib/pdf/filmbank-pdf';
import { loadLogo } from '@/lib/logo';
import { supabaseServer, signedInUser } from '@/lib/supabase/server';

export const runtime = 'nodejs';

/** /films/return/csv?q=2026-10-01 or /films/return/pdf?q=… */
export async function GET(req: Request, { params }: { params: Promise<{ file: string }> }) {
  const { file } = await params;
  if (file !== 'csv' && file !== 'pdf') return new NextResponse('Not found', { status: 404 });
  const supabase = await supabaseServer();
  const user = { user: await signedInUser(supabase) };
  if (!user.user) return new NextResponse('Not found', { status: 404 });
  const settings = await getSettings(supabase);
  const scheme = settings.filmbank_quarters;
  const q = quarterStartingOn(new URL(req.url).searchParams.get('q') ?? undefined, scheme) ?? quarterFor(todayLondon(), scheme);
  const rows = await filmbankReturn(supabase, q);
  const headers = { 'Cache-Control': 'private, no-store', 'Content-Disposition': `attachment; filename="${quarterFileName(q, file)}"` };
  if (file === 'csv') {
    return new NextResponse(toCsv(RETURN_COLUMNS, rows.map(returnRowCells)), { headers: { ...headers, 'Content-Type': 'text/csv; charset=utf-8' } });
  }
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const pdf = await renderToBuffer(createElement(FilmbankPdf, { businessName: settings.business_name, quarter: q, rows, logo: await loadLogo(supabase, settings.logo_path) }) as any);
  return new NextResponse(new Uint8Array(pdf), { headers: { ...headers, 'Content-Type': 'application/pdf' } });
}
