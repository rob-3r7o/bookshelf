// The engine of Discover (plans/phase-10.md contract 6): it reads the files of the data site and
// the library, and says what to show. Pure: no page, no clock, no chance, so the same questions on
// the same day have the same answers. It runs in a worker (discover-worker.ts), or directly in
// tests and in scripts/discover/evaluate.ts. No Dart counterpart.
//
// Node runs these files as they are, so they import each other with `.ts` and take only types from
// the rest of the app, apart from the lists of a book.
import { parseCatalogue } from '../../model/discover/catalogue.ts';
import { parseCharts, type Charts } from '../../model/discover/charts.ts';
import { parseTrending, type Trending } from '../../model/discover/trending.ts';
import type {
  Basis,
  BookPage,
  DataDates,
  DataFile,
  DiscoverFilters,
  Feed,
  Reader,
  Shelf,
  ShelfId,
} from './contract.ts';
import { indexCatalogue, joinBooks, NO_CATALOGUE, type Books } from './engine/books.ts';
import type { Choice } from './engine/choose.ts';
import { describe } from './engine/describe.ts';
import { HIDDEN, OWN, readLibrary, TRASHED } from './engine/library.ts';
import { followSeries } from './engine/series.ts';
import { groundsFor, shelfOf, type World } from './engine/shelves.ts';
import { favouriteGenres, tasteOf } from './engine/taste.ts';
import { TUNING, type Tuning } from './engine/tuning.ts';

export interface LocalEngine {
  /** False when the content is not valid: what there was before stays. */
  load(file: DataFile, bytes: ArrayBuffer | Uint8Array<ArrayBuffer>): boolean;
  /** Until the chart of another country is there, none is better than that of the old one. */
  forgetCharts(): void;
  setReader(reader: Reader): void;
  dates(): DataDates;
  feed(filters: DiscoverFilters, perShelf: number): Feed;
  shelf(id: ShelfId, filters: DiscoverFilters, limit: number): Shelf;
  book(key: string): BookPage | null;
  basis(): Basis;
}

/** In the order of the page. */
const SHELVES: readonly ShelfId[] = [
  'foryou',
  'series',
  'later',
  'climbing',
  'authors',
  'new',
  'charts',
  'trending',
  'popular',
];
/** Shown whole, whatever the shelves above them have: a chart with holes is none. */
const WHOLE: readonly ShelfId[] = ['series', 'later', 'climbing', 'charts'];

const NOBODY: Reader = {
  books: [],
  trashed: [],
  hidden: [],
  language: 'en',
  today: '2000-01-01',
};

const SIMILAR = 24;
const STRONGEST = 10;

