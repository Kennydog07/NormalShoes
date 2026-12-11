import { Document, Page, StyleSheet, Text, View, Image } from '@react-pdf/renderer';
import { fmtDate } from '../domain/dates';

const s = StyleSheet.create({
  page: { paddingTop: 44, paddingHorizontal: 48, paddingBottom: 56, fontSize: 10, fontFamily: 'Helvetica', lineHeight: 1.4, color: '#1c2321' },
  brand: { fontSize: 11, fontFamily: 'Helvetica-Bold', color: '#17655c', lineHeight: 1.2 },
  h1: { fontSize: 22, fontFamily: 'Helvetica-Bold', lineHeight: 1.2, marginTop: 6 },
  muted: { color: '#57534e' },
  h2: { fontSize: 13, fontFamily: 'Helvetica-Bold', marginTop: 20, marginBottom: 6, lineHeight: 1.2, color: '#17655c' },
  row: { flexDirection: 'row', paddingVertical: 2 },
  k: { width: 150, color: '#57534e' },
  v: { flex: 1 },
  th: { flexDirection: 'row', borderBottomWidth: 1, borderBottomColor: '#a8a29e', paddingBottom: 3, fontFamily: 'Helvetica-Bold', fontSize: 9 },
  tr: { flexDirection: 'row', borderBottomWidth: 0.5, borderBottomColor: '#e7e5e4', paddingVertical: 4, fontSize: 9 },
  warn: { color: '#b91c1c' },
  note: { marginTop: 6, fontSize: 9, color: '#57534e' },
  footer: { position: 'absolute', bottom: 28, left: 48, right: 48, fontSize: 8, color: '#a8a29e', textAlign: 'center' },
});

export interface PackInput {
  business: { name: string; address: string | null; email: string | null; phone: string | null; logo?: { data: Buffer; format: 'png' | 'jpg' } | null };
  preparedOn: string;
  home: { name: string; address: string } | null;
  insurance: { kind: string; insurer: string; policyNumber: string | null; cover: string; start: string; end: string }[];
  dbs: { name: string; level: string; workforce: string; number: string | null; issued: string; updateService: boolean; renews: string | null; lastChecked: string | null } | null;
  kits: { name: string; items: { name: string; detail: string; lastTest: string | null; result: string | null; nextDue: string | null; flag: string | null }[] }[];
  licence: { holder: string; number: string | null; start: string; end: string; managedBy: string } | null;
  contract: { signedOn: string | null; start: string; end: string | null } | null;
  attachments: { label: string; attached: boolean; reason?: string }[];
}

function KV({ k, v }: { k: string; v: string | null | undefined }) {
  return <View style={s.row}><Text style={s.k}>{k}</Text><Text style={s.v}>{v || '—'}</Text></View>;
}

