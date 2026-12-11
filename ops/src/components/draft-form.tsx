'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState, useTransition, type ReactNode } from 'react';
import type { ActionResult } from '@/lib/actions';

/**
 * A form that never loses what Callum typed:
 *  - every change is autosaved to this device (localStorage) under `draftKey`;
 *  - the draft is restored if the page is reopened;
 *  - it is only cleared once the server confirms the save;
 *  - if the network drops, the error says so and the entries stay put.
 * File inputs cannot be stored and must be re-chosen after a failure.
 */
export function DraftForm({
  action, draftKey, children, className = '', submitLabel = 'Save', submitClassName = '', resetOnSuccess = false, confirm,
}: {
  action: (fd: FormData) => Promise<ActionResult>;
  draftKey?: string;
  children: ReactNode;
  className?: string;
  submitLabel?: ReactNode;
  submitClassName?: string;
  resetOnSuccess?: boolean;
  confirm?: string;
}) {
  const ref = useRef<HTMLFormElement>(null);
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [restored, setRestored] = useState(false);
  const storageKey = draftKey ? `draft:${draftKey}` : null;

  useEffect(() => {
    if (!storageKey || !ref.current) return;
    const raw = localStorage.getItem(storageKey);
    if (!raw) return;
    try {
      const saved = JSON.parse(raw) as Record<string, string | boolean>;
      for (const [name, value] of Object.entries(saved)) {
        const els = ref.current.querySelectorAll<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>(`[name="${CSS.escape(name)}"]`);
        els.forEach((el) => {
          if (el instanceof HTMLInputElement && (el.type === 'checkbox' || el.type === 'radio')) {
            el.checked = el.type === 'checkbox' ? Boolean(value) : el.value === value;
          } else if (!(el instanceof HTMLInputElement && el.type === 'file')) {
            el.value = String(value);
          }
        });
      }
      setRestored(true);
    } catch { /* ignore corrupt drafts */ }
  }, [storageKey]);

  function snapshot() {
    if (!storageKey || !ref.current) return;
    const data: Record<string, string | boolean> = {};
    ref.current.querySelectorAll<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>('[name]').forEach((el) => {
      if (el instanceof HTMLInputElement) {
        if (el.type === 'file' || el.type === 'hidden') return;
        if (el.type === 'checkbox') { data[el.name] = el.checked; return; }
        if (el.type === 'radio') { if (el.checked) data[el.name] = el.value; return; }
      }
      data[el.name] = el.value;
    });
    localStorage.setItem(storageKey, JSON.stringify(data));
  }

  function discard() {
    if (storageKey) localStorage.removeItem(storageKey);
    setRestored(false);
    ref.current?.reset();
  }

  return (
    <form
      ref={ref}
      className={className}
      onInput={snapshot}
      onChange={snapshot}
      onSubmit={(e) => {
        e.preventDefault();
        if (confirm && !window.confirm(confirm)) return;
        const fd = new FormData(e.currentTarget);
        setError(null);
        setMessage(null);
        start(async () => {
          let res: ActionResult;
          try {
            res = await action(fd);
          } catch {
            setError(navigator.onLine === false
              ? 'You are offline. Nothing was lost: your entries are saved on this phone. Press save again when you have signal.'
              : 'Could not reach the server. Your entries are saved on this device; try again in a moment.');
            return;
          }
          if (!res.ok) { setError(res.error); return; }
          if (storageKey) localStorage.removeItem(storageKey);
          setRestored(false);
          if (resetOnSuccess) ref.current?.reset();
          if (res.message) setMessage(res.message);
          if (res.redirectTo) router.push(res.redirectTo);
          else router.refresh();
        });
      }}
    >
      {restored && (
        <div className="mb-4 flex items-center justify-between gap-3 rounded-lg bg-sky-50 px-3 py-2 text-sm text-sky-900">
          <span>Restored unsaved entries from this device.</span>
          <button type="button" onClick={discard} className="font-semibold underline">Discard</button>
        </div>
      )}
      <fieldset disabled={pending} className="contents">{children}</fieldset>
      {error && <p role="alert" className="mt-4 rounded-lg border border-red-300 bg-red-50 px-3 py-2 text-sm text-red-900">{error}</p>}
      {message && <p role="status" className="mt-4 rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-900">{message}</p>}
      {submitLabel !== null && (
        <div className="mt-5 flex gap-2">
          <button type="submit" disabled={pending}
            className={`inline-flex min-h-12 w-full items-center justify-center rounded-lg bg-brand-600 px-5 text-base font-semibold text-white hover:bg-brand-700 disabled:opacity-60 sm:w-auto md:min-h-10 md:text-sm ${submitClassName}`}>
            {pending ? 'Saving…' : submitLabel}
          </button>
        </div>
      )}
    </form>
  );
}

/** A one-button form for quick actions (status changes etc.). */
export function ActionButton({
  action, children, variant = 'secondary', confirm, className = '',
}: {
  action: () => Promise<ActionResult>;
  children: ReactNode;
  variant?: 'primary' | 'secondary' | 'danger';
  confirm?: string;
  className?: string;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const styles = {
    primary: 'bg-brand-600 text-white hover:bg-brand-700',
    secondary: 'bg-white border border-stone-300 hover:bg-stone-50',
    danger: 'bg-white border border-red-300 text-red-700 hover:bg-red-50',
  }[variant];
  return (
    <span className="inline-flex flex-col">
      <button type="button" disabled={pending}
        className={`inline-flex min-h-11 items-center justify-center rounded-lg px-4 text-sm font-semibold disabled:opacity-60 md:min-h-9 ${styles} ${className}`}
        onClick={() => {
          if (confirm && !window.confirm(confirm)) return;
          setError(null);
          start(async () => {
            try {
              const res = await action();
              if (!res.ok) setError(res.error);
              else if (res.redirectTo) router.push(res.redirectTo);
              else router.refresh();
            } catch {
              setError('Could not reach the server. Check your signal and try again.');
            }
          });
        }}>
        {pending ? 'Working…' : children}
      </button>
      {error && <span role="alert" className="mt-1 max-w-sm text-xs text-red-700">{error}</span>}
    </span>
  );
}
