// Money is held as integer pence everywhere and only formatted for display.
const GBP = new Intl.NumberFormat('en-GB', { style: 'currency', currency: 'GBP' });

export function fmtMoney(pence: number | null | undefined): string {
  if (pence == null) return '';
  return GBP.format(pence / 100);
}

/** "£149", "149.00", "1,250.5" -> pence. Returns null when not a valid amount. */
export function parsePounds(input: string | null | undefined): number | null {
  if (input == null) return null;
  const s = String(input).replace(/[£,\s]/g, '');
  if (s === '') return null;
  if (!/^\d+(\.\d{1,2})?$/.test(s)) return null;
  const [whole, frac = ''] = s.split('.');
  return Number(whole) * 100 + Number(frac.padEnd(2, '0'));
}

export function penceToInput(pence: number | null | undefined): string {
  return pence == null ? '' : (pence / 100).toFixed(2);
}
