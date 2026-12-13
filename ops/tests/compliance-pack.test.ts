import { writeFileSync } from 'node:fs';
import { renderToBuffer } from '@react-pdf/renderer';
import { PDFDocument } from 'pdf-lib';
import { createElement } from 'react';
import { describe, expect, it } from 'vitest';
import { assemblePack } from '@/lib/domain/pack-assemble';
import { CompliancePackPdf, type PackInput } from '@/lib/pdf/compliance-pack-pdf';

const PNG_1PX = Uint8Array.from(Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64'));

const input: PackInput = {
  business: { name: 'Normal Shoes', address: 'Lewes', email: 'hello@example.com', phone: null },
  preparedOn: '2026-12-11',
  home: { name: 'The Laurels', address: '3 Priory Lane, Lewes' },
  insurance: [{ kind: 'Public liability', insurer: 'Demo Insurance Ltd', policyNumber: 'PL-1', cover: '£5m', start: '2026-10-12', end: '2027-10-11' }],
  dbs: { name: 'Callum', level: 'Enhanced', workforce: 'Adult', number: '001234567890', issued: '2024-06-24', updateService: true, renews: '2027-06-01', lastChecked: null },
  kits: [{ name: 'Kit 1', items: [
    { name: 'Projector', detail: 'Projector · Epson', lastTest: '2026-01-05', result: 'Pass', nextDue: '2027-01-05', flag: null },
    { name: 'Extension reel', detail: 'Extension lead / power', lastTest: '2026-12-06', result: 'Fail', nextDue: null, flag: 'Not taken to visits until it passes a retest' },
    { name: 'Screen', detail: 'Screen', lastTest: null, result: null, nextDue: null, flag: null },
  ] }],
  licence: { holder: 'The Laurels', number: 'PVSL-50977', start: '2026-05-01', end: '2027-04-30', managedBy: 'Normal Shoes, on the home’s behalf' },
  contract: { signedOn: '2026-09-10', start: '2026-09-12', end: '2027-09-11' },
  attachments: [{ label: 'Insurance certificate', attached: true }, { label: 'Licence copy', attached: false, reason: 'HEIC photo' }],
};

describe('compliance pack', () => {
  it('renders the summary and appends PDFs and photos, reporting what it couldn’t attach', async () => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const summary = new Uint8Array(await renderToBuffer(createElement(CompliancePackPdf, { p: input }) as any));
    const cert = await PDFDocument.create();
    cert.addPage(); cert.addPage();
    const { pdf, failed } = await assemblePack(summary, [
      { label: 'Insurance certificate', bytes: await cert.save(), contentType: 'application/pdf' },
      { label: 'PAT certificate', bytes: PNG_1PX, contentType: 'image/png' },
      { label: 'Licence copy', bytes: Uint8Array.from([1, 2, 3, 4]), contentType: 'image/heic' },
      { label: 'Broken', bytes: Uint8Array.from([0x25, 0x50, 0x44, 0x46, 0]), contentType: 'application/pdf' },
    ]);
    const out = await PDFDocument.load(pdf);
    const summaryPages = (await PDFDocument.load(summary)).getPageCount();
    expect(out.getPageCount()).toBe(summaryPages + 2 + 1);
    expect(failed.map((f) => f.label)).toEqual(['Licence copy', 'Broken']);
    if (process.env.PDF_OUT) writeFileSync(process.env.PDF_OUT, pdf);
  });
});
