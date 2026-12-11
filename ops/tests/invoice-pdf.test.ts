import { writeFileSync } from 'node:fs';
import { renderToBuffer } from '@react-pdf/renderer';
import { createElement } from 'react';
import { describe, expect, it } from 'vitest';
import { InvoicePdf, type InvoicePdfInput } from '@/lib/pdf/invoice-pdf';

const base: InvoicePdfInput = {
  business: { name: 'Normal Shoes', address: '1 High St, Lewes', email: 'hello@example.com', phone: null },
  bank: { name: 'Bank', accountName: 'Normal Shoes', sortCode: '12-34-56', accountNumber: '12345678' },
  number: null, issueDate: null, dueDate: null, termsDays: 14, periodLabel: 'November 2026',
  billTo: { name: 'The Laurels', address: '3 Priory Lane, Lewes', email: null },
  lines: [{ description: 'Film afternoon, 03/12/2026', quantity: 1, unit_pence: 13900, amount_pence: 13900 }],
  totalPence: 13900, notes: null, status: 'draft',
};

describe('invoice PDF', () => {
  it('renders a draft and an issued invoice', async () => {
    for (const i of [base, { ...base, number: 'INV-0001', issueDate: '2026-12-10', dueDate: '2026-12-24', status: 'issued' as const }]) {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const pdf = await renderToBuffer(createElement(InvoicePdf, { i }) as any);
      expect(pdf.subarray(0, 4).toString()).toBe('%PDF');
      if (i.number && process.env.PDF_OUT) writeFileSync(process.env.PDF_OUT, pdf);
    }
  });
});
