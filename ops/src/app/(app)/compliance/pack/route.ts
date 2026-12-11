import { NextResponse, type NextRequest } from 'next/server';
import { buildCompliancePack } from '@/lib/compliance-pack';
import { supabaseServer, signedInUser } from '@/lib/supabase/server';

export const runtime = 'nodejs';

export async function GET(req: NextRequest) {
  const supabase = await supabaseServer();
  const user = { user: await signedInUser(supabase) };
  if (!user.user) return new NextResponse('Not found', { status: 404 });
  const q = req.nextUrl.searchParams;
  const on = (k: string) => q.get(k) === 'on' || q.get(k) === '1';
  try {
    const { pdf, filename } = await buildCompliancePack(supabase, {
      homeId: q.get('home') || null, insurance: on('ins'), pat: on('pat'), licence: on('lic'), dbs: on('dbs'), contract: on('con'),
    });
    return new NextResponse(pdf as unknown as BodyInit, {
      headers: { 'Content-Type': 'application/pdf', 'Content-Disposition': `attachment; filename="${filename}"`, 'Cache-Control': 'private, no-store' },
    });
  } catch (e) {
    return new NextResponse(`Couldn’t make the pack: ${e instanceof Error ? e.message : String(e)}`, { status: 500, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
  }
}
