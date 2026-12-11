import { describe, expect, it } from 'vitest';
import {
  lastShown, matchesFilm, quarterFor, quarterStartingOn, recentQuarters, returnRowCells, returnRows, returnSummary, toCsv,
  type Screening,
} from '@/lib/domain/filmbank';

describe('Filmbank quarters', () => {
  it('calendar quarters', () => {
    expect(quarterFor('2026-12-10', 'calendar')).toEqual({ start: '2026-10-01', end: '2026-12-31', label: 'Q4 2026 (Oct–Dec)' });
    expect(quarterFor('2027-01-01', 'calendar')).toEqual({ start: '2027-01-01', end: '2027-03-31', label: 'Q1 2027 (Jan–Mar)' });
    expect(quarterFor('2028-02-29', 'calendar').end).toBe('2028-03-31');
    expect(quarterFor('2026-06-30', 'calendar').start).toBe('2026-04-01');
  });

  it('licence-year quarters follow 1 May – 30 April, including the Nov–Jan wrap', () => {
    expect(quarterFor('2026-05-01', 'licence_year')).toEqual({ start: '2026-05-01', end: '2026-07-31', label: 'Q1 2026/27 (May–Jul)' });
    expect(quarterFor('2026-12-10', 'licence_year')).toEqual({ start: '2026-11-01', end: '2027-01-31', label: 'Q3 2026/27 (Nov–Jan)' });
    expect(quarterFor('2027-01-31', 'licence_year').start).toBe('2026-11-01');
    expect(quarterFor('2027-02-01', 'licence_year')).toEqual({ start: '2027-02-01', end: '2027-04-30', label: 'Q4 2026/27 (Feb–Apr)' });
    expect(quarterFor('2027-04-30', 'licence_year').label).toBe('Q4 2026/27 (Feb–Apr)');
    expect(quarterFor('2026-04-30', 'licence_year').label).toBe('Q4 2025/26 (Feb–Apr)');
  });

  it('lists recent quarters newest first without gaps', () => {
    for (const scheme of ['calendar', 'licence_year'] as const) {
      const qs = recentQuarters('2026-12-10', scheme, 9);
      expect(qs).toHaveLength(9);
      for (let i = 1; i < qs.length; i++) {
        const dayAfter = new Date(`${qs[i].end}T00:00:00Z`);
        dayAfter.setUTCDate(dayAfter.getUTCDate() + 1);
        expect(dayAfter.toISOString().slice(0, 10)).toBe(qs[i - 1].start);
      }
    }
  });

  it('only accepts real quarter starts from the URL', () => {
    expect(quarterStartingOn('2026-10-01', 'calendar')?.end).toBe('2026-12-31');
    expect(quarterStartingOn('2026-11-01', 'calendar')).toBeNull();
    expect(quarterStartingOn('2026-11-01', 'licence_year')?.end).toBe('2027-01-31');
    expect(quarterStartingOn('nonsense', 'calendar')).toBeNull();
    expect(quarterStartingOn(undefined, 'calendar')).toBeNull();
  });
});

const base: Screening = {
  date: '2026-11-04', homeName: 'Seaview House', postcode: 'BN21 3DX', type: 'paid', audience: 24,
  film: { title: 'Singin’ in the Rain', year: 1952, certificate: 'U' },
  studio: { name: 'Warner Bros.', pvsl_participating: true }, format: 'dvd',
  licence: { holder_name: 'Seaview House', licence_number: 'PVSL-48213', type: 'PVSL' },
};

describe('Filmbank return rows', () => {
  it('flags problems that would make the return wrong', () => {
    const rows = returnRows([
      base,
      { ...base, date: '2026-11-11', licence: { ...base.licence!, licence_number: null } },
      { ...base, date: '2026-11-12', studio: { name: 'Indie Co', pvsl_participating: false } },
      { ...base, date: '2026-11-13', studio: null, licence: null },
    ]);
    expect(rows.map((r) => r.issues)).toEqual([[], ['no_licence_number'], ['studio_not_covered'], ['no_licence', 'no_studio']]);
  });

  it('sorts by date, then home, then title', () => {
    const rows = returnRows([
      { ...base, date: '2026-11-05', homeName: 'B' },
      { ...base, date: '2026-11-04', homeName: 'Z', film: { ...base.film, title: 'Beta' } },
      { ...base, date: '2026-11-04', homeName: 'Z', film: { ...base.film, title: 'Alpha' } },
      { ...base, date: '2026-11-04', homeName: 'A' },
    ]);
    expect(rows.map((r) => `${r.date} ${r.homeName} ${r.film.title}`)).toEqual([
      '2026-11-04 A Singin’ in the Rain', '2026-11-04 Z Alpha', '2026-11-04 Z Beta', '2026-11-05 B Singin’ in the Rain',
    ]);
  });

  it('summarises screenings, visits, homes and studios', () => {
    const rows = returnRows([base, { ...base, film: { ...base.film, title: 'Casablanca', year: 1942 } }, { ...base, date: '2026-11-11', homeName: 'The Laurels' }]);
    const s = returnSummary(rows);
    expect(s).toMatchObject({ screenings: 3, visits: 2, homes: 2, titles: 2, withIssues: 0 });
    expect(s.byStudio).toEqual([['Warner Bros.', 3]]);
  });

  it('uses UK dates and the licence holder in the CSV', () => {
    const [r] = returnRows([base]);
    expect(returnRowCells(r)).toEqual([
      '04/11/2026', 'Seaview House', 'BN21 3DX', 'PVSL', 'PVSL-48213', 'Singin’ in the Rain', '1952', 'U',
      'Warner Bros.', 'Yes', 'DVD', '24', 'Paid visit', '',
    ]);
  });
});

describe('CSV', () => {
  it('quotes, escapes, adds a BOM and neutralises formulas', () => {
    const csv = toCsv(['A', 'B'], [['Hello, world', 'Say "hi"'], ['=HYPERLINK("x")', 'plain']]);
    expect(csv.startsWith('﻿')).toBe(true);
    expect(csv).toBe('﻿A,B\r\n"Hello, world","Say ""hi"""\r\n"\'=HYPERLINK(""x"")",plain\r\n');
  });
});

describe('visit-log helpers', () => {
  it('finds the last time each film was shown', () => {
    const m = lastShown([{ film_id: 'a', date: '2026-10-01' }, { film_id: 'a', date: '2026-11-01' }, { film_id: 'b', date: '2026-09-01' }]);
    expect(m.get('a')).toBe('2026-11-01');
    expect(m.get('b')).toBe('2026-09-01');
  });
  it('matches titles loosely', () => {
    expect(matchesFilm('The Sound of Music', 'sound')).toBe(true);
    expect(matchesFilm('The Sound of Music', 'the sou')).toBe(true);
    expect(matchesFilm('Amélie', 'amelie')).toBe(true);
    expect(matchesFilm('Singin’ in the Rain', 'singin in')).toBe(true);
    expect(matchesFilm('Casablanca', 'rain')).toBe(false);
  });
});
