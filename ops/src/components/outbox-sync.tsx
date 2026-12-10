'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { fmtDate } from '@/lib/domain/dates';
import { flushOutbox, onOutboxChange, readOutbox, removeQueued, type QueuedVisit } from '@/lib/outbox';

/**
 * Sends queued visit logs as soon as there's signal (on load, when the phone
 * comes back online or the app is reopened, and every 30 seconds), and shows
 * what's still waiting.
 */
export function OutboxSync() {
  const router = useRouter();
  const [items, setItems] = useState<[string, QueuedVisit][]>([]);
  const [sending, setSending] = useState(false);

  const refresh = useCallback(() => setItems(Object.entries(readOutbox())), []);
  const flush = useCallback(async () => {
    if (!Object.values(readOutbox()).some((i) => !i.error)) return;
    setSending(true);
    try {
      const n = await flushOutbox();
      if (n > 0) router.refresh();
    } finally {
      setSending(false);
      refresh();
    }
  }, [refresh, router]);

  useEffect(() => {
    refresh();
    void flush();
    const off = onOutboxChange(refresh);
    const onVisible = () => { if (document.visibilityState === 'visible') void flush(); };
    window.addEventListener('online', flush);
    document.addEventListener('visibilitychange', onVisible);
    const t = window.setInterval(flush, 30_000);
    return () => { off(); window.removeEventListener('online', flush); document.removeEventListener('visibilitychange', onVisible); window.clearInterval(t); };
  }, [flush, refresh]);

  if (items.length === 0) return null;
  const waiting = items.filter(([, i]) => !i.error);
  const refused = items.filter(([, i]) => i.error);
  return (
    <div role="status" className="mb-4 space-y-2">
      {waiting.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-sky-300 bg-sky-50 px-3 py-2 text-sm text-sky-950">
          <span>
            <strong>{waiting.length} visit log{waiting.length === 1 ? '' : 's'} waiting to send</strong>{' '}
            ({waiting.map(([, i]) => `${i.homeName} ${fmtDate(i.date)}`).join(', ')}). Saved on this phone; it sends by itself when there’s signal.
          </span>
          <button type="button" onClick={() => void flush()} disabled={sending} className="font-semibold underline disabled:opacity-60">
            {sending ? 'Sending…' : 'Send now'}
          </button>
        </div>
      )}
      {refused.map(([id, i]) => (
        <div key={id} className="rounded-lg border border-red-300 bg-red-50 px-3 py-2 text-sm text-red-950">
          <strong>Visit log for {i.homeName} {fmtDate(i.date)} wasn’t saved:</strong> {i.error}{' '}
          <Link href={`/bookings/${id}/visit`} className="font-semibold underline">Open it</Link>{' · '}
          <button type="button" className="underline" onClick={() => { if (window.confirm('Throw away this unsent visit log?')) removeQueued(id); }}>Discard</button>
        </div>
      ))}
    </div>
  );
}
