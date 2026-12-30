// Made-up data for the tests of Discover, in the format of the real files (src/model/discover).
// The unit tests and the browser tests use the same.
import { WEIGHTS, type Catalogue, type TitleLanguage } from '../../src/model/discover/catalogue';
import type { ChartBook, Charts } from '../../src/model/discover/charts';
import type { ChartRegion } from '../../src/model/discover/countries';
import { genreMask, type Genre } from '../../src/model/discover/genres';
import type { Trending } from '../../src/model/discover/trending';

export const DATA_DAY = '2026-12-25';

export interface BookSpec {
  /** Number of the Open Library work; `like` refers to it. */
  work: number;
  title: string;
  author: string | string[];
  year?: number;
  pages?: number;
  cover?: number;
  genres?: Genre[];
  readers?: number;
  /** [work, strength from 0 to 35], the strongest first. */
  like?: [number, number][];
  series?: [string, number];
  titles?: Partial<Record<TitleLanguage, string>>;
  also?: string[];
}

/** A catalogue of these books; the most read come first, as in the real file. */
export function catalogueOf(specs: readonly BookSpec[]): Catalogue {
  const books = [...specs].sort((a, b) => (b.readers ?? 0) - (a.readers ?? 0));
  const place = new Map(books.map(({ work }, at) => [work, at]));
  const authors: string[] = [];
  const series: string[] = [];
  const indexIn = (list: string[], name: string) => {
    if (!list.includes(name)) list.push(name);
    return list.indexOf(name);
  };
  const catalogue: Catalogue = {
    format: 1,
    made: DATA_DAY,
    authors,
    series,
    work: books.map((b) => b.work),
    title: books.map((b) => b.title),
    author: books.map(({ author }) =>
      Array.isArray(author)
        ? author.map((name) => indexIn(authors, name))
        : indexIn(authors, author),
    ),
    year: books.map((b) => b.year ?? 0),
    pages: books.map((b) => b.pages ?? 0),
    cover: books.map((b) => b.cover ?? 0),
    genre: books.map((b) => genreMask(b.genres ?? [])),
    readers: books.map((b) => b.readers ?? 0),
    like: books.map((b) => (b.like ?? []).map(([work]) => place.get(work)!)),
    weight: books.map((b) => (b.like ?? []).map(([, strength]) => WEIGHTS[strength]).join('')),
    inSeries: books.flatMap((b, at) =>
      b.series ? [[at, indexIn(series, b.series[0]), b.series[1]] as [number, number, number]] : [],
    ),
    titles: {},
    also: books.flatMap((b, at) => (b.also ?? []).map((title) => [at, title] as [number, string])),
  };
  books.forEach((b, at) => {
    for (const [language, title] of Object.entries(b.titles ?? {}))
      (catalogue.titles[language as TitleLanguage] ??= {})[at] = title;
  });
  return catalogue;
}

/**
 * Three tastes that hardly overlap: a fantasy series and what its readers like, crime, and science.
 * Works 1 to 9 are fantasy, 11 to 19 crime, 21 to 29 science, 31 to 39 others.
 */
