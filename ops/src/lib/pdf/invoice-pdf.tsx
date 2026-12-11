import { Document, Image, Page, StyleSheet, Text, View } from '@react-pdf/renderer';
import { fmtDate } from '../domain/dates';
import { fmtMoney } from '../domain/money';

const s = StyleSheet.create({
  page: { paddingTop: 44, paddingHorizontal: 48, paddingBottom: 56, fontSize: 10, fontFamily: 'Helvetica', lineHeight: 1.4, color: '#1c2321' },
  top: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 26 },
  brand: { fontSize: 18, lineHeight: 1.2, marginBottom: 4, fontFamily: 'Helvetica-Bold', color: '#17655c' },
  muted: { color: '#57534e' },
  title: { fontSize: 22, lineHeight: 1.2, marginBottom: 2, fontFamily: 'Helvetica-Bold', textAlign: 'right' },
  draft: { fontSize: 11, color: '#b45309', textAlign: 'right', fontFamily: 'Helvetica-Bold' },
  meta: { flexDirection: 'row', gap: 24, marginBottom: 22 },
  box: { flex: 1 },
  label: { fontSize: 8, color: '#78716c', textTransform: 'uppercase', marginBottom: 2 },
  bold: { fontFamily: 'Helvetica-Bold' },
  th: { flexDirection: 'row', borderBottomWidth: 1, borderBottomColor: '#a8a29e', paddingBottom: 4, fontFamily: 'Helvetica-Bold', fontSize: 9 },
  tr: { flexDirection: 'row', borderBottomWidth: 0.5, borderBottomColor: '#e7e5e4', paddingVertical: 5 },
  desc: { flex: 1, paddingRight: 8 },
  qty: { width: 40, textAlign: 'right' },
  money: { width: 70, textAlign: 'right' },
  totalRow: { flexDirection: 'row', justifyContent: 'flex-end', marginTop: 8 },
  total: { width: 180, flexDirection: 'row', justifyContent: 'space-between', borderTopWidth: 1, borderTopColor: '#1c2321', paddingTop: 6, fontFamily: 'Helvetica-Bold', fontSize: 12 },
  pay: { marginTop: 28, padding: 12, backgroundColor: '#f5f5f4', borderRadius: 4 },
  footer: { position: 'absolute', bottom: 28, left: 48, right: 48, fontSize: 8, color: '#a8a29e', textAlign: 'center' },
});

export interface InvoicePdfInput {
  business: { name: string; address: string | null; email: string | null; phone: string | null; logo?: { data: Buffer; format: 'png' | 'jpg' } | null };
  bank: { name: string | null; accountName: string | null; sortCode: string | null; accountNumber: string | null };
  number: string | null;          // null while a draft
  issueDate: string | null;
  dueDate: string | null;
  termsDays: number;
  periodLabel: string | null;
  billTo: { name: string; address: string | null; email: string | null };
  lines: { description: string; quantity: number; unit_pence: number; amount_pence: number }[];
  totalPence: number;
  notes: string | null;
  status: 'draft' | 'issued' | 'paid' | 'void';
}

export function InvoicePdf({ i }: { i: InvoicePdfInput }) {
  const qty = (q: number) => (Number.isInteger(q) ? String(q) : q.toFixed(2));
  return (
    <Document title={i.number ? `Invoice ${i.number}` : 'Draft invoice'} author={i.business.name}>
      <Page size="A4" style={s.page}>
        <View style={s.top}>
          <View>
            {i.business.logo ? <Image src={i.business.logo} style={{ height: 44, maxWidth: 180, objectFit: 'contain', objectPosition: 'left', marginBottom: 6 }} /> : null}
            <Text style={s.brand}>{i.business.name}</Text>
            {i.business.address ? <Text style={s.muted}>{i.business.address}</Text> : null}
            {i.business.email ? <Text style={s.muted}>{i.business.email}</Text> : null}
            {i.business.phone ? <Text style={s.muted}>{i.business.phone}</Text> : null}
          </View>
          <View>
            <Text style={s.title}>Invoice</Text>
            {i.number ? <Text style={{ textAlign: 'right', fontSize: 12 }}>{i.number}</Text> : <Text style={s.draft}>DRAFT – not yet issued</Text>}
            {i.status === 'void' ? <Text style={s.draft}>VOID</Text> : null}
            {i.status === 'paid' ? <Text style={[s.draft, { color: '#047857' }]}>PAID</Text> : null}
          </View>
        </View>

        <View style={s.meta}>
          <View style={s.box}>
            <Text style={s.label}>Bill to</Text>
            <Text style={s.bold}>{i.billTo.name}</Text>
            {i.billTo.address ? <Text>{i.billTo.address}</Text> : null}
            {i.billTo.email ? <Text style={s.muted}>{i.billTo.email}</Text> : null}
          </View>
          <View style={s.box}>
            <Text style={s.label}>Invoice date</Text><Text>{i.issueDate ? fmtDate(i.issueDate) : '—'}</Text>
            <Text style={[s.label, { marginTop: 6 }]}>Due date</Text><Text>{i.dueDate ? fmtDate(i.dueDate) : `${i.termsDays} days from issue`}</Text>
            {i.periodLabel ? <><Text style={[s.label, { marginTop: 6 }]}>Period</Text><Text>{i.periodLabel}</Text></> : null}
          </View>
        </View>

        <View style={s.th}><Text style={s.desc}>Description</Text><Text style={s.qty}>Qty</Text><Text style={s.money}>Unit</Text><Text style={s.money}>Amount</Text></View>
        {i.lines.map((l, n) => (
          <View key={n} style={s.tr} wrap={false}>
            <Text style={s.desc}>{l.description}</Text>
            <Text style={s.qty}>{qty(l.quantity)}</Text>
            <Text style={s.money}>{fmtMoney(l.unit_pence)}</Text>
            <Text style={s.money}>{fmtMoney(l.amount_pence)}</Text>
          </View>
        ))}
        <View style={s.totalRow}><View style={s.total}><Text>Total due</Text><Text>{fmtMoney(i.totalPence)}</Text></View></View>
        <Text style={[s.muted, { textAlign: 'right', marginTop: 4, fontSize: 8 }]}>No VAT is charged: {i.business.name} is not VAT registered.</Text>

        <View style={s.pay} wrap={false}>
          <Text style={s.bold}>How to pay</Text>
          <Text>Please pay within {i.termsDays} days{i.dueDate ? `, by ${fmtDate(i.dueDate)}` : ''}, by bank transfer{i.number ? `, quoting ${i.number}` : ''}.</Text>
          {i.bank.accountName ? <Text>Account name: {i.bank.accountName}</Text> : null}
          {i.bank.sortCode ? <Text>Sort code: {i.bank.sortCode}</Text> : null}
          {i.bank.accountNumber ? <Text>Account number: {i.bank.accountNumber}</Text> : null}
          {i.bank.name ? <Text>Bank: {i.bank.name}</Text> : null}
        </View>
        {i.notes ? <Text style={{ marginTop: 14 }}>{i.notes}</Text> : null}
        <Text style={s.footer} fixed>{i.business.name}{i.number ? ` · ${i.number}` : ''} · Thank you</Text>
      </Page>
    </Document>
  );
}