export function CompliancePackPdf({ p }: { p: PackInput }) {
  return (
    <Document title={`Compliance pack${p.home ? ` – ${p.home.name}` : ''}`} author={p.business.name}>
      <Page size="A4" style={s.page}>
        {p.business.logo ? <Image src={p.business.logo} style={{ height: 40, maxWidth: 170, objectFit: 'contain', objectPosition: 'left', marginBottom: 6 }} /> : null}
        <Text style={s.brand}>{p.business.name}</Text>
        <Text style={s.h1}>Compliance pack</Text>
        <Text style={s.muted}>{p.home ? `Prepared for ${p.home.name}, ` : ''}{fmtDate(p.preparedOn)}</Text>
        <Text style={s.muted}>{[p.business.address, p.business.email, p.business.phone].filter(Boolean).join(' · ')}</Text>

        <Text style={s.h2}>Insurance</Text>
        {p.insurance.length === 0 ? <Text style={s.warn}>No current insurance on record.</Text> : p.insurance.map((i, n) => (
          <View key={n} style={{ marginBottom: 6 }} wrap={false}>
            <KV k={i.kind} v={i.insurer} />
            <KV k="Policy number" v={i.policyNumber} />
            <KV k="Limit of indemnity" v={i.cover} />
            <KV k="Valid" v={`${fmtDate(i.start)} to ${fmtDate(i.end)}`} />
          </View>
        ))}

        <Text style={s.h2}>DBS check</Text>
        {p.dbs ? (
          <View wrap={false}>
            <KV k="Name" v={p.dbs.name} />
            <KV k="Level" v={`${p.dbs.level} (${p.dbs.workforce} workforce)`} />
            <KV k="Certificate number" v={p.dbs.number} />
            <KV k="Issued" v={fmtDate(p.dbs.issued)} />
            <KV k="DBS Update Service" v={p.dbs.updateService ? `Yes, subscription renews ${fmtDate(p.dbs.renews)}${p.dbs.lastChecked ? `; status last checked ${fmtDate(p.dbs.lastChecked)}` : ''}` : 'No'} />
            {p.dbs.updateService && <Text style={s.note}>With the person’s consent, an employer can check this certificate is still current at gov.uk/dbs-update-service.</Text>}
          </View>
        ) : <Text style={s.warn}>No DBS check on record.</Text>}

        <Text style={s.h2}>Equipment and PAT testing</Text>
        {p.kits.length === 0 ? <Text style={s.muted}>No equipment on record.</Text> : p.kits.map((k, n) => (
          <View key={n} style={{ marginBottom: 8 }}>
            <Text style={{ fontFamily: 'Helvetica-Bold', marginBottom: 2 }}>{k.name}</Text>
            <View style={s.th}><Text style={{ flex: 1 }}>Item</Text><Text style={{ width: 80 }}>Last PAT</Text><Text style={{ width: 45 }}>Result</Text><Text style={{ width: 80 }}>Next due</Text></View>
            {k.items.map((i, m) => (
              <View key={m} style={s.tr} wrap={false}>
                <View style={{ flex: 1 }}><Text>{i.name}</Text>{i.detail ? <Text style={s.muted}>{i.detail}</Text> : null}{i.flag ? <Text style={s.warn}>{i.flag}</Text> : null}</View>
                <Text style={{ width: 80 }}>{i.lastTest ? fmtDate(i.lastTest) : '—'}</Text>
                <Text style={{ width: 45 }}>{i.result ?? '—'}</Text>
                <Text style={{ width: 80 }}>{i.nextDue ? fmtDate(i.nextDue) : i.result === null && !i.flag ? 'Not needed' : '—'}</Text>
              </View>
            ))}
          </View>
        ))}
        <Text style={s.note}>Items that fail a PAT test, or whose test is overdue, are not taken to visits until they pass a retest.</Text>

        {p.home && (
          <>
            <Text style={s.h2}>Screening licence</Text>
            {p.licence ? (
              <View wrap={false}>
                <KV k="Licence" v="Public Video Screening Licence (Filmbank)" />
                <KV k="Licence holder" v={p.licence.holder} />
                <KV k="Licence number" v={p.licence.number} />
                <KV k="Valid" v={`${fmtDate(p.licence.start)} to ${fmtDate(p.licence.end)}`} />
                <KV k="Arranged by" v={p.licence.managedBy} />
              </View>
            ) : <Text style={s.warn}>No current licence on record for this home.</Text>}
            <Text style={s.note}>Screenings are private, for residents, and are never advertised to the public.</Text>
            {p.contract && (
              <>
                <Text style={s.h2}>Agreement</Text>
                <KV k="Booking agreement" v={p.contract.signedOn ? `Signed ${fmtDate(p.contract.signedOn)}` : 'Not yet signed'} />
                <KV k="Term" v={`${fmtDate(p.contract.start)}${p.contract.end ? ` to ${fmtDate(p.contract.end)}` : ''}`} />
              </>
            )}
          </>
        )}

        <Text style={s.h2}>Copies in this pack</Text>
        {p.attachments.length === 0 ? <Text style={s.muted}>None.</Text> : p.attachments.map((a, n) => (
          <Text key={n}>{a.attached ? 'Attached: ' : 'Not attached: '}{a.label}{!a.attached && a.reason ? ` (${a.reason})` : ''}</Text>
        ))}
        <Text style={s.footer} fixed render={({ pageNumber, totalPages }) => `${p.business.name} · Compliance pack · Summary page ${pageNumber} of ${totalPages}`} />
      </Page>
    </Document>
  );
}
