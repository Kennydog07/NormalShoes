import { Document, Image, Page, StyleSheet, Text, View } from '@react-pdf/renderer';
import { addDays, fmtDate } from '../domain/dates';
import { RISK_CHECKS } from '../domain/popups';
import { venueAddress, type Venue } from '../types';

const s = StyleSheet.create({
  page: { padding: 40, fontSize: 10, fontFamily: 'Helvetica', color: '#1c2321', lineHeight: 1.4 },
  brand: { fontSize: 8, color: '#17655c', textTransform: 'uppercase', letterSpacing: 1 },
  title: { fontSize: 18, fontFamily: 'Helvetica-Bold', marginTop: 2 },
  sub: { color: '#57534e', marginTop: 2, marginBottom: 14 },
  h: { fontFamily: 'Helvetica-Bold', fontSize: 11, marginTop: 14, marginBottom: 6 },
  row: { flexDirection: 'row', borderBottomWidth: 0.5, borderBottomColor: '#e7e5e4', paddingVertical: 4 },
  mark: { width: 70, fontFamily: 'Helvetica-Bold' },
  yes: { color: '#047857' },
  no: { color: '#b91c1c' },
  meta: { flexDirection: 'row', gap: 24 },
  label: { fontSize: 7, color: '#78716c', textTransform: 'uppercase' },
  footer: { position: 'absolute', bottom: 22, left: 40, right: 40, fontSize: 7, color: '#a8a29e', flexDirection: 'row', justifyContent: 'space-between' },
});

export function RiskAssessmentPdf({ businessName, venue, logo }: { businessName: string; venue: Venue; logo?: { data: Buffer; format: 'png' | 'jpg' } | null }) {
  const on = venue.risk_assessed_on!;
  const meta: [string, string][] = [
    ['Venue', venue.name],
    ['Date assessed', fmtDate(on)],
    ['Assessed by', venue.risk_assessed_by ?? ''],
    ['Review by', fmtDate(addDays(on, 365))],
  ];
  return (
    <Document title={`Risk assessment: ${venue.name}`} author={businessName}>
      <Page size="A4" style={s.page}>
        {logo ? <Image src={logo} style={{ height: 36, maxWidth: 150, objectFit: 'contain', objectPosition: 'left', marginBottom: 6 }} /> : null}
        <Text style={s.brand}>{businessName}</Text>
        <Text style={s.title}>Pop-up screening risk assessment</Text>
        <Text style={s.sub}>{[venue.name, venueAddress(venue)].filter(Boolean).join(', ')}{venue.capacity ? ` · capacity ${venue.capacity}` : ''}</Text>
        <View style={s.meta}>
          {meta.map(([l, v]) => <View key={l}><Text style={s.label}>{l}</Text><Text>{v}</Text></View>)}
        </View>
        <Text style={s.h}>Checks</Text>
        {RISK_CHECKS.map((c) => {
          const done = venue.risk_checks.includes(c.value);
          return (
            <View key={c.value} style={s.row} wrap={false}>
              <Text style={[s.mark, done ? s.yes : s.no]}>{done ? 'In place' : 'Not ticked'}</Text>
              <Text style={{ flex: 1 }}>{c.label}</Text>
            </View>
          );
        })}
        <Text style={s.h}>Hazards and actions</Text>
        <Text>{venue.risk_notes?.trim() || 'None recorded.'}</Text>
        <Text style={s.h}>Venue facilities</Text>
        <Text>Licensed for films: {venue.premises_licence_films ? `yes${venue.premises_licence_number ? ` (licence ${venue.premises_licence_number})` : ''}` : 'no (Temporary Event Notice needed)'}. Step-free: {fmtYn(venue.step_free)}. Power near screen: {fmtYn(venue.has_power)}. Blackout: {fmtYn(venue.blackout)}.</Text>
        <View style={s.footer} fixed>
          <Text>{businessName}: risk assessment for {venue.name}</Text>
          <Text render={({ pageNumber, totalPages }) => `Page ${pageNumber} of ${totalPages}`} />
        </View>
      </Page>
    </Document>
  );
}

const fmtYn = (b: boolean | null) => (b === true ? 'yes' : b === false ? 'no' : 'not known');
