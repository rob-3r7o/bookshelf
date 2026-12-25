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
import type { Catalogue } from '../../src/model/discover/catalogue';
import type { Charts } from '../../src/model/discover/charts';
import type { Trending } from '../../src/model/discover/trending';
import { DATA_DAY, TEST_BOOKS, testCatalogue } from './discover-data';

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
  const book = TEST_BOOKS.find((each) => each.work === work)!;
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

export function engineWith(files: {
  catalogue?: Catalogue | null;
  charts?: Charts;
  trending?: Trending;
  reader?: Reader;
}): LocalEngine {
  const engine = createEngine();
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
