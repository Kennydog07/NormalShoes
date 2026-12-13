import type { Sheet } from '../sheet-reader';

export type ContactRoute = 'any' | 'phone_only' | 'check_first';

export const CONTACT_ROUTES: { value: ContactRoute; label: string; hint: string }[] = [
  { value: 'any', label: 'Phone or email', hint: 'A company or LLP: marketing emails are allowed.' },
  { value: 'phone_only', label: 'Phone only', hint: 'Sole trader or partnership: phone or letter only, do not email.' },
  { value: 'check_first', label: 'Check before emailing', hint: 'Charity, council or company in doubt: check before emailing.' },
];

export function routeLabel(r: ContactRoute | null | undefined): string {
  return CONTACT_ROUTES.find((c) => c.value === r)?.label ?? 'Phone or email';
}

export interface ImportedHome {
  name: string;
  address_line1: string | null;
  address_line2: string | null;
  town: string | null;
  county: string | null;
  postcode: string | null;
  phone: string | null;
  email: string | null;
  website: string | null;
  group_name: string | null;
  beds: number | null;
  care_type: string | null;
  cqc_rating: string | null;
  cqc_location_id: string | null;
  contact_route: ContactRoute;
  source: string;
  notes: string | null;
}

export interface ImportedLead {
  home: ImportedHome;
  contacts: { name: string; role: 'manager' | 'activities_coordinator' }[];
  olderPeople: boolean | null;
}

export interface ParsedImport {
  sheet: string;
  leads: ImportedLead[];
  /** Rows without a home name, or otherwise unusable. */
  skippedRows: number;
}

/** Column headers we recognise (lower case, punctuation ignored). The first match wins. */
const COLUMNS = {
  name: ['home name', 'care home name', 'name', 'location name'],
  address: ['address', 'address line 1', 'street address'],
  address2: ['address line 2'],
  postcode: ['postcode', 'post code'],
  town: ['town', 'city', 'town city'],
  locality: ['locality', 'area'],
  county: ['county'],
  careType: ['care type', 'type'],
  beds: ['beds cqc', 'beds', 'care homes beds'],
  groups: ['cqc client groups', 'client groups', 'service user bands'],
  older: ['older people home', 'older people'],
  phone: ['phone', 'telephone', 'phone number'],
  email: ['general email', 'email', 'email address'],
  emailSource: ['email source'],
  website: ['website', 'web'],
  websiteSource: ['website source'],
  activities: ['activities wellbeing contact public', 'activities contact', 'activities coordinator'],
  manager: ['registered manager cqc', 'registered manager', 'manager'],
  operator: ['operator provider', 'operator', 'provider', 'group', 'provider name'],
  companyNo: ['companies house no', 'company number'],
  companyStatus: ['companies house status'],
  entity: ['legal entity type', 'entity type'],
  route: ['pecr outreach route', 'outreach route', 'contact route'],
  entityNotes: ['entity notes'],
  otherNotes: ['other notes', 'notes'],
  rating: ['cqc rating', 'rating', 'latest rating'],
  cqcPage: ['cqc page', 'cqc url'],
  cqcId: ['cqc location id', 'location id'],
} as const;
type Col = keyof typeof COLUMNS;

const norm = (h: string) => h.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

function headerMap(header: string[]): Partial<Record<Col, number>> {
  const cells = header.map(norm);
  const map: Partial<Record<Col, number>> = {};
  for (const [col, names] of Object.entries(COLUMNS) as [Col, readonly string[]][]) {
    for (const n of names) {
      const i = cells.indexOf(n);
      if (i >= 0 && !Object.values(map).includes(i)) { map[col] = i; break; }
    }
  }
  return map;
}

/** Finds the sheet and header row that list care homes (a "Home name"-style column within the first 10 rows). */
function findTable(sheets: Sheet[]): { sheet: Sheet; headerRow: number; cols: Partial<Record<Col, number>> } | null {
  for (const sheet of sheets) {
    for (let r = 0; r < Math.min(10, sheet.rows.length); r++) {
      const cols = headerMap(sheet.rows[r]);
      if (cols.name !== undefined && (cols.address !== undefined || cols.postcode !== undefined || cols.phone !== undefined)) {
        return { sheet, headerRow: r, cols };
      }
    }
  }
  return null;
}

