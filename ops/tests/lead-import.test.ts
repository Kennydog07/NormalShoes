import { strToU8, zipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import {
  contactRouteFrom, countyFor, formatUkPhone, parseLeadSheet, personName, planImport, splitAddress,
} from '@/lib/domain/lead-import';
import { readCsv, readXlsx } from '@/lib/sheet-reader';

const HEADER = ['#', 'Home name', 'Address', 'Postcode', 'Town', 'Locality', 'Care type', 'Beds (CQC)', 'CQC client groups',
  'Older-people home?', 'Phone', 'General email', 'Email source', 'Website', 'Website source', 'Activities/Wellbeing contact (public)',
  'Registered manager (CQC)', 'Operator / provider', 'Companies House no.', 'Companies House status', 'Legal entity type',
  'PECR outreach route', 'Entity notes', 'Other notes', 'CQC rating', 'CQC page', 'CQC location ID'];

const ROWS = [
  ['1', 'Arundel Park Lodge', '22-24 Arundel Drive East, Saltdean, Brighton', 'BN2 8SL', 'Brighton', 'Saltdean', 'Nursing home', '46',
    'Older People, Dementia', 'Yes', '01273303449', 'kyliebell@whytecliffe.co.uk', 'https://www.whytecliffe.co.uk/about/',
    'https://www.whytecliffe.co.uk', 'CQC location website', 'Kirsty Bennett and Kylie Bell (Activities Co-ordinators) – whytecliffe.co.uk/about/',
    'Cartwright, Natasha', 'Whytecliffe Limited', '04363922', 'Active', 'Private limited company',
    'Email OK under PECR (corporate subscriber)', 'CH name: WHYTECLIFFE LIMITED', '', 'Good', 'https://www.cqc.org.uk/location/1-121757440', '1-121757440'],
  ['2', 'Charlesworth Rest Home', '37 Beaconsfield Villas, Brighton', 'BN1 6HB', 'Brighton', '', 'Residential home', '18', 'Older People',
    'Yes', '01273565561', 'owner@example.com', '', '', '', '', 'Horne, Barry', 'Mrs Eileen Margaret Horne', '', '', 'Sole trader (individual)',
    'Phone or letter only (sole trader/partnership – do not email)', 'No company registration', '', 'Good', '', '1-115548229'],
  ['3', '15 Preston Drove', '15 Preston Drove, Brighton', 'BN1 6LA', 'Brighton', '', 'Residential home', '4',
    'Learning disabilities or autistic spectrum disorder', 'No', '01273295477', '', '', 'www.certitude.org.uk',
    'CQC provider website (operator, not home-specific)', '', '*', 'Southside Partnership', '02599171', 'Active',
    'Private company limited by guarantee + registered charity', 'Eligibility to be checked (charity)', '', '', 'Good', '', '1-26738178363'],
  ['4', 'Beach House & Co', '1 Marine Parade, Worthing', 'BN11 3PN', 'Worthing', '', 'Residential home', '20', 'Older People', 'Yes',
    '01903 123456', '', '', '', '', '', 'Smith, Jo', 'Beach House LLP', '', '', 'LLP', '', '', '', 'Requires improvement', '', '1-999'],
];

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const col = (i: number) => (i >= 26 ? String.fromCharCode(64 + Math.floor(i / 26)) : '') + String.fromCharCode(65 + (i % 26));

/** A minimal real .xlsx: a summary sheet, then the list using shared strings and an inline string. */
function makeXlsx(rows: string[][]): Uint8Array {
  const shared: string[] = [];
  const sheet = rows.map((r, ri) => `<row r="${ri + 1}">${r.map((v, ci) => {
    if (v === '') return '';
    if (ri > 0 && ci === 0) return `<c r="${col(ci)}${ri + 1}"><v>${v}</v></c>`;
    if (ri === 1 && ci === 1) return `<c r="${col(ci)}${ri + 1}" t="inlineStr"><is><t>${esc(v)}</t></is></c>`;
    shared.push(v);
    return `<c r="${col(ci)}${ri + 1}" t="s"><v>${shared.length - 1}</v></c>`;
  }).join('')}</row>`).join('');
  return zipSync({
    '[Content_Types].xml': strToU8('<Types/>'),
    'xl/workbook.xml': strToU8('<workbook xmlns:r="r"><sheets><sheet name="Summary" sheetId="1" r:id="rId1"/><sheet name="Care homes" sheetId="2" r:id="rId2"/></sheets></workbook>'),
    'xl/_rels/workbook.xml.rels': strToU8('<Relationships><Relationship Id="rId1" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Target="worksheets/sheet2.xml"/></Relationships>'),
    'xl/worksheets/sheet1.xml': strToU8('<worksheet><sheetData><row r="1"><c r="A1" t="inlineStr"><is><t>Item</t></is></c></row></sheetData></worksheet>'),
    'xl/worksheets/sheet2.xml': strToU8(`<worksheet><sheetData>${sheet}</sheetData></worksheet>`),
    'xl/sharedStrings.xml': strToU8(`<sst>${shared.map((s) => `<si><t>${esc(s)}</t></si>`).join('')}</sst>`),
  });
}

describe('sheet reader', () => {
  it('reads an .xlsx, including shared, inline and numeric cells', () => {
    const sheets = readXlsx(makeXlsx([HEADER, ...ROWS]));
    expect(sheets.map((s) => s.name)).toEqual(['Summary', 'Care homes']);
    expect(sheets[1].rows[1][1]).toBe('Arundel Park Lodge');
    expect(sheets[1].rows[4][1]).toBe('Beach House & Co');
    expect(sheets[1].rows[3][16]).toBe('*');
  });

  it('rejects files that are not spreadsheets', () => {
    expect(() => readXlsx(strToU8('hello'))).toThrow(/not a readable/);
  });

  it('reads CSV with quoted commas and quotes', () => {
    const [s] = readCsv('Home name,Phone\r\n"Rose Court, Hove","01273 000000"\n"The ""Elms""",\n');
    expect(s.rows).toEqual([['Home name', 'Phone'], ['Rose Court, Hove', '01273 000000'], ['The "Elms"', '']]);
  });
});

describe('parseLeadSheet', () => {
  const parsed = parseLeadSheet(readXlsx(makeXlsx([HEADER, ...ROWS])));

  it('finds the care-home sheet and every home', () => {
    expect(parsed.sheet).toBe('Care homes');
    expect(parsed.leads.map((l) => l.home.name)).toEqual(['Arundel Park Lodge', 'Charlesworth Rest Home', '15 Preston Drove', 'Beach House & Co']);
  });

  it('maps the details of a home', () => {
    const { home, contacts, olderPeople } = parsed.leads[0];
    expect(olderPeople).toBe(true);
    expect(home).toMatchObject({
      address_line1: '22-24 Arundel Drive East', address_line2: 'Saltdean', town: 'Brighton', county: 'East Sussex', postcode: 'BN2 8SL',
      phone: '01273 303449', email: 'kyliebell@whytecliffe.co.uk', website: 'https://www.whytecliffe.co.uk', group_name: 'Whytecliffe Limited',
      beds: 46, care_type: 'Nursing home', cqc_rating: 'Good', cqc_location_id: '1-121757440', contact_route: 'any',
    });
    expect(home.notes).toContain('Registered for: Older People, Dementia');
    expect(home.notes).not.toContain('CH name');
    expect(contacts).toEqual([
      { name: 'Natasha Cartwright', role: 'manager' },
      { name: 'Kirsty Bennett and Kylie Bell', role: 'activities_coordinator' },
    ]);
  });

  it('marks sole traders phone only and charities check-first', () => {
    expect(parsed.leads.map((l) => l.home.contact_route)).toEqual(['any', 'phone_only', 'check_first', 'any']);
  });

  it('skips placeholder manager names and adds https to bare websites', () => {
    expect(parsed.leads[2].contacts).toEqual([]);
    expect(parsed.leads[2].home.website).toBe('https://www.certitude.org.uk');
    expect(parsed.leads[2].home.notes).toContain('operator’s, not the home’s');
    expect(parsed.leads[3].home.county).toBe('West Sussex');
  });

  it('explains when no list is found', () => {
    expect(() => parseLeadSheet([{ name: 'x', rows: [['Item', 'Value']] }])).toThrow(/Home name/);
  });
});

describe('planImport', () => {
  const { leads } = parseLeadSheet(readXlsx(makeXlsx([HEADER, ...ROWS])));

  it('leaves out homes not for older people unless asked', () => {
    expect(planImport(leads, [], false)).toMatchObject({ notOlderPeople: 1, alreadyIn: 0 });
    expect(planImport(leads, [], false).add).toHaveLength(3);
    expect(planImport(leads, [], true).add).toHaveLength(4);
  });

  it('skips homes already in the app, by CQC id or by name and postcode', () => {
    const plan = planImport(leads, [
      { name: 'Somewhere', postcode: null, cqc_location_id: '1-121757440' },
      { name: 'charlesworth  rest home', postcode: 'bn16hb', cqc_location_id: null },
    ], true);
    expect(plan.alreadyIn).toBe(2);
    expect(plan.add.map((l) => l.home.name)).toEqual(['15 Preston Drove', 'Beach House & Co']);
  });

  it('skips repeats within the same file', () => {
    expect(planImport([...leads, ...leads], [], true).add).toHaveLength(4);
  });
});

describe('helpers', () => {
  it('formats UK phone numbers', () => {
    expect(formatUkPhone('01903235393')).toBe('01903 235393');
    expect(formatUkPhone('+44 20 7946 0000')).toBe('020 7946 0000');
    expect(formatUkPhone('07700900123')).toBe('07700 900123');
    expect(formatUkPhone('0113 496 0000')).toBe('0113 496 0000');
    expect(formatUkPhone('019032353932')).toBe('019032353932');
    expect(formatUkPhone(null)).toBeNull();
  });

  it('turns "Surname, First" into "First Surname"', () => {
    expect(personName('Jones-Hughes, John')).toBe('John Jones-Hughes');
    expect(personName('*')).toBeNull();
    expect(personName('Sam Lee')).toBe('Sam Lee');
  });

  it('works out the contact route from the legal entity when there is no PECR column', () => {
    expect(contactRouteFrom(null, 'Partnership')).toBe('phone_only');
    expect(contactRouteFrom(null, 'LLP')).toBe('any');
    expect(contactRouteFrom(null, 'Council (local authority)')).toBe('check_first');
    expect(contactRouteFrom('Check before emailing – company status: Dissolved', 'Private limited company')).toBe('check_first');
  });

  it('splits addresses and finds the county', () => {
    expect(splitAddress('1 High St, Hove, BN3 1AA', 'Hove', 'BN3 1AA')).toEqual(['1 High St', null]);
    expect(splitAddress('58 Rosslyn Road, Shoreham By Sea', 'Shoreham-by-Sea', 'BN43 6WP')).toEqual(['58 Rosslyn Road', null]);
    expect(countyFor('Shoreham-by-Sea')).toBe('West Sussex');
    expect(countyFor('Hove')).toBe('East Sussex');
    expect(countyFor('London')).toBeNull();
  });
});
