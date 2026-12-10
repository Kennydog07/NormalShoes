import { isISODate, parseUKDate, type ISODate } from './domain/dates';
import { parsePounds } from './domain/money';

// Small helpers for reading FormData in server actions.
export function str(fd: FormData, k: string): string | null {
  const v = fd.get(k);
  if (v == null) return null;
  const s = String(v).trim();
  return s === '' ? null : s;
}
export function reqStr(fd: FormData, k: string, label: string): string {
  const s = str(fd, k);
  if (!s) throw new FormError(`${label} is required.`);
  return s;
}
export function int(fd: FormData, k: string): number | null {
  const s = str(fd, k);
  if (s == null) return null;
  const n = Number(s.replace(/,/g, ''));
  if (!Number.isFinite(n)) throw new FormError(`“${s}” is not a number.`);
  return Math.round(n);
}
export function date(fd: FormData, k: string): ISODate | null {
  const s = str(fd, k);
  if (s == null) return null;
  const d = isISODate(s) ? s : parseUKDate(s);
  if (!d) throw new FormError(`“${s}” is not a valid date (use DD/MM/YYYY).`);
  return d;
}
export function reqDate(fd: FormData, k: string, label: string): ISODate {
  const d = date(fd, k);
  if (!d) throw new FormError(`${label} is required.`);
  return d;
}
export function pence(fd: FormData, k: string): number | null {
  const s = str(fd, k);
  if (s == null) return null;
  const p = parsePounds(s);
  if (p == null) throw new FormError(`“${s}” is not a valid amount.`);
  return p;
}
export function bool(fd: FormData, k: string): boolean {
  const v = fd.get(k);
  return v === 'on' || v === 'true' || v === '1';
}
export function time(fd: FormData, k: string, label: string): string {
  const s = reqStr(fd, k, label);
  if (!/^\d{1,2}:\d{2}$/.test(s)) throw new FormError(`${label} must be a time like 14:00.`);
  return s.padStart(5, '0');
}

export class FormError extends Error {}