const WEST_SUSSEX = ['worthing', 'shoreham-by-sea', 'shoreham', 'lancing', 'southwick', 'sompting', 'ferring', 'steyning', 'littlehampton', 'rustington', 'arundel', 'chichester', 'bognor regis', 'horsham', 'crawley'];
const EAST_SUSSEX = ['brighton', 'hove', 'portslade', 'saltdean', 'rottingdean', 'woodingdean', 'peacehaven', 'newhaven', 'lewes', 'seaford', 'eastbourne', 'hastings', 'bexhill', 'uckfield'];
export function countyFor(town: string | null): string | null {
  const t = town?.toLowerCase().trim();
  if (!t) return null;
  if (WEST_SUSSEX.includes(t)) return 'West Sussex';
  if (EAST_SUSSEX.includes(t)) return 'East Sussex';
  return null;
}

/** 01273295477 → 01273 295477; 02079460000 → 020 7946 0000. Anything else is left as written. */
export function formatUkPhone(raw: string | null): string | null {
  if (!raw) return null;
  const digits = raw.replace(/[^\d+]/g, '').replace(/^\+44/, '0').replace(/^0044/, '0');
  if (!/^0\d{10}$/.test(digits)) return raw.trim() || null;
  if (/^02/.test(digits)) return `${digits.slice(0, 3)} ${digits.slice(3, 7)} ${digits.slice(7)}`;
  if (/^07/.test(digits)) return `${digits.slice(0, 5)} ${digits.slice(5)}`;
  if (/^011\d|^01\d1/.test(digits)) return `${digits.slice(0, 4)} ${digits.slice(4, 7)} ${digits.slice(7)}`;
  return `${digits.slice(0, 5)} ${digits.slice(5)}`;
}

/** "Jones-Hughes, John" → "John Jones-Hughes". Placeholders such as "*" give null. */
export function personName(raw: string | null): string | null {
  const s = raw?.trim();
  if (!s || !/[a-z]/i.test(s)) return null;
  const m = /^([^,]+),\s*(.+)$/.exec(s);
  return m ? `${m[2]} ${m[1]}` : s;
}

export function contactRouteFrom(route: string | null, entity: string | null): ContactRoute {
  const r = `${route ?? ''}`.toLowerCase();
  const e = `${entity ?? ''}`.toLowerCase();
  if (/phone or letter only|phone only|do not email/.test(r)) return 'phone_only';
  if (/eligibility|check before|verify/.test(r)) return 'check_first';
  if (r) return 'any';
  if (/sole trader|individual|partnership/.test(e) && !/limited liability/.test(e)) return 'phone_only';
  if (/charity|council|society|guarantee/.test(e)) return 'check_first';
  return 'any';
}

function website(raw: string | null): string | null {
  if (!raw) return null;
  return /^https?:\/\//i.test(raw) ? raw : `https://${raw.replace(/^\/+/, '')}`;
}

function intOrNull(raw: string | null): number | null {
  const n = Number(String(raw ?? '').replace(/[^\d.]/g, ''));
  return raw && Number.isFinite(n) && n >= 0 ? Math.round(n) : null;
}

/** Splits "22-24 Arundel Drive East, Saltdean, Brighton" into lines, dropping a trailing town or postcode. */
export function splitAddress(address: string | null, town: string | null, postcode: string | null): [string | null, string | null] {
  if (!address) return [null, null];
  const parts = address.split(',').map((p) => p.trim()).filter(Boolean);
  const same = (x: string, y: string) => x.toLowerCase().replace(/[\s-]+/g, ' ') === y.toLowerCase().replace(/[\s-]+/g, ' ');
  const drop = (p: string | undefined) => p && ((town && same(p, town)) || (postcode && same(p, postcode)));
  while (parts.length > 1 && drop(parts[parts.length - 1])) parts.pop();
  return [parts[0] ?? null, parts.slice(1).join(', ') || null];
}

