import { revalidatePath } from 'next/cache';
import { NextResponse } from 'next/server';
import { friendlyDbError } from '@/lib/actions';
import { supabaseServer, signedInUser } from '@/lib/supabase/server';
import { firstIssue, visitPayloadSchema } from '@/lib/visit-payload';

/**
 * Saves a visit log. A route handler (not a server action) on purpose: the
 * phone's send-later queue may replay a request after a redeploy, and a route
 * URL stays stable where server-action IDs don't.
 *
 * 200 {ok:true,id} · 400/409 {ok:false,error} (don't retry) · 401 signed out · 5xx retry later.
 */
export async function POST(req: Request) {
  const supabase = await supabaseServer();
  const auth = { user: await signedInUser(supabase) };
  if (!auth.user) return NextResponse.json({ ok: false, error: 'You are signed out. Sign in again; nothing has been lost.' }, { status: 401 });

  let body: unknown;
  try { body = await req.json(); } catch { return NextResponse.json({ ok: false, error: 'Bad request' }, { status: 400 }); }
  const parsed = visitPayloadSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ ok: false, error: firstIssue(parsed.error) }, { status: 400 });

  const { films, ...visit } = parsed.data;
  const { data, error } = await supabase.rpc('save_visit', { p_visit: visit, p_films: films });
  if (error) {
    // Rule violations and bad data won't fix themselves on retry; anything else might.
    const permanent = error.code === 'P0001' || error.code?.startsWith('22') || error.code?.startsWith('23');
    return NextResponse.json({ ok: false, error: friendlyDbError(error) }, { status: permanent ? 409 : 503 });
  }
  revalidatePath('/', 'layout');
  return NextResponse.json({ ok: true, id: data });
}
