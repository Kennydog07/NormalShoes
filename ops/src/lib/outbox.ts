'use client';

import type { VisitPayload } from './visit-payload';

/**
 * Send-later queue for visit logs, kept in this device's localStorage.
 * One entry per booking, so queuing twice just replaces the earlier copy and
 * the server upserts on booking: a resend can never create a second visit.
 */
export interface QueuedVisit {
  payload: VisitPayload;
  homeName: string;
  date: string;
  queuedAt: string;
  /** Set when the server refused it (e.g. booking no longer confirmed). Not retried automatically. */
  error?: string;
}

const KEY = 'outbox:visits';
const EVENT = 'outbox-change';

export function readOutbox(): Record<string, QueuedVisit> {
  if (typeof localStorage === 'undefined') return {};
  try { return JSON.parse(localStorage.getItem(KEY) ?? '{}') as Record<string, QueuedVisit>; } catch { return {}; }
}
function write(box: Record<string, QueuedVisit>) {
  localStorage.setItem(KEY, JSON.stringify(box));
  window.dispatchEvent(new Event(EVENT));
}
export function enqueueVisit(item: Omit<QueuedVisit, 'queuedAt'>) {
  write({ ...readOutbox(), [item.payload.booking_id]: { ...item, queuedAt: new Date().toISOString() } });
}
export function removeQueued(bookingId: string) {
  const box = readOutbox();
  delete box[bookingId];
  write(box);
}
export function onOutboxChange(fn: () => void): () => void {
  window.addEventListener(EVENT, fn);
  window.addEventListener('storage', fn);
  return () => { window.removeEventListener(EVENT, fn); window.removeEventListener('storage', fn); };
}

export type SendResult =
  | { kind: 'saved' }
  | { kind: 'refused'; error: string }   // the server said no; needs Callum
  | { kind: 'offline'; error: string };  // no signal / server unreachable; try later

export async function sendVisit(payload: VisitPayload): Promise<SendResult> {
  let res: Response;
  try {
    res = await fetch('/api/visits', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(payload),
      cache: 'no-store',
    });
  } catch {
    return { kind: 'offline', error: 'No signal' };
  }
  let body: { ok?: boolean; error?: string } = {};
  try { body = await res.json(); } catch { /* non-JSON: treat as server trouble */ }
  if (res.ok && body.ok) return { kind: 'saved' };
  if (res.status === 401) return { kind: 'offline', error: body.error ?? 'Signed out' };
  if (res.status >= 400 && res.status < 500) return { kind: 'refused', error: body.error ?? `Refused (${res.status})` };
  return { kind: 'offline', error: body.error ?? `Server busy (${res.status})` };
}

/** Try every queued visit that isn't waiting on Callum. Returns how many were saved. */
export async function flushOutbox(): Promise<number> {
  let saved = 0;
  for (const [id, item] of Object.entries(readOutbox())) {
    if (item.error) continue;
    const r = await sendVisit(item.payload);
    if (r.kind === 'saved') { removeQueued(id); saved++; }
    else if (r.kind === 'refused') write({ ...readOutbox(), [id]: { ...item, error: r.error } });
    else break; // still offline: stop for now
  }
  return saved;
}
