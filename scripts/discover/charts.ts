// Makes the file of a country (src/model/discover/charts.ts) from Apple's feeds and the days before.
// Pure: collect.ts fetches and writes.
import { CHARTS_FORMAT, type ChartBook, type Charts } from '../../src/model/discover/charts.ts';
import type { ChartCountry } from '../../src/model/discover/countries.ts';
import { GENRES, genreMask, type Genre } from '../../src/model/discover/genres.ts';
import { similarAuthors, titleKey } from '../../src/model/discover/text-key.ts';
import { isFake, type FeedBook } from './apple-feed.ts';
import {
  GENRE_SOURCES,
  genresOfApple,
  isErotica,
  SCIFI_OR_FANTASY,
  type GenreSource,
} from './apple-genres.ts';
import { movementOf, type ChartDays } from './history.ts';
import { withoutAdvertising } from './shop-title.ts';

/** Books kept of the chart of all books, and of each genre's. */
export const ALL_BOOKS = 100;
export const GENRE_BOOKS = 30;

export interface CountryFeeds {
  /** The chart of all books. */
  all: readonly FeedBook[];
  /** Those of genres, by Apple's number; without those that could not be had. */
  genres: ReadonlyMap<string, readonly FeedBook[]>;
}

export interface CountryCharts {
  charts: Charts;
  /** Today's chart of all books, for the history. */
  history: string[];
  /** Genres of ours without a chart, though there were feeds: what came was of other genres. */
  notOfGenre: Genre[];
}

/** Every book once: another edition with the same title and author is the same book. */
function collection() {
  const books: FeedBook[] = [];
  const genres: number[] = [];
  const editions: string[][] = [];
  const byId = new Map<string, number>();
  const byTitle = new Map<string, number[]>();
  return {
    books,
    /** The genres of each book, as a mask. */
    genres,
    /** Apple's numbers of each book. */
    editions,
    /** The place of the book in `books`: a new one if it is not there yet. */
    add(book: FeedBook): number {
      const key = titleKey(book.title);
      const sameTitle = byTitle.get(key) ?? [];
      const at =
        byId.get(book.id) ??
        (key === ''
          ? undefined
          : sameTitle.find((other) => similarAuthors(books[other]!.author, book.author))) ??
        books.length;
      if (at === books.length) {
        books.push(book);
        genres.push(0);
        editions.push([]);
        byTitle.set(key, [...sameTitle, at]);
      }
      if (!byId.has(book.id)) {
        byId.set(book.id, at);
        editions[at]!.push(book.id);
      }
      if (book.genre !== SCIFI_OR_FANTASY) genres[at]! |= maskOf(book.genre);
      return at;
    },
  };
}

const maskOf = (appleGenre: string): number => genreMask(genresOfApple(appleGenre) ?? []);

/** Without what the app does not offer. */
const offered = (feed: readonly FeedBook[]): FeedBook[] =>
  feed.filter((book) => !isErotica(book.genre, book.title) && !isFake(book));

/**
 * The books of `feed` that are of the genre; null when most are not. Apple does not say when it
 * does not know a genre: it answers with the chart of all books.
 */
function ofGenre(
  feed: readonly FeedBook[],
  genre: Genre,
  above: readonly string[] = [],
): FeedBook[] | null {
  const known = (book: FeedBook) => {
    const genres = genresOfApple(book.genre);
    // A number that is not in the table yet proves nothing.
    return genres === null ? null : genres.includes(genre) || above.includes(book.genre);
  };
  const books = feed.filter((book) => known(book) !== false);
  const proven = books.some((book) => known(book) === true);
  return proven && books.length * 3 >= feed.length * 2 ? books : null;
}

/**
 * Several charts as one. Where both books are in `order`, that decides; what is not in it sells
 * less than all that is, and is taken from the charts in turn.
 */
export function mergeCharts(
  charts: readonly (readonly FeedBook[])[],
  order: readonly FeedBook[],
): FeedBook[] {
  const rank = new Map(order.map(({ id }, i) => [id, i]));
  const ranked = charts
    .flatMap((chart) => chart.filter(({ id }) => rank.has(id)))
    .sort((a, b) => rank.get(a.id)! - rank.get(b.id)!);
  const others = charts.map((chart) => chart.filter(({ id }) => !rank.has(id)));
  const longest = Math.max(0, ...others.map(({ length }) => length));
  const inTurn = Array.from({ length: longest }, (_, i) =>
    others.flatMap((chart) => chart.slice(i, i + 1)),
  );
  return [...ranked, ...inTurn.flat()];
}

/** The chart of one genre of ours; null when what came is of other genres, undefined when nothing came. */
function genreFeed(
  genre: Genre,
  { charts, within, above, without }: GenreSource,
  { all, genres }: CountryFeeds,
): FeedBook[] | null | undefined {
  const feeds = charts.flatMap((number) => {
    // Before the look at the genre: in some countries they are half of the chart.
    const feed = offered(genres.get(number) ?? []).filter((book) => book.genre !== without);
    return feed.length === 0 ? [] : [feed];
  });
  if (feeds.length === 0) return undefined;
  const good = feeds.flatMap((feed) => {
    const books = ofGenre(feed, genre, above);
    return books === null ? [] : [books];
  });
  if (good.length === 0) return null;
  if (good.length === 1) return good[0];
  return mergeCharts(good, (within === undefined ? undefined : genres.get(within)) ?? all);
}

export function buildCharts(
  country: ChartCountry,
  today: string,
  feeds: CountryFeeds,
  /** The days before in this country; one of today is replaced. */
  days: ChartDays,
  /** The number of the Open Library work, if the catalogue has the book. */
  workOf: (title: string, author: string) => number | undefined,
): CountryCharts {
  const all = collection();
  const unique = (feed: readonly FeedBook[], most: number) => {
    const places = new Set<number>();
    for (const book of feed) if (places.size < most) places.add(all.add(book));
    return [...places];
  };

  // First, so that a place in the chart is also the place in the list of books.
  const chart = unique(offered(feeds.all), ALL_BOOKS);
  const history = chart.map((at) => all.editions[at]!.join('+'));
  const movement = movementOf(days, today, history);

  const charts: Charts['charts'] = { all: chart };
  const notOfGenre: Genre[] = [];
  for (const genre of GENRES) {
    const feed = genreFeed(genre, GENRE_SOURCES[genre], feeds);
    if (feed === null) notOfGenre.push(genre);
    if (!feed || feed.length === 0) continue;
    const books = unique(feed, GENRE_BOOKS);
    for (const at of books) all.genres[at]! |= genreMask([genre]);
    charts[genre] = books;
  }

  const books = all.books.map((book, at): ChartBook => {
    const ranked = at < chart.length;
    const title = withoutAdvertising(book.title);
    return {
      id: book.id,
      title,
      author: book.author,
      genre: all.genres[at]! || maskOf(book.genre),
      cover: book.cover,
      rank: ranked ? at + 1 : undefined,
      was: movement.was[at] ?? undefined,
      days: movement.days[at],
      isbn: book.isbn,
      publisher: book.publisher,
      released: book.released,
      work: workOf(title, book.author),
    };
  });
  return {
    charts: {
      format: CHARTS_FORMAT,
      country,
      updated: today,
      known: movement.known,
      books,
      charts,
      climbing: movement.climbing,
    },
    history,
    notOfGenre,
  };
}
