import { NextResponse } from 'next/server';
import { supabaseServer } from '@/lib/supabase/server';

// TEMPORARY: measures the server's distance to the database. Signed-in only (the proxy checks). Returns timings, no data.
export const dynamic = 'force-dynamic';
export async function GET() {
  const t = (s: number) => Date.now() - s;
  const supabase = await supabaseServer();
  let s = Date.now(); await supabase.auth.getUser(); const getUser = t(s);
  s = Date.now(); const c = await supabase.auth.getClaims(); const getClaims = t(s);
  s = Date.now(); const { data: alg } = await supabase.auth.getClaims(); const getClaims2 = t(s);
  const q: number[] = [];
  for (let i = 0; i < 3; i++) { s = Date.now(); await supabase.from('settings').select('owner_id').limit(1); q.push(t(s)); }
  return NextResponse.json({
    region: process.env.AWS_REGION ?? process.env.NETLIFY_REGION ?? null,
    getUser, getClaims, getClaims2, claimsOk: Boolean(c.data?.claims), alg: (alg?.header as { alg?: string } | undefined)?.alg ?? null, query: q,
  });
}
