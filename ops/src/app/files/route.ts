import { NextResponse, type NextRequest } from 'next/server';
import { supabaseServer } from '@/lib/supabase/server';

// Opens a private document via a short-lived signed URL (60 seconds).
export async function GET(request: NextRequest) {
  const path = request.nextUrl.searchParams.get('path');
  const supabase = await supabaseServer();
  const { data: user } = await supabase.auth.getUser();
  if (!user.user || !path || !path.startsWith(`${user.user.id}/`)) {
    return new NextResponse('Not found', { status: 404 });
  }
  const { data, error } = await supabase.storage.from('documents').createSignedUrl(path, 60);
  if (error || !data) return new NextResponse('Not found', { status: 404 });
  return NextResponse.redirect(data.signedUrl);
}
