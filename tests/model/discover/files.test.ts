import { describe, expect, it } from 'vitest';
import {
  isCatalogue,
  MAX_LIKE,
  parseCatalogue,
  type Catalogue,
} from '../../../src/model/discover/catalogue';
import {
  appleBookUrl,
  appleCoverUrl,
  genresWithChart,
  isCoverPath,
  isDay,
  parseCharts,
  type Charts,
} from '../../../src/model/discover/charts';
import {
  CHART_COUNTRIES,
  chartCountryFor,
  GENRE_CHART_COUNTRIES,
  isChartCountry,
} from '../../../src/model/discover/countries';
import {
  GENRES,
  genreMask,
  genresOf,
  isGenre,
  isGenreMask,
} from '../../../src/model/discover/genres';
import { parseTrending } from '../../../src/model/discover/trending';
import { testCatalogue, testCharts, testTrending } from '../../helpers/discover-data';

describe('genres', () => {
  it('are the bits of a number and back', () => {
    for (const genre of GENRES) expect(genresOf(genreMask([genre]))).toEqual([genre]);
    expect(genresOf(genreMask(['crime', 'fantasy']))).toEqual(['fantasy', 'crime']);
    expect(genresOf(genreMask(GENRES))).toEqual(GENRES);
    expect(genresOf(0)).toEqual([]);
  });

  // The files on the site use these places: a genre may only be added at the end.
  it('keep their places', () => {
    expect(genreMask(['fantasy'])).toBe(1);
    expect(genreMask(['leisure'])).toBe(2 ** 20);
    expect(GENRES).toHaveLength(21);
  });

  it('are recognised', () => {
    expect(isGenre('poetry')).toBe(true);
    expect(isGenre('toString')).toBe(false);
    expect([0, 1, 2 ** 21 - 1].every(isGenreMask)).toBe(true);
    expect([-1, 1.5, 2 ** 21, '1', null].some(isGenreMask)).toBe(false);
  });
});

describe('countries', () => {
  it('are in order, and those with charts of genres are among them', () => {
    expect([...CHART_COUNTRIES].sort()).toEqual(CHART_COUNTRIES);
    expect(GENRE_CHART_COUNTRIES.every(isChartCountry)).toBe(true);
    expect(isChartCountry('constructor')).toBe(false);
  });

  it.each([
    [['it-IT', 'en'], 'it'],
    [['it'], 'it'],
    [['de-AT'], 'at'],
    [['en-GB'], 'gb'],
    [['en'], 'us'],
    [['pt'], 'pt'],
    [['pt-BR'], 'br'],
    [['zh-Hant-TW', 'fr-CA'], 'ca'],
    // Apple has no chart for India: where English is most at home.
    [['en-IN'], 'us'],
    [['hr', 'sl'], 'si'],
    [['ko'], 'us'],
    [[], 'us'],
  ])('%j begins with %s', (languages, country) => expect(chartCountryFor(languages)).toBe(country));
});

/** The file with one change, as text. */
const changed = <T>(file: T, change: (file: T) => void): string => {
  const copy = structuredClone(file);
  change(copy);
  return JSON.stringify(copy);
};

