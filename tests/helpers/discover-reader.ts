// Made-up readers and an engine with the made-up files, for the tests of Discover.
import { BookStatus } from '../../src/core/constants/enums/book-status';
import type {
  DataFile,
  DiscoverBook,
  DiscoverFilters,
  OwnBook,
  Reader,
} from '../../src/logic/discover/contract';
import { createEngine, type LocalEngine } from '../../src/logic/discover/engine';
import { TUNING, type Tuning } from '../../src/logic/discover/engine/tuning';
import type { Catalogue } from '../../src/model/discover/catalogue';
import type { Charts } from '../../src/model/discover/charts';
import type { Trending } from '../../src/model/discover/trending';
import { catalogueOf, DATA_DAY, TEST_BOOKS, testCatalogue, type BookSpec } from './discover-data';

export const ALL: DiscoverFilters = { genres: [], length: null, years: null, newAuthors: false };

export const bytesOf = (file: unknown): Uint8Array<ArrayBuffer> =>
  new TextEncoder().encode(typeof file === 'string' ? file : JSON.stringify(file));

let nextId = 1;
/** A book of the library: finished and not rated, unless `changes` says something else. */
export const ownBook = (
  title: string,
  author: string,
  changes: Partial<OwnBook> = {},
): OwnBook => ({
  id: nextId++,
  title,
  author,
  olid: null,
  status: BookStatus.read,
  rating: null,
  favourite: false,
  pages: null,
  year: null,
  series: null,
  seriesNumber: null,
  finished: null,
  ...changes,
});

/** The made-up book of this work, as a book of the library. */
export function ownWork(work: number, changes: Partial<OwnBook> = {}): OwnBook {
  const book = [...TEST_BOOKS, ...MANY_BOOKS].find((each) => each.work === work)!;
  const author = Array.isArray(book.author) ? book.author.join(', ') : book.author;
  return ownBook(book.title, author, changes);
}

export const readerWith = (books: OwnBook[], changes: Partial<Reader> = {}): Reader => ({
  books,
  trashed: [],
  hidden: [],
  language: 'en-US',
  today: DATA_DAY,
  ...changes,
});

const TASTES = ['fantasy', 'crime', 'romance', 'science', 'history', 'comics'] as const;
const mix = (first: string, second: string, i: number) => {
  const [one, two] = [first.split(' '), second.split(' ')];
  return one[i % one.length]! + two[Math.floor(i / one.length) % two.length]!;
};
const surname = (i: number) =>
  mix(
    'Bar Cor Del Fen Gar Hol Jen Kar Lam Mor',
    'wick stone field mere by low den ford ham shaw',
    i,
  );
const titleOf = (i: number) =>
  `${mix('Am Bel Cin Dor El Far Gil Hes Il Jun', 'ber lora dera ren isia thorn vane wick', i)} ${mix('Bri Cro For Gar Har', 'dge wn est den bour', Math.floor(i / 80))}`;

/**
 * A larger catalogue: 480 books of six tastes that share nothing. In each taste 20 authors have
 * written four books, every fifth of them as a series, and the readers of a book also liked the
 * twelve after it. Work numbers begin with the taste: 1001 to 1080 are fantasy. The books of the
 * tastes take turns in how much they are read.
 */
export const MANY_BOOKS: readonly BookSpec[] = TASTES.flatMap((genre, taste) =>
  Array.from({ length: 80 }, (_, i): BookSpec => {
    // The books of an author are 20 apart.
    const author = i % 20;
    const number = Math.floor(i / 20) + 1;
    return {
      work: 1000 * (taste + 1) + i + 1,
      title: titleOf(80 * taste + i),
      author: `${['Ada', 'Ben', 'Cleo', 'Dan', 'Eva', 'Finn'][taste]!} ${surname(20 * taste + author)}`,
      year: 1960 + ((i * 7) % 66),
      pages: 120 + ((i * 37) % 600),
      cover: 1,
      genres: [genre],
      readers: 95 - i,
      like: Array.from({ length: 12 }, (_, k) => [
        1000 * (taste + 1) + ((i + k + 1) % 80) + 1,
        33 - 2 * k,
      ]),
      ...(author % 5 === 0 ? { series: [`${surname(20 * taste + author)} Cycle`, number] } : {}),
    };
  }),
);
export const manyBooks = (): Catalogue => catalogueOf(MANY_BOOKS);

/** Without what changes from day to day, so that a small difference shows. */
export const STEADY: Tuning = { ...TUNING, daily: 0 };

export function engineWith(files: {
  catalogue?: Catalogue | null;
  charts?: Charts;
  trending?: Trending;
  reader?: Reader;
  tuning?: Tuning;
}): LocalEngine {
  const engine = createEngine(files.tuning);
  const { catalogue = testCatalogue(), charts, trending, reader } = files;
  const load = (file: DataFile, content: unknown) => {
    if (!engine.load(file, bytesOf(content))) throw new Error(`${file.kind} was refused`);
  };
  if (catalogue !== null) load({ kind: 'catalogue' }, catalogue);
  if (charts) load({ kind: 'charts', country: charts.country }, charts);
  if (trending) load({ kind: 'trending' }, trending);
  if (reader) engine.setReader(reader);
  return engine;
}

export const titles = (books: readonly DiscoverBook[]): string[] => books.map(({ title }) => title);
/** The numbers of the works, 0 for a book that is none. */
export const works = (books: readonly DiscoverBook[]): number[] =>
  books.map(({ work }) => Number(work?.slice(2, -1) ?? 0));

/** Cache Storage in memory, as far as the data files use it. */
export function memoryCaches(): Pick<CacheStorage, 'open'> & { isFull: boolean } {
  const all = new Map<string, Map<string, Uint8Array<ArrayBuffer>>>();
  const caches = {
    isFull: false,
    open(name: string) {
      if (!all.has(name)) all.set(name, new Map());
      const files = all.get(name)!;
      const cache = {
        match: (url: string) =>
          Promise.resolve(files.has(url) ? new Response(files.get(url)) : undefined),
        async put(url: string, response: Response) {
          if (caches.isFull) throw new DOMException('Full', 'QuotaExceededError');
          files.set(url, new Uint8Array(await response.arrayBuffer()));
        },
        delete: (url: string) => Promise.resolve(files.delete(url)),
        keys: () => Promise.resolve([...files.keys()].map((url) => new Request(url))),
      };
      return Promise.resolve(cache as unknown as Cache);
    },
  };
  return caches;
}
