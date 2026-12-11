import { Document, Image, Page, StyleSheet, Text, View } from '@react-pdf/renderer';
import { contractSections, type ContractInput } from '../domain/contract';
import { fmtDate, todayLondon } from '../domain/dates';

const s = StyleSheet.create({
  page: { paddingTop: 44, paddingHorizontal: 48, paddingBottom: 48, fontSize: 10, fontFamily: 'Helvetica', lineHeight: 1.45, color: '#1c2321' },
  brand: { fontSize: 9, color: '#17655c', textTransform: 'uppercase', letterSpacing: 1 },
  title: { fontSize: 20, fontFamily: 'Helvetica-Bold', marginTop: 4, marginBottom: 16 },
  parties: { flexDirection: 'row', gap: 24, marginBottom: 18 },
  party: { flex: 1, padding: 10, backgroundColor: '#f5f5f4', borderRadius: 4 },
  label: { fontSize: 8, color: '#78716c', textTransform: 'uppercase', marginBottom: 2 },
  bold: { fontFamily: 'Helvetica-Bold' },
  h: { fontFamily: 'Helvetica-Bold', fontSize: 11, marginTop: 10, marginBottom: 3 },
  sigs: { flexDirection: 'row', gap: 24, marginTop: 14 },
  sig: { flex: 1, borderTopWidth: 1, borderTopColor: '#a8a29e', paddingTop: 4, marginTop: 26 },
  footer: { position: 'absolute', bottom: 28, left: 48, right: 48, fontSize: 8, color: '#a8a29e', flexDirection: 'row', justifyContent: 'space-between' },
});

export function ContractPdf({ c, reference }: { c: ContractInput; reference: string }) {
  return (
    <Document title={`Booking agreement – ${c.homeName}`} author={c.businessName}>
      <Page size="A4" style={s.page}>
        {c.logo ? <Image src={c.logo} style={{ height: 40, maxWidth: 170, objectFit: 'contain', objectPosition: 'left', marginBottom: 8 }} /> : null}
        <Text style={s.brand}>{c.businessName}</Text>
        <Text style={s.title}>Film Afternoon Booking Agreement</Text>
        <View style={s.parties}>
          <View style={s.party}>
            <Text style={s.label}>Provider</Text>
            <Text style={s.bold}>{c.businessName}</Text>
            {c.businessAddress ? <Text>{c.businessAddress}</Text> : null}
          </View>
          <View style={s.party}>
            <Text style={s.label}>Client</Text>
            <Text style={s.bold}>{c.homeName}</Text>
            <Text>{c.homeAddress}</Text>
          </View>
        </View>
        {contractSections(c).map((sec) => (
          <View key={sec.heading} wrap={false}>
            <Text style={s.h}>{sec.heading}</Text>
            <Text>{sec.body}</Text>
          </View>
        ))}
        <View style={s.sigs} wrap={false}>
          {[`For ${c.businessName}`, `For ${c.homeName}`].map((who) => (
            <View key={who} style={{ flex: 1 }}>
              <View style={s.sig}><Text>{who}</Text></View>
              <Text style={{ marginTop: 8 }}>Name: ______________________</Text>
              <Text style={{ marginTop: 6 }}>Date: ______________________</Text>
            </View>
          ))}
        </View>
        <View style={s.footer} fixed>
          <Text>Ref {reference} · generated {fmtDate(todayLondon())}</Text>
          <Text render={({ pageNumber, totalPages }) => `Page ${pageNumber} of ${totalPages}`} />
        </View>
      </Page>
    </Document>
  );
}
