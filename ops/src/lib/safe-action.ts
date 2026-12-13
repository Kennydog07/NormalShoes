import 'server-only';
import { revalidatePath } from 'next/cache';
import { fail, friendlyDbError, type ActionResult } from './actions';
import { FormError } from './form';
import { requireUser } from './supabase/server';

type Ctx = Awaited<ReturnType<typeof requireUser>>;

/** Wraps a form action: authenticates, converts errors to ActionResult, revalidates. */
export async function run(fn: (ctx: Ctx) => Promise<ActionResult>): Promise<ActionResult> {
  try {
    const ctx = await requireUser();
    const res = await fn(ctx);
    revalidatePath('/', 'layout');
    return res;
  } catch (e) {
    if (e instanceof FormError) return fail(e.message);
    if (e && typeof e === 'object' && 'digest' in e) throw e; // let Next redirects through
    return fail(friendlyDbError(e as { message?: string }));
  }
}

/**
 * Throw a Supabase error so run() reports it; otherwise return the data.
 * (For selects with .single() a missing row is already an error; for plain
 * writes the returned value is not used.)
 */
export function check<T>(res: { data: T; error: { message: string } | null }): NonNullable<T> {
  if (res.error) throw new Error(res.error.message);
  return res.data as NonNullable<T>;
}