describe('charts', () => {
  it('are read as they were written', () => {
    for (const country of ['it', 'us'] as const)
      expect(parseCharts(JSON.stringify(testCharts(country)))).toEqual(testCharts(country));
    expect(genresWithChart(testCharts())).toEqual(['fantasy', 'crime', 'leisure']);
  });

  it.each<[string, (charts: Charts) => void]>([
    ['another format', (c) => Object.assign(c, { format: 2 })],
    ['a country without charts', (c) => Object.assign(c, { country: 'xx' })],
    ['a date that is none', (c) => (c.updated = '2026-13-01')],
    ['a book without a title', (c) => (c.books[0]!.title = '')],
    ['a number that is not one of Apple', (c) => (c.books[0]!.id = '../1')],
    ['a cover elsewhere', (c) => (c.books[0]!.cover = 'https://example.com/a/b/c.jpg')],
    ['a place out of the list', (c) => c.charts.all.push(7)],
    ['the same place twice', (c) => c.climbing.push(1)],
    ['an unknown genre', (c) => Object.assign(c.charts, { cooking: [1] })],
    ['no chart', (c) => Object.assign(c, { charts: {} })],
  ])('with %s are refused', (_, change) =>
    expect(parseCharts(changed(testCharts(), change))).toBeNull(),
  );

  it('that are not JSON are refused', () => {
    for (const text of ['', '<!doctype html>', 'null', '[]', '3'])
      expect(parseCharts(text)).toBeNull();
  });

  it('lead to Apple', () => {
    const path = 'Publication211/v4/bc/49/3f/bc493f9f-11bc-bd2a-86b8-fc0de7a6435a/978.jpg';
    expect(isCoverPath(path)).toBe(true);
    expect(isCoverPath('Publication/66/2e/6b/mzi.hyyzuovx.jpg')).toBe(true);
    expect(isCoverPath('Publication/../../x/y.jpg')).toBe(false);
    expect(appleCoverUrl(path, 200, 300)).toBe(
      `https://is1-ssl.mzstatic.com/image/thumb/${path}/200x300bb.jpg`,
    );
    expect(appleBookUrl('it', '6810551343')).toBe('https://books.apple.com/it/book/id6810551343');
  });

  it('have days that exist', () => {
    expect(['2026-12-25', '2024-02-29'].every(isDay)).toBe(true);
    expect(['2026-1-1', '2026-00-10', '2026-02-32', '', null].some(isDay)).toBe(false);
  });
});

describe('the trending list', () => {
  it('is read as it was written, or refused', () => {
    expect(parseTrending(JSON.stringify(testTrending()))).toEqual(testTrending());
    for (const works of [[0], ['OL1W'], [1.5], 'none'])
      expect(parseTrending(JSON.stringify({ ...testTrending(), works }))).toBeNull();
    for (const text of ['', 'null', '{}']) expect(parseTrending(text)).toBeNull();
  });
});

describe('the catalogue', () => {
  it('is read as it was written', () => {
    expect(parseCatalogue(JSON.stringify(testCatalogue()))).toEqual(testCatalogue());
    expect(isCatalogue(testCatalogue())).toBe(true);
    // With two names of one author, and without.
    expect(testCatalogue().pen).toBeUndefined();
    const withPen = { ...testCatalogue(), pen: [[0, 1]] };
    expect(parseCatalogue(JSON.stringify(withPen))).toEqual(withPen);
  });

  it.each<[string, (catalogue: Catalogue) => void]>([
    ['another format', (c) => Object.assign(c, { format: 2 })],
    ['no books', (c) => (c.work = [])],
    ['the same work twice', (c) => (c.work[1] = c.work[0]!)],
    ['a list that is too short', (c) => c.pages.pop()],
    ['a book without a title', (c) => (c.title[3] = '')],
    ['an author who is not in the list', (c) => (c.author[0] = 99)],
    ['a list of one author', (c) => (c.author[0] = [1])],
    ['a pen name that is not in the list', (c) => (c.pen = [[99, 0]])],
    ['a pen name of nobody in the list', (c) => (c.pen = [[0, -1]])],
    ['a pen name that is the main name', (c) => (c.pen = [[1, 1]])],
    ['a pen name alone', (c) => Object.assign(c, { pen: [[1]] })],
    ['pen names that are no list', (c) => Object.assign(c, { pen: {} })],
    ['a year that is none', (c) => (c.year[0] = 1999.5)],
    ['more than 99 readers', (c) => (c.readers[0] = 100)],
    ['a book that likes itself', (c) => (c.like[1]![0] = 1)],
    ['a book liked that is not there', (c) => (c.like[1]![0] = 99)],
    ['strengths for other books', (c) => (c.weight[1] += 'z')],
    [
      'strengths that are none',
      (c) => (c.weight[1] = c.weight[1]!.toUpperCase().replace(/./, 'A')),
    ],
    [
      'too many liked books',
      (c) => {
        c.like[0] = Array.from({ length: MAX_LIKE + 1 }, () => 1);
        c.weight[0] = '1'.repeat(MAX_LIKE + 1);
      },
    ],
    ['a series that is not there', (c) => (c.inSeries[0]![1] = 99)],
    ['titles in a language it does not have', (c) => Object.assign(c.titles, { xx: {} })],
    ['a title for no book', (c) => (c.titles.it![99] = 'x')],
    ['another name for no book', (c) => c.also.push([99, 'x'])],
  ])('with %s is refused', (_, change) =>
    expect(parseCatalogue(changed(testCatalogue(), change))).toBeNull(),
  );
});