export function createEngine(tuning: Tuning = TUNING): LocalEngine {
  let index = indexCatalogue(NO_CATALOGUE, tuning.back);
  let charts: Charts | null = null;
  let trending: Trending | null = null;
  let reader = NOBODY;
  let books: Books | null = null;
  let world: World | null = null;
  /** The shelves worked out for these filters: the pages of a shelf ask for more and more of it. */
  let shelves = { filters: '', made: new Map<ShelfId, Choice[]>() };

  const worldNow = (): World => {
    if (world === null) {
      books ??= joinBooks(index, charts);
      const library = readLibrary(books, reader, tuning);
      const series = followSeries(books, library);
      world = { books, library, series, taste: tasteOf(books, library, tuning), trending };
      shelves = { filters: '', made: new Map() };
    }
    return world;
  };
  const choicesOf = (id: ShelfId, filters: DiscoverFilters): Choice[] => {
    const now = worldNow();
    const key = JSON.stringify(filters);
    if (shelves.filters !== key) shelves = { filters: key, made: new Map() };
    let choices = shelves.made.get(id);
    if (choices === undefined) shelves.made.set(id, (choices = shelfOf(now, id, filters)));
    return choices;
  };
  const show = (choices: readonly Choice[]) =>
    choices.map((choice) => describe(worldNow(), choice));

  return {
    load(file, bytes) {
      let text: string;
      try {
        text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
      } catch {
        return false;
      }
      if (file.kind === 'catalogue') {
        const catalogue = parseCatalogue(text);
        if (catalogue === null) return false;
        index = indexCatalogue(catalogue, tuning.back);
      } else if (file.kind === 'charts') {
        const read = parseCharts(text);
        if (read === null || read.country !== file.country) return false;
        charts = read;
      } else {
        const read = parseTrending(text);
        if (read === null) return false;
        trending = read;
      }
      world = null;
      if (file.kind !== 'trending') books = null;
      return true;
    },
    forgetCharts() {
      charts = null;
      books = world = null;
    },
    setReader(next) {
      reader = next;
      world = null;
    },
    dates: () => ({
      catalogue: index.data.made || null,
      charts: charts?.updated ?? null,
      trending: trending?.updated ?? null,
    }),
    shelf(id, filters, limit) {
      const choices = choicesOf(id, filters);
      return { id, books: show(choices.slice(0, limit)), total: choices.length };
    },
    // A book is shown once: on the first of the shelves that have it. Only the reader's own
    // shelves and those of the charts are complete.
    feed(filters, perShelf) {
      const shown = new Set<number>();
      const feed: Shelf[] = [];
      for (const id of SHELVES) {
        const choices = choicesOf(id, filters);
        const free = WHOLE.includes(id) ? choices : choices.filter((each) => !shown.has(each.id));
        const visible = free.slice(0, perShelf);
        if (visible.length === 0) continue;
        for (const each of visible) shown.add(each.id);
        feed.push({ id, books: show(visible), total: choices.length });
      }
      return { shelves: feed };
    },
    book(key) {
      const now = worldNow();
      const own = /^own-(\d+)$/.exec(key);
      if (own !== null) {
        const id = Number(own[1]);
        if (!now.library.reader.books.some((book) => book.id === id)) return null;
        return { book: describe(now, { id: -1 - id, reason: null }), similar: [] };
      }
      const id = now.books.byKey(key);
      if (id < 0) return null;
      const reason = now.library.taken[id] === 0 ? (groundsFor(now, id)[0]?.reason ?? null) : null;
      return {
        book: describe(now, { id, reason }),
        similar: show(similarTo(now, id).map((each) => ({ id: each, reason: null }))),
      };
    },
    basis() {
      const { library, taste } = worldNow();
      const known = reader.books.filter(
        ({ id }) => library.numbers.get(id)!.length > 0 || library.sets.has(id),
      );
      const strongest = library.signs
        .filter(({ own, value }) => own !== null && value > 0)
        .sort((a, b) => b.value - a.value || a.id - b.id)
        .slice(0, STRONGEST)
        .map(({ own }) => ({ id: own!.id, title: own!.title }));
      return {
        books: reader.books.length,
        known: known.length,
        strongest,
        genres: favouriteGenres(taste).slice(0, 5),
      };
    },
  };
}

/**
 * What the readers of a book also liked: more of the same series or author comes last. For a book
 * that only the chart has, what the readers of its author's other books liked.
 */
function similarTo({ books, library }: World, id: number): number[] {
  const { links, seriesOf } = books.index;
  const authors = books.authorsAt(id);
  const isBy = (other: number) => books.authorsAt(other).some((author) => authors.includes(author));
  const from: number[] = [];
  if (id < books.known) from.push(id);
  else
    for (let other = 0; other < books.known && from.length < 5; other++)
      if (isBy(other)) from.push(other);
  const strength = new Map<number, number>();
  for (const each of from) {
    // The author's most read books are similar themselves when the book is unknown.
    if (each !== id) strength.set(each, (strength.get(each) ?? 0) + 1);
    for (let slot = links.start[each]!; slot < links.start[each + 1]!; slot++) {
      const other = links.to[slot]!;
      strength.set(other, (strength.get(other) ?? 0) + links.there[slot]!);
    }
  }
  const isSame = (other: number) =>
    (id < books.known && seriesOf[other]! >= 0 && seriesOf[other] === seriesOf[id]) || isBy(other);
  const isRefused = (other: number) =>
    (library.taken[other]! & (HIDDEN | TRASHED)) !== 0 && (library.taken[other]! & OWN) === 0;
  return [...strength.keys()]
    .filter((other) => other !== id && !isRefused(other))
    .map((other) => ({ other, same: isSame(other), strength: strength.get(other)! }))
    .sort((a, b) => Number(a.same) - Number(b.same) || b.strength - a.strength || a.other - b.other)
    .slice(0, SIMILAR)
    .map(({ other }) => other);
}
