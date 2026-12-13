import { NextResponse } from 'next/server';
import { buildBackup } from '@/lib/backup';
import { todayLondon } from '@/lib/domain/dates';
import { supabaseServer, signedInUser } from '@/lib/supabase/server';

export const runtime = 'nodejs';

/** Every table as CSV, zipped. RLS means only the signed-in user's rows are read. */
export async function GET() {
  const supabase = await supabaseServer();
  const user = { user: await signedInUser(supabase) };
  if (!user.user) return new NextResponse('Not found', { status: 404 });
  const { zip } = await buildBackup(supabase);
  return new NextResponse(new Uint8Array(zip), {
    headers: {
      'Content-Type': 'application/zip',
      'Content-Disposition': `attachment; filename="care-home-cinema-club-backup-${todayLondon()}.zip"`,
      'Cache-Control': 'private, no-store',
    },
  });
}