export function parseLeadSheet(sheets: Sheet[], source = 'CQC care home list'): ParsedImport {
  const table = findTable(sheets);
  if (!table) throw new Error('Could not find a list of care homes in this file. It needs a "Home name" column, plus an address, postcode or phone column.');
  const { sheet, headerRow, cols } = table;
  const leads: ImportedLead[] = [];
  let skippedRows = 0;

  for (const row of sheet.rows.slice(headerRow + 1)) {
    const get = (c: Col): string | null => {
      const i = cols[c];
      const v = i === undefined ? '' : (row[i] ?? '').trim();
      return v === '' ? null : v;
    };
    const name = get('name');
    if (!name) { if (row.some((c) => c)) skippedRows++; continue; }

    const town = get('town');
    const postcode = get('postcode')?.toUpperCase() ?? null;
    const [line1, line2] = splitAddress(get('address'), town, postcode);
    const route = contactRouteFrom(get('route'), get('entity'));
    const olderRaw = get('older');
    const olderPeople = olderRaw === null ? null : /^(y|yes|true|1)$/i.test(olderRaw);
    const operator = get('operator');
    const company = [get('companyNo') && `Companies House ${get('companyNo')}`, get('companyStatus')?.toLowerCase()].filter(Boolean).join(', ');

    const notes = [
      get('groups') && `Registered for: ${get('groups')}`,
      operator && `Operator: ${operator}${get('entity') ? ` (${get('entity')})` : ''}${company ? `. ${company}` : ''}`,
      get('route') && `Contact route: ${get('route')}`,
      get('activities') && `Activities contact: ${get('activities')}`,
      get('email') && get('emailSource') && `Email found at: ${get('emailSource')}`,
      get('website') && get('websiteSource') && /not home-specific/i.test(get('websiteSource')!) && 'Website is the operator’s, not the home’s.',
      get('entityNotes')?.replace(/\s*CH name:[^.]*\.?/i, '').trim() || null,
      get('otherNotes'),
      get('cqcPage') && `CQC page: ${get('cqcPage')}`,
    ].filter(Boolean).join('\n');

    const contacts: ImportedLead['contacts'] = [];
    const manager = personName(get('manager'));
    if (manager) contacts.push({ name: manager, role: 'manager' });
    const activities = get('activities')?.split(/\s+[(–-]\s*|\s+\(/)[0]?.trim();
    if (activities && /[a-z]/i.test(activities)) contacts.push({ name: activities, role: 'activities_coordinator' });

    leads.push({
      olderPeople,
      contacts,
      home: {
        name,
        address_line1: line1,
        address_line2: [line2, get('address2')].filter(Boolean).join(', ') || null,
        town,
        county: get('county') ?? countyFor(town),
        postcode,
        phone: formatUkPhone(get('phone')),
        email: get('email')?.toLowerCase() ?? null,
        website: website(get('website')),
        group_name: operator,
        beds: intOrNull(get('beds')),
        care_type: get('careType'),
        cqc_rating: get('rating'),
        cqc_location_id: get('cqcId'),
        contact_route: route,
        source,
        notes: notes || null,
      },
    });
  }
  return { sheet: sheet.name, leads, skippedRows };
}

export interface ImportPlan {
  add: ImportedLead[];
  notOlderPeople: number;
  alreadyIn: number;
}

const homeKey = (name: string, postcode: string | null) => `${name.toLowerCase().replace(/\s+/g, ' ').trim()}|${(postcode ?? '').replace(/\s/g, '').toUpperCase()}`;

/**
 * Decides which parsed homes to add. Homes not registered for older people are left out unless
 * includeAll; homes already in the app (same CQC location, or same name and postcode) are skipped,
 * as are repeats within the file.
 */
export function planImport(
  leads: ImportedLead[],
  existing: { name: string; postcode: string | null; cqc_location_id: string | null }[],
  includeAll: boolean,
): ImportPlan {
  const ids = new Set(existing.map((e) => e.cqc_location_id).filter(Boolean));
  const keys = new Set(existing.map((e) => homeKey(e.name, e.postcode)));
  const add: ImportedLead[] = [];
  let notOlderPeople = 0;
  let alreadyIn = 0;
  for (const l of leads) {
    if (!includeAll && l.olderPeople === false) { notOlderPeople++; continue; }
    const key = homeKey(l.home.name, l.home.postcode);
    if ((l.home.cqc_location_id && ids.has(l.home.cqc_location_id)) || keys.has(key)) { alreadyIn++; continue; }
    if (l.home.cqc_location_id) ids.add(l.home.cqc_location_id);
    keys.add(key);
    add.push(l);
  }
  return { add, notOlderPeople, alreadyIn };
}

export { homeKey };
