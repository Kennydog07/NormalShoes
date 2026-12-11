import { NextResponse } from 'next/server';
import { renderInvoicePdf } from '@/lib/invoice-pdf-data';
import { supabaseServer, signedInUser } from '@/lib/supabase/server';

export const runtime = 'nodejs';

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await supabaseServer();
  const user = { user: await signedInUser(supabase) };
  if (!user.user) return new NextResponse('Not found', { status: 404 });
  const r = await renderInvoicePdf(supabase, id);
  if (!r) return new NextResponse('Not found', { status: 404 });
  return new NextResponse(new Uint8Array(r.pdf), {
    headers: { 'Content-Type': 'application/pdf', 'Content-Disposition': `inline; filename="${r.filename}"`, 'Cache-Control': 'private, no-store' },
  });
}