export const TEST_BOOKS: readonly BookSpec[] = [
  {
    work: 1,
    title: 'The Salt Crown',
    author: 'Mira Holloway',
    year: 2011,
    pages: 420,
    cover: 101,
    genres: ['fantasy'],
    readers: 95,
    series: ['The Salt Crown', 1],
    like: [
      [2, 35],
      [4, 30],
      [5, 22],
      [6, 12],
    ],
    titles: { it: 'La corona di sale', de: 'Die Salzkrone' },
  },
  {
    work: 2,
    title: 'The Glass Harbour',
    author: 'Mira Holloway',
    year: 2013,
    pages: 510,
    cover: 102,
    genres: ['fantasy'],
    readers: 88,
    series: ['The Salt Crown', 2],
    like: [
      [1, 35],
      [3, 33],
      [4, 20],
    ],
    titles: { it: 'Il porto di vetro' },
  },
  {
    work: 3,
    title: 'The Last Lantern',
    author: 'Mira Holloway',
    year: 2016,
    pages: 640,
    cover: 103,
    genres: ['fantasy'],
    readers: 80,
    series: ['The Salt Crown', 3],
    like: [
      [2, 34],
      [1, 30],
    ],
  },
  {
    work: 4,
    title: 'Thornwood',
    author: 'Edwin Marsh',
    year: 2019,
    pages: 380,
    cover: 104,
    genres: ['fantasy', 'youngadult'],
    readers: 76,
    like: [
      [1, 30],
      [5, 25],
    ],
  },
  {
    work: 5,
    title: 'A Map of Quiet Rivers',
    author: 'Sofia Lindqvist',
    year: 2024,
    pages: 300,
    cover: 105,
    genres: ['fantasy', 'fiction'],
    readers: 61,
    like: [
      [1, 22],
      [4, 25],
    ],
    titles: { it: 'Una mappa di fiumi silenziosi' },
  },
  {
    work: 6,
    title: 'The Beekeeper’s Winter',
    author: 'Tomas Okafor',
    year: 2026,
    pages: 210,
    genres: ['fantasy', 'historical'],
    readers: 40,
    like: [
      [1, 12],
      [21, 6],
    ],
  },
  {
    work: 11,
    title: 'Murder at Pier Nine',
    author: 'Clara Voss',
    year: 1934,
    pages: 240,
    cover: 111,
    genres: ['crime', 'classics'],
    readers: 90,
    series: ['Inspector Lund', 1],
    like: [
      [12, 34],
      [13, 28],
      [14, 20],
    ],
    titles: { it: 'Delitto al molo nove' },
    also: ['The Pier Nine Mystery'],
  },
  {
    work: 12,
    title: 'The Silent Ferry',
    author: 'Clara Voss',
    year: 1936,
    pages: 260,
    cover: 112,
    genres: ['crime', 'classics'],
    readers: 70,
    series: ['Inspector Lund', 2],
    like: [
      [11, 34],
      [13, 20],
    ],
  },
  {
    work: 13,
    title: 'Cold Ledger',
    author: 'Nadia Brandt',
    year: 2021,
    pages: 350,
    cover: 113,
    genres: ['crime'],
    readers: 66,
    like: [
      [11, 28],
      [14, 26],
    ],
  },
  {
    work: 14,
    title: 'The Ninth Witness',
    author: ['Nadia Brandt', 'Paul Rey'],
    year: 2025,
    pages: 330,
    cover: 114,
    genres: ['crime'],
    readers: 50,
    like: [
      [13, 26],
      [11, 20],
    ],
  },
  {
    work: 21,
    title: 'How Stars Are Counted',
    author: 'Ines Duarte',
    year: 2008,
    pages: 280,
    cover: 121,
    genres: ['science'],
    readers: 72,
    like: [
      [22, 30],
      [23, 18],
    ],
  },
  {
    work: 22,
    title: 'The Patient Ocean',
    author: 'Ines Duarte',
    year: 2017,
    pages: 320,
    cover: 122,
    genres: ['science', 'history'],
    readers: 58,
    like: [
      [21, 30],
      [23, 24],
    ],
  },
  {
    work: 23,
    title: 'Small Machines',
    author: 'Leo Farkas',
    year: 2025,
    pages: 190,
    cover: 123,
    genres: ['science', 'business'],
    readers: 45,
    like: [
      [22, 24],
      [21, 18],
    ],
  },
  {
    work: 31,
    title: 'Everyone’s Summer',
    author: 'Ada Bellamy',
    year: 1925,
    pages: 180,
    cover: 131,
    genres: ['classics', 'fiction'],
    readers: 99,
  },
  {
    // Next to nothing is known about it, as about many old books.
    work: 32,
    title: 'Untitled Fragments',
    author: 'Anonymous',
    readers: 5,
  },
];

export const testCatalogue = (): Catalogue => catalogueOf(TEST_BOOKS);

const chartBook = (id: number, title: string, author: string, more: Partial<ChartBook> = {}) => ({
  id: String(id),
  title,
  author,
  genre: genreMask(['fiction']),
  cover: `Publication/v4/aa/bb/cc/${id}/cover.jpg`,
  publisher: 'Example House',
  released: '2026-11-10',
  ...more,
});

/** Six books in the chart, two of them in the catalogue, one more only in the chart of crime. */
/** That of the world has the same books, all from the French shop. */
export function testCharts(country: ChartRegion = 'it'): Charts {
  const crime = genreMask(['crime']);
  return {
    format: 1,
    country,
    updated: DATA_DAY,
    known: 7,
    books: [
      chartBook(9001, 'The Long Table', 'Rosa Vidal', { rank: 1, was: 1, days: 14 }),
      chartBook(9002, 'Night Train North', 'Per Aalto', {
        rank: 2,
        was: 41,
        days: 9,
        genre: crime,
      }),
      chartBook(9003, 'The Ninth Witness', 'Nadia Brandt & Paul Rey', {
        rank: 3,
        was: 5,
        days: 12,
        genre: crime,
        work: 14,
        isbn: '9780000000019',
      }),
      chartBook(9004, 'Paper Boats', 'Lucia Ferri', { rank: 4, days: 1 }),
      chartBook(9005, 'The Salt Crown', 'Mira Holloway', {
        rank: 5,
        was: 60,
        days: 14,
        genre: genreMask(['fantasy']),
        work: 1,
      }),
      chartBook(9006, 'One Pan, Every Day', 'Hugo Laurent', {
        rank: 6,
        was: 4,
        days: 14,
        genre: genreMask(['leisure']),
      }),
      chartBook(9007, 'A Quiet Alibi', 'Greta Sand', { genre: crime }),
    ].map((book) => (country === 'world' ? { ...book, store: 'fr' as const } : book)),
    charts: { all: [0, 1, 2, 3, 4, 5], crime: [1, 2, 6], fantasy: [4], leisure: [5] },
    climbing: [1, 4, 3],
  };
}

export const testTrending = (): Trending => ({
  format: 1,
  updated: DATA_DAY,
  works: [31, 5, 21, 13, 77777],
});
