// What the Discover pages and the engine behind them say to each other (plans/phase-10.md
// contract 5). Types only, and plain data only: it crosses to a worker and back.
import type { BookStatus } from '../../core/constants/enums/book-status';
import type { ChartCountry, ChartRegion } from '../../model/discover/countries';
import type { Genre } from '../../model/discover/genres';

// ---- To the engine

/** A book of the library, as far as the engine looks at it. */
export interface OwnBook {
  id: number;
  title: string;
  author: string;
  /** As stored: a work `OL…W`, an edition `OL…M` or anything a user typed. */
  olid: string | null;
  status: BookStatus;
  /** Stars × 10: 45 is four and a half. Null when not rated. */
  rating: number | null;
  favourite: boolean;
  pages: number | null;
  year: number | null;
  series: string | null;
  seriesNumber: number | null;
  /** The last day it was finished, `YYYY-MM-DD`; null when that is not known. */
  finished: string | null;
}

/** Everything the suggestions are made from. None of it leaves the device. */
export interface Reader {
  books: readonly OwnBook[];
  /** Books in the trash: neither a sign of taste nor suggested again. */
  trashed: readonly { title: string; author: string; olid: string | null }[];
  hidden: readonly HiddenBook[];
  /** BCP 47 tag of the app's language, for the titles. */
  language: string;
  /** Today, `YYYY-MM-DD`: a small part of the suggestions changes from day to day. */
  today: string;
}

/** A book the reader is not interested in. Title and author are kept to list it and to find it again. */
export interface HiddenBook {
  key: string;
  title: string;
  author: string;
}

/** A number is exactly so many pages. */
export type LengthFilter = 'short' | 'medium' | 'long' | number;
/** A number is that year alone. */
export type YearsFilter = 'new' | 'recent' | 'modern' | 'old' | number;

export interface DiscoverFilters {
  /** Books of any of these; empty for all. */
  genres: readonly Genre[];
  /** Up to 250 pages, up to 500, or more. A book whose length is not known fits none. */
  length: LengthFilter | null;
  /** This year and the two before it; from 2000; 1950 to 1999; before 1950. */
  years: YearsFilter | null;
  /** Only authors of whom the library has no book. */
  newAuthors: boolean;
}

// ---- From the engine

export type SuggestionCover = { from: 'openlibrary'; id: number } | { from: 'apple'; path: string };

/** Why a book is suggested: the strongest of the reasons there are. */
export type Reason =
  /** Readers of a book of the library also liked it. `how` is what that book is to the reader. */
  | { kind: 'because'; id: number; title: string; how: 'liked' | 'read' | 'reading' | 'later' }
  | { kind: 'series'; name: string; number: number }
  | { kind: 'author'; name: string }
  | { kind: 'genre'; genre: Genre }
  | { kind: 'popular' };

/** What Apple's chart of the chosen country says about a book. */
export interface ChartFacts {
  /** Apple's number of the book. */
  id: string;
  /** Null when it is only in the chart of a genre. */
  rank: number | null;
  /** Its place about a week ago; null when it was not in the chart, or that is not known. */
  was: number | null;
  /** For how many days it has been in the chart, today included; null when that is not known. */
  days: number | null;
  isbn: string | null;
  publisher: string | null;
  /** The day the e-book came out, `YYYY-MM-DD`. */
  released: string | null;
  /** In the chart of the world: the country whose shop has the book. */
  store?: ChartCountry;
}

/** A book to show: of the catalogue, of a chart, of the library, or of several of them. */
export interface DiscoverBook {
  /**
   * The same on every page and every day: `OL45883W` for a work of the catalogue, else Apple's
   * number, else `own-12` for a book that only the library knows.
   */
  key: string;
  /** In the app's language when that is known. */
  title: string;
  /** All the names, as shown. */
  author: string;
  year: number | null;
  pages: number | null;
  genres: readonly Genre[];
  cover: SuggestionCover | null;
  series: { name: string; number: number } | null;
  /** `OL45883W`; null for a book that only Apple's chart knows. */
  work: string | null;
  chart: ChartFacts | null;
  /** The library's own copy. */
  own: { id: number; status: BookStatus } | null;
  reason: Reason | null;
}

