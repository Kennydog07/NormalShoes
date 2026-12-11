import { NextResponse } from 'next/server';
import { getSettings } from '@/lib/data';
import { fmtDate, fmtMonth, isoDate, todayLondon, ukTaxYear } from '@/lib/domain/dates';
import { categoryLabel, PAYMENT_METHODS } from '@/lib/domain/invoicing';
import { licenceStatus, rechargeAmount } from '@/lib/domain/licence';
import { forVenture, incomeDate, plCsv, pounds, profitAndLoss, SA103_HEADINGS, toCsv, type Basis, type Cell, type Venture } from '@/lib/domain/reports';
import { sourceLabel } from '@/lib/domain/ticket-import';
import { licenceRows, plData, transactions } from '@/lib/report-data';
import { supabaseServer, signedInUser } from '@/lib/supabase/server';

export const runtime = 'nodejs';

const methodLabel = (m: string | null) => PAYMENT_METHODS.find((p) => p.value === m)?.label ?? m ?? '';

/** /reports/pl.csv?ty=2026&basis=cash, /reports/transactions.csv?ty=2026, /reports/licences.csv */
export async function GET(req: Request, { params }: { params: Promise<{ file: string }> }) {
  const { file } = await params;
  const supabase = await supabaseServer();
  const user = { user: await signedInUser(supabase) };
  if (!user.user) return new NextResponse('Not found', { status: 404 });

  const sp = new URL(req.url).searchParams;
  const today = todayLondon();
  const current = Number(ukTaxYear(today).label.slice(0, 4));
  const startYear = /^\d{4}$/.test(sp.get('ty') ?? '') ? Number(sp.get('ty')) : current;
  const ty = ukTaxYear(isoDate(startYear, 4, 6));
  const basis: Basis = sp.get('basis') === 'invoiced' ? 'invoiced' : 'cash';

  let body: string;
  let name: string;
  if (file === 'pl.csv') {
    const v = sp.get('v');
    const venture: Venture = v === 'care' || v === 'popup' ? v : 'all';
    const d = forVenture(await plData(supabase, ty.start, ty.end), venture);
    const label = venture === 'care' ? 'Care homes' : venture === 'popup' ? 'Pop-up cinema' : undefined;
    body = plCsv(profitAndLoss(startYear, basis, d.invoices, d.lines, d.expenses, d.sales), fmtMonth, label);
    name = `profit-and-loss-${ty.label}-${basis}${venture === 'all' ? '' : `-${venture}`}.csv`;
  } else if (file === 'transactions.csv') {
    const t = await transactions(supabase, ty.start, ty.end);
    const rows: (Cell[] & { 0: string })[] = [];
    for (const inv of t.invoices) {
      // Issued in the year or paid in it: list it once, with both dates, and say which basis counts it here.
      const cash = incomeDate(inv, 'cash'); const invoiced = incomeDate(inv, 'invoiced');
      const inYear = (d: string | null) => Boolean(d && d >= ty.start && d <= ty.end);
      rows.push([invoiced ?? cash ?? '', 'Income', inv.number ?? '', inv.venues?.name ?? inv.homes?.name ?? '', 'Turnover', inv.venues ? 'Invoice (pop-up hire)' : 'Invoice',
        fmtDate(inv.issue_date), fmtDate(inv.paid_on), methodLabel(inv.paid_method), pounds(inv.total_pence),
        inYear(cash) ? 'yes' : 'no', inYear(invoiced) ? 'yes' : 'no', inv.is_demo ? 'demo' : '']);
    }
    for (const e of t.expenses) {
      rows.push([e.spent_on, 'Expense', e.description + (e.miles ? ` (${e.miles} miles)` : ''), e.supplier ?? '', SA103_HEADINGS[e.category], categoryLabel(e.category),
        fmtDate(e.spent_on), '', methodLabel(e.method), pounds(-e.amount_pence), 'yes', 'yes', e.is_demo ? 'demo' : '']);
    }
    for (const s of t.sales) {
      const ev = s.events;
      const what = `${s.quantity} ticket${s.quantity === 1 ? '' : 's'}${ev ? `: ${ev.title ?? ev.films?.title ?? 'Screening'} ${fmtDate(ev.event_date)}` : ''}${s.reference ? ` (${s.reference})` : ''}`;
      rows.push([s.sold_on, 'Income', s.refunded ? `${what}, refunded (not counted)` : what, sourceLabel(s.source), 'Turnover', `Pop-up tickets, ${ev?.venues?.name ?? ''}`.replace(/, $/, ''),
        fmtDate(s.sold_on), fmtDate(s.sold_on), sourceLabel(s.source), pounds(s.refunded ? 0 : s.gross_pence), 'yes', 'yes', s.is_demo ? 'demo' : '']);
      if (s.fees_pence && !s.refunded) {
        rows.push([s.sold_on, 'Expense', `Ticketing fees: ${what}`, sourceLabel(s.source), SA103_HEADINGS.ticketing_fees, 'Ticketing fees',
          fmtDate(s.sold_on), '', sourceLabel(s.source), pounds(-s.fees_pence), 'yes', 'yes', s.is_demo ? 'demo' : '']);
      }
    }
    rows.sort((a, b) => a[0].localeCompare(b[0]));
    body = toCsv([
      [`Every transaction, tax year ${ty.label}. Income positive, expenses negative.`],
      ['Sort date', 'Type', 'Reference / description', 'Customer / supplier', 'SA103 heading', 'Category', 'Date (issued or spent)', 'Date paid', 'Method', 'Amount (£)', 'Counts on cash basis', 'Counts on invoiced basis', 'Demo'],
      ...rows,
    ]);
    name = `transactions-${ty.label}.csv`;
  } else if (file === 'licences.csv') {
    const settings = await getSettings(supabase);
    const warn = Math.max(...settings.alert_days);
    const rows = await licenceRows(supabase);
    body = toCsv([
      ['Home', 'Type', 'Licence number', 'Start', 'Expiry', 'Status', 'Managed by', 'Band', 'Cost (£)', 'Applied', 'Paid by Normal Shoes (£)', 'Payment ref', 'Recharge', 'Recharge amount (£)', 'Recharged', 'Demo'],
      ...rows.map((l) => [l.homes?.name ?? '', l.type, l.licence_number, fmtDate(l.start_date), fmtDate(l.expiry_date), licenceStatus(l, today, warn).replace('_', ' '),
        l.managed_by === 'normal_shoes' ? 'Normal Shoes' : 'Home', l.band_label, pounds(l.cost_pence), fmtDate(l.application_date), pounds(l.amount_paid_pence),
        l.payment_reference, l.recharge.replace('_', ' '), l.recharge === 'none' ? null : pounds(rechargeAmount(l)), l.recharged_at ? 'yes' : 'no', l.is_demo ? 'demo' : '']),
    ]);
    name = `licences-${today}.csv`;
  } else {
    return new NextResponse('Not found', { status: 404 });
  }
  return new NextResponse(body, {
    headers: { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `attachment; filename="${name}"`, 'Cache-Control': 'private, no-store' },
  });
}
