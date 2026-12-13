import { fmtDate, type ISODate } from './dates';
import { fmtMoney } from './money';

export const HOME_LICENCE_CLAUSE =
  'The Client confirms it holds a valid Public Video Screening Licence (or equivalent) for its premises for the duration of this agreement, will provide a copy on request, and will not advertise screenings outside its premises.';

export function normalShoesLicenceClause(rechargeTerms: string): string {
  return [
    'Normal Shoes will arrange a Filmbank Public Video Screening Licence (PVSL) in the Client’s name for the Client’s premises, covering the duration of this agreement, and will provide the Client with a copy.',
    'The Client will promptly provide the details Filmbank requires to issue the licence (including the premises address and the approximate number of residents and staff), will tell Normal Shoes of any material change to those details, and will not advertise screenings outside its premises.',
    rechargeTerms,
  ].join(' ');
}

export function rechargeTermsText(mode: 'none' | 'at_cost' | 'fixed_fee', feePence?: number | null): string {
  switch (mode) {
    case 'none':
      return 'The licence fee is included in the price of the visits and will not be recharged.';
    case 'at_cost':
      return 'The licence fee paid by Normal Shoes will be recharged to the Client at cost on the next invoice after the licence is issued or renewed.';
    case 'fixed_fee':
      return `A licence administration fee of ${fmtMoney(feePence ?? 0)} per licence year will be added to the next invoice after the licence is issued or renewed.`;
  }
}

export interface ContractInput {
  businessName: string;
  businessAddress?: string | null;
  logo?: { data: Buffer; format: 'png' | 'jpg' } | null;
  homeName: string;
  homeAddress: string;
  termStart: ISODate;
  termEnd: ISODate | null;
  pricePence: number;
  paymentTermsDays: number;
  cancellationTerms: string;
  licenceVariant: 'home' | 'normal_shoes';
  rechargeTerms?: string | null;
}

export interface ContractSection {
  heading: string;
  body: string;
}

/** The booking agreement as headed clauses; rendered to PDF by the contract route. */
export function contractSections(c: ContractInput): ContractSection[] {
  const term = c.termEnd
    ? `This agreement runs from ${fmtDate(c.termStart)} to ${fmtDate(c.termEnd)}.`
    : `This agreement runs from ${fmtDate(c.termStart)} until ended by either party under the cancellation terms below.`;
  return [
    {
      heading: '1. The service',
      body: `${c.businessName} will visit ${c.homeName} at the dates and times agreed with the Client, set up a projector, screen and sound system, play films from the Client’s own DVD or Blu-ray collection, and pack away afterwards. Screenings are private to residents, staff and invited guests of the home.`,
    },
    { heading: '2. Term', body: term },
    {
      heading: '3. Price and payment',
      body: `Each visit costs ${fmtMoney(c.pricePence)}. ${c.businessName} is not VAT registered, so no VAT is charged. Invoices are payable within ${c.paymentTermsDays} days of the invoice date by bank transfer.`,
    },
    { heading: '4. Cancellation', body: c.cancellationTerms },
    {
      heading: '5. Licensing',
      body: c.licenceVariant === 'normal_shoes'
        ? normalShoesLicenceClause(c.rechargeTerms || rechargeTermsText('at_cost'))
        : HOME_LICENCE_CLAUSE,
    },
    {
      heading: '6. Premises and safety',
      body: 'The Client will provide a suitable room, access to mains power and a member of staff on site during each visit. All equipment is PAT tested and covered by public liability insurance; certificates are available on request.',
    },
    {
      heading: '7. Data protection',
      body: `${c.businessName} does not collect or record any personal information about residents. Only the contact details of the home’s staff needed to arrange visits and invoices are held.`,
    },
  ];
}