/**
 * `foryou` what fits the reader best; `series` the next volumes of series they are in; `later` their
 * own books for later, best first; `authors` more by authors they like; `new` out lately and close
 * to their taste; `climbing` and `charts` from Apple's chart; `trending` what Open Library's readers
 * look at this week; `popular` the most read of all.
 */
export type ShelfId =
  | 'foryou'
  | 'series'
  | 'later'
  | 'authors'
  | 'new'
  | 'climbing'
  | 'charts'
  | 'trending'
  | 'popular';

export interface Shelf {
  id: ShelfId;
  books: readonly DiscoverBook[];
  /** How many there are when all are shown. */
  total: number;
}

export interface Feed {
  /** In the order to show; one without books is left out. */
  shelves: readonly Shelf[];
}

/** One book with everything around it. */
export interface BookPage {
  book: DiscoverBook;
  /** What its readers also liked, whether or not the library has it. */
  similar: readonly DiscoverBook[];
}

/** What the suggestions rest on, for the page that explains them. */
export interface Basis {
  /** Books of the library, and those of them that the catalogue knows. */
  books: number;
  known: number;
  /** The library's books that count most, best first. */
  strongest: readonly { id: number; title: string }[];
  genres: readonly Genre[];
}

// ---- The engine

/** A file of the data site. */
export type DataFile =
  { kind: 'catalogue' } | { kind: 'charts'; country: ChartRegion } | { kind: 'trending' };

/** The dates of what the engine has, `YYYY-MM-DD`; null for what it has not. */
export interface DataDates {
  catalogue: string | null;
  charts: string | null;
  trending: string | null;
}

/** Runs in a worker; the answers are always for what it was told last. */
export interface DiscoverEngine {
  /**
   * Takes over a file (the buffer is moved, not copied). False when its content is not valid: what
   * the engine had before stays.
   */
  load(file: DataFile, bytes: ArrayBuffer): Promise<boolean>;
  /** Another country was chosen: until its chart is there, nothing is said about any chart. */
  forgetCharts(): Promise<void>;
  setReader(reader: Reader): Promise<void>;
  dates(): Promise<DataDates>;
  feed(filters: DiscoverFilters, perShelf: number): Promise<Feed>;
  shelf(id: ShelfId, filters: DiscoverFilters, limit: number): Promise<Shelf>;
  /**
   * Null when none of the files has the book. `own-12` finds every book of the library: as the book
   * of the catalogue or the chart that it is, with that key, else made from the library alone.
   */
  book(key: string): Promise<BookPage | null>;
  basis(): Promise<Basis>;
  /** Ends the worker. */
  close(): void;
}

// ---- The store of the pages (`createDiscoverStore`)

export interface DiscoverState {
  /**
   * `loading`: nothing to show yet. `failed`: there is no copy on the device and none could be had.
   * Charts are apart: they change every day and with the country, and the rest works without them.
   */
  catalogue: 'loading' | 'ready' | 'failed';
  charts: 'loading' | 'ready' | 'failed';
  /** The chosen country or the world, or the browser's country. */
  country: ChartRegion;
  dates: DataDates;
  /**
   * Another number whenever an answer may be another one than before: the library, the hidden books,
   * the data, the country, the language or the day has changed. Pages ask again then.
   */
  version: number;

  /**
   * Called by every Discover page while it is open: gets the data, looks for newer data now and
   * then, and follows the library. The engine lives on for a while after the last page is closed.
   */
  start(): () => void;
  /** Tries again what has failed. */
  retry(): void;
  feed(filters: DiscoverFilters, perShelf: number): Promise<Feed>;
  shelf(id: ShelfId, filters: DiscoverFilters, limit: number): Promise<Shelf>;
  book(key: string): Promise<BookPage | null>;
  basis(): Promise<Basis>;
}
