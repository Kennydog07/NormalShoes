import 'server-only';
import { createServerClient } from '@supabase/ssr';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { cache } from 'react';

/** One client per request (the layout and the page share it, so shared lookups such as settings run once). */
export const supabaseServer = cache(async () => {
  const cookieStore = await cookies();
  return createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    cookies: {
      getAll: () => cookieStore.getAll(),
      setAll: (toSet) => {
        try {
          toSet.forEach(({ name, value, options }) => cookieStore.set(name, value, options));
        } catch {
          // Called from a Server Component: the proxy refreshes the session instead.
        }
      },
    },
  });
});

export interface SignedInUser { id: string; email: string | null; user_metadata: Record<string, unknown> }

/**
 * The signed-in user, from the session's signed token. The signature is checked here, on the server,
 * with the project's public key (fetched once and cached), so it needs no round trip to Supabase:
 * the server is far from the database, and every round trip costs about a quarter of a second.
 * The database still checks the same token on every query (row-level security).
 */
export async function signedInUser(supabase: Awaited<ReturnType<typeof supabaseServer>>): Promise<SignedInUser | null> {
  const { data, error } = await supabase.auth.getClaims();
  const c = data?.claims;
  if (error || !c?.sub) return null;
  return { id: c.sub, email: (c.email as string | undefined) ?? null, user_metadata: (c.user_metadata as Record<string, unknown> | undefined) ?? {} };
}

/** Supabase client plus the signed-in user; redirects to /login otherwise. */
export async function requireUser() {
  const supabase = await supabaseServer();
  const user = await signedInUser(supabase);
  if (!user) redirect('/login');
  return { supabase, user };
}
