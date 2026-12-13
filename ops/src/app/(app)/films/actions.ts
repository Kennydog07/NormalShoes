'use server';

import { ok, type ActionResult } from '@/lib/actions';
import { FormError, int, reqStr, str } from '@/lib/form';
import { check, run } from '@/lib/safe-action';
import { CERTIFICATES } from '@/lib/types';

function filmRow(fd: FormData) {
  const year = int(fd, 'year');
  if (year != null && (year < 1888 || year > 2100)) throw new FormError('Enter a four-digit year.');
  const cert = str(fd, 'certificate');
  if (cert && !(CERTIFICATES as readonly string[]).includes(cert)) throw new FormError('Pick a BBFC certificate.');
  const runtime = int(fd, 'runtime_minutes');
  if (runtime != null && (runtime < 1 || runtime > 600)) throw new FormError('Running time is in minutes.');
  return { title: reqStr(fd, 'title', 'Title'), year, studio_id: str(fd, 'studio_id'), certificate: cert, runtime_minutes: runtime, notes: str(fd, 'notes') };
}

export async function createFilm(fd: FormData): Promise<ActionResult> {
  return run(async ({ supabase }) => {
    check(await supabase.from('films').insert(filmRow(fd)));
    return ok(undefined, 'Film added.');
  });
}

export async function updateFilm(id: string, fd: FormData): Promise<ActionResult> {
  return run(async ({ supabase }) => {
    check(await supabase.from('films').update(filmRow(fd)).eq('id', id));
    return ok(`/films/${id}`);
  });
}

export async function deleteFilm(id: string): Promise<ActionResult> {
  return run(async ({ supabase }) => {
    check(await supabase.from('films').delete().eq('id', id));
    return ok('/films');
  });
}

export async function createStudio(fd: FormData): Promise<ActionResult> {
  return run(async ({ supabase }) => {
    check(await supabase.from('studios').insert({
      name: reqStr(fd, 'name', 'Studio name'),
      pvsl_participating: str(fd, 'pvsl_participating') === 'yes',
      notes: str(fd, 'notes'),
    }));
    return ok(undefined, 'Studio added.');
  });
}

export async function setStudioCovered(id: string, covered: boolean): Promise<ActionResult> {
  return run(async ({ supabase }) => {
    check(await supabase.from('studios').update({ pvsl_participating: covered }).eq('id', id));
    return ok();
  });
}

export async function deleteStudio(id: string): Promise<ActionResult> {
  return run(async ({ supabase }) => {
    check(await supabase.from('studios').delete().eq('id', id));
    return ok();
  });
}
