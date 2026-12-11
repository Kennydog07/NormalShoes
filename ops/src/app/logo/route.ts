import { NextResponse } from 'next/server';
import { getSettings } from '@/lib/data';
import { imageFormat } from '@/lib/logo';
import { supabaseServer, signedInUser } from '@/lib/supabase/server';

export const runtime = 'nodejs';

/** The signed-in user's logo, for the app's own pages. Cached privately; the page adds ?v= so a new logo shows at once. */
export async function GET() {
  const supabase = await supabaseServer();
  const user = { user: await signedInUser(supabase) };
  if (!user.user) return new NextResponse('Not found', { status: 404 });
  const { logo_path } = await getSettings(supabase);
  if (!logo_path) return new NextResponse('Not found', { status: 404 });
  const { data } = await supabase.storage.from('documents').download(logo_path);
  if (!data) return new NextResponse('Not found', { status: 404 });
  const bytes = new Uint8Array(await data.arrayBuffer());
  const format = imageFormat(bytes);
  if (!format) return new NextResponse('Not found', { status: 404 });
  return new NextResponse(bytes, {
    headers: { 'Content-Type': format === 'png' ? 'image/png' : 'image/jpeg', 'Cache-Control': 'private, max-age=86400' },
  });
}
