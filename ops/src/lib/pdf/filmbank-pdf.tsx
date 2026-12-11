import { Document, Image, Page, StyleSheet, Text, View } from '@react-pdf/renderer';
import { fmtDate, todayLondon } from '../domain/dates';
import { returnSummary, type Quarter, type ReturnRow, FORMAT_LABEL } from '../domain/filmbank';

const s = StyleSheet.create({
  page: { padding: 32, fontSize: 8.5, fontFamily: 'Helvetica', color: '#1c2321' },
  brand: { fontSize: 8, color: '#17655c', textTransform: 'uppercase', letterSpacing: 1 },
  title: { fontSize: 16, fontFamily: 'Helvetica-Bold', marginTop: 2 },
  sub: { color: '#57534e', marginTop: 2, marginBottom: 10 },
  summary: { flexDirection: 'row', gap: 18, marginBottom: 10 },
  stat: { fontFamily: 'Helvetica-Bold', fontSize: 11 },
  label: { fontSize: 7, color: '#78716c', textTransform: 'uppercase' },
  th: { flexDirection: 'row', borderBottomWidth: 1, borderBottomColor: '#a8a29e', paddingBottom: 3, fontFamily: 'Helvetica-Bold' },
  tr: { flexDirection: 'row', borderBottomWidth: 0.5, borderBottomColor: '#e7e5e4', paddingVertical: 3 },
  issue: { color: '#b91c1c' },
  footer: { position: 'absolute', bottom: 18, left: 32, right: 32, fontSize: 7, color: '#a8a29e', flexDirection: 'row', justifyContent: 'space-between' },
});

const cols: [string, number][] = [['Date', 52], ['Licence holder', 100], ['Licence no.', 62], ['Film', 140], ['Year', 28], ['Cert', 24], ['Studio', 86], ['PVSL', 26], ['Format', 38], ['Aud.', 26], ['Type', 44], ['Notes', 150]];

export function FilmbankPdf({ businessName, quarter, rows, logo }: { businessName: string; quarter: Quarter; rows: ReturnRow[]; logo?: { data: Buffer; format: 'png' | 'jpg' } | null }) {
  const sum = returnSummary(rows);
  return (
    <Document title={`Filmbank return ${quarter.label}`} author={businessName}>
      <Page size="A4" orientation="landscape" style={s.page}>
        {logo ? <Image src={logo} style={{ height: 32, maxWidth: 140, objectFit: 'contain', objectPosition: 'left', marginBottom: 6 }} /> : null}
        <Text style={s.brand}>{businessName}</Text>
        <Text style={s.title}>Film screenings: {quarter.label}</Text>
        <Text style={s.sub}>{fmtDate(quarter.start)} to {fmtDate(quarter.end)}. Private screenings for residents at each home’s own premises, under the home’s own licence. Not advertised.</Text>
        <View style={s.summary}>
          {([['Screenings', sum.screenings], ['Visits', sum.visits], ['Homes', sum.homes], ['Titles', sum.titles], ['Needing attention', sum.withIssues]] as const).map(([l, v]) => (
            <View key={l}><Text style={s.label}>{l}</Text><Text style={s.stat}>{v}</Text></View>
          ))}
        </View>
        <View style={s.th} fixed>{cols.map(([c, w]) => <Text key={c} style={{ width: w }}>{c}</Text>)}</View>
        {rows.length === 0 && <Text style={{ marginTop: 8 }}>No films were logged in this quarter.</Text>}
        {rows.map((r, i) => {
          const cells = [fmtDate(r.date), r.licence?.holder_name ?? r.homeName, r.licence?.licence_number ?? '', r.film.title, r.film.year ? String(r.film.year) : '', r.film.certificate ?? '', r.studio?.name ?? '', r.studio ? (r.studio.pvsl_participating ? 'Yes' : 'No') : '', FORMAT_LABEL[r.format], r.audience == null ? '' : String(r.audience), r.type === 'taster' ? 'Taster' : 'Paid', ''];
          return (
            <View key={i} style={s.tr} wrap={false}>
              {cols.map(([c, w], j) => j === cols.length - 1
                ? <Text key={c} style={[{ width: w }, s.issue]}>{r.issues.length ? r.issues.map((x) => ISSUE_SHORT[x]).join('; ') : ''}</Text>
                : <Text key={c} style={{ width: w }}>{cells[j]}</Text>)}
            </View>
          );
        })}
        <View style={s.footer} fixed>
          <Text>Generated {fmtDate(todayLondon())}</Text>
          <Text render={({ pageNumber, totalPages }) => `Page ${pageNumber} of ${totalPages}`} />
        </View>
      </Page>
    </Document>
  );
}

const ISSUE_SHORT = {
  no_licence: 'No licence on file for this date',
  no_licence_number: 'Licence number missing',
  no_studio: 'Studio not set',
  studio_not_covered: 'Studio not on PVSL list',
} as const;
