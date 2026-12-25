// The words of the Discover pages that depend on the book: its place in the chart, its year, the
// reason, where a shelf comes from (src/ui/discover-screen/suggestion-text.ts).
import { describe, expect, it } from 'vitest';
import type { ChartFacts, DiscoverBook } from '../../src/logic/discover/contract';
import {
  chartPlaceText,
  countryName,
  factsOf,
  isRising,
  isShelfId,
  lineOf,
  placeText,
  reasonOf,
  shelfName,
  shelfSource,
  yearText,
} from '../../src/ui/discover-screen/suggestion-text';

const chart = (facts: Partial<ChartFacts> = {}): ChartFacts => ({
  id: '9001',
  rank: 2,
  was: null,
  days: null,
  isbn: null,
  publisher: null,
  released: null,
  ...facts,
});
const book = (facts: Partial<DiscoverBook> = {}): DiscoverBook => ({
  key: 'OL1W',
  title: 'The Salt Crown',
  author: 'Mira Holloway',
  year: 2011,
  pages: 420,
  genres: ['fantasy', 'fiction', 'youngadult'],
  cover: null,
  series: { name: 'The Salt Crown', number: 1 },
  work: 'OL1W',
  chart: null,
  own: null,
  reason: null,
  ...facts,
});

describe('the place in the chart', () => {
  it('says how far a book went up or down, and "new" only when that is known', () => {
    expect(placeText(chart({ was: 41 }))).toBe('No. 2 · up 39');
    expect(placeText(chart({ was: 1 }))).toBe('No. 2 · down 1');
    expect(placeText(chart({ was: 2 }))).toBe('No. 2');
    expect(placeText(chart({ days: 3 }))).toBe('No. 2 · new');
    // It has been there for longer than a week, but not a week ago; or nobody knows.
    expect(placeText(chart({ days: 9 }))).toBe('No. 2');
    expect(placeText(chart())).toBe('No. 2');
    expect(placeText(chart({ rank: null }))).toBeNull();
  });

  it('is told with the country and the day on the page of the book', () => {
    expect(chartPlaceText(chart(), 'it', '2026-12-25', 'en-US')).toBe(
      'No. 2 in the Apple Books chart: Italy, December 25, 2026',
    );
    expect(chartPlaceText(chart({ rank: null }), 'it', '2026-12-25', 'en-US')).toBe(
      'In an Apple Books genre chart: Italy, December 25, 2026',
    );
    expect(chartPlaceText(chart(), 'it', null, 'en-US')).toBeNull();
  });

  it('is marked as rising on the shelves of the charts only', () => {
    const rising = book({ chart: chart({ was: 41 }) });
    expect(isRising('charts', rising)).toBe(true);
    expect(isRising('climbing', rising)).toBe(true);
    expect(isRising('new', rising)).toBe(false);
    expect(isRising('charts', book({ chart: chart({ was: 1 }) }))).toBe(false);
  });
});

describe('the line of a small card', () => {
  it('is what its shelf is about', () => {
    const charted = book({ chart: chart({ was: 5, released: '2026-11-10' }) });
    expect(lineOf('charts', charted, 'en-US')).toBe('No. 2 · up 3');
    expect(lineOf('series', charted, 'en-US')).toBe('Book 1 of The Salt Crown');
    expect(lineOf('popular', charted, 'en-US')).toBe('2011');
    // A book that only the chart knows has the year of its e-book among the new ones, nowhere else.
    const only = { ...charted, year: null };
    expect(lineOf('new', only, 'en-US')).toBe('2026');
    expect(lineOf('popular', only, 'en-US')).toBe('');
    // In the chart of a genre only.
    expect(lineOf('charts', book({ chart: chart({ rank: null }) }), 'en-US')).toBe('2011');
  });
});

describe('the facts', () => {
  it('are those that are known, with two genres on a card', () => {
    expect(factsOf(book(), 'en-US')).toEqual(['2011', '420 pages', 'Fantasy, General fiction']);
    expect(factsOf(book({ year: null, pages: null, genres: [] }), 'en-US')).toEqual([]);
    expect(factsOf(book(), 'en-US', 4)[2]).toBe('Fantasy, General fiction, Young adult');
  });

  it('have years before our era as people write them', () => {
    expect(yearText(1965, 'en-US')).toBe('1965');
    expect(yearText(-380, 'en-US')).toBe('380 BC');
    expect(yearText(-1, 'en-US')).toBe('1 BC');
    expect(yearText(-380, 'de-DE')).toBe('380 v. Chr.');
  });
});

describe('where a shelf comes from', () => {
  const dates = { catalogue: '2026-12-01', charts: '2026-12-24', trending: '2026-12-25' };
  it('has the country and the day for the charts, the day for what is popular now', () => {
    expect(shelfSource('charts', 'gb', dates, 'en-US')).toEqual([
      'Apple Books',
      'United Kingdom',
      'December 24, 2026',
    ]);
    expect(shelfSource('climbing', 'gb', dates, 'en-US')).toHaveLength(3);
    expect(shelfSource('trending', 'gb', dates, 'en-US')).toEqual([
      'Looked up on Open Library',
      'December 25, 2026',
    ]);
    expect(shelfSource('foryou', 'gb', dates, 'en-US')).toEqual(['From your books and ratings']);
    expect(shelfSource('charts', 'gb', { ...dates, charts: null }, 'en-US')).toHaveLength(2);
  });

  it('names countries in the language of the app', () => {
    expect(countryName('de', 'it-IT')).toBe('Germania');
    expect(countryName('de', 'not a language')).toBe('DE');
  });
});

describe('the names', () => {
  it('do not speak of a taste that nobody knows', () => {
    expect(shelfName('foryou')).toBe('For you');
    expect(shelfName('foryou', true)).toBe('Good ones to start with');
    expect(shelfName('new', true)).toBe('New books');
    expect(shelfName('charts', true)).toBe('Bestsellers');
  });

  it('are only for shelves that exist', () => {
    expect(isShelfId('foryou')).toBe(true);
    expect(isShelfId('toString')).toBe(false);
    expect(isShelfId(undefined)).toBe(false);
  });
});

it('a reason has the place of the name in it', () => {
  expect(reasonOf({ kind: 'because', id: 1, title: 'Dune', how: 'reading' })).toEqual({
    text: 'Because you are reading {}',
    about: 'Dune',
  });
  expect(reasonOf({ kind: 'series', name: 'Dune', number: 2 })).toEqual({
    text: 'Book 2 of {}',
    about: 'Dune',
  });
  expect(reasonOf({ kind: 'genre', genre: 'scifi' }).about).toBe('Science fiction');
  expect(reasonOf({ kind: 'popular' }).about).toBeNull();
});
