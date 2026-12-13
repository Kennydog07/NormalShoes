import { describe, expect, it } from 'vitest';
import { renderToBuffer } from '@react-pdf/renderer';
import { createElement } from 'react';
import { ContractPdf } from '@/lib/pdf/contract-pdf';

describe('contract PDF', () => {
  it.each(['home', 'normal_shoes'] as const)('renders a valid PDF (%s licence clause)', async (licenceVariant) => {
    const doc = createElement(ContractPdf, {
      reference: 'ABC12345',
      c: {
        businessName: 'Normal Shoes', businessAddress: '1 High Street, Lewes', homeName: 'Seaview House', homeAddress: '14 Marine Parade, Eastbourne',
        termStart: '2026-12-01', termEnd: '2027-11-30', pricePence: 14900, paymentTermsDays: 14, cancellationTerms: 'Seven days’ notice.',
        licenceVariant, rechargeTerms: 'Recharged at cost.',
      },
    });
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const buf = await renderToBuffer(doc as any);
    expect(buf.subarray(0, 5).toString()).toBe('%PDF-');
    expect(buf.length).toBeGreaterThan(2000);
  }, 30000);
});
