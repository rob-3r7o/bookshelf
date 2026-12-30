// The Apple Books charts of one country as the daily job writes them (`v1/charts/<country>.json`,
// scripts/discover/charts.ts) and the app reads them.
import {
  isChartCountry,
  isChartRegion,
  WORLD,
  type ChartCountry,
  type ChartRegion,
} from './countries.ts';
import { GENRES, isGenre, isGenreMask, type Genre } from './genres.ts';

export const CHARTS_FORMAT = 1;

export interface ChartBook {
  /** Apple's number of the book: digits. */
  id: string;
  title: string;
  /** As Apple writes it: several are joined by "&" or ",". */
  author: string;
  /** Bit mask, see genres.ts; 0 when Apple's genre is none of ours. */
  genre: number;
  /** The picture on Apple's server, without the size; see `appleCoverUrl`. */
  cover?: string;
  /** Place among all books today, from 1; absent for a book that is only in a genre's chart. */
  rank?: number;
  /** Its best place about a week ago; absent when it was not in the chart, or that is not known. */
  was?: number;
  /** For how many days it has been in the chart without a break, today included; 21 at most. */
  days?: number;
  /** ISBN-13 of the e-book. */
  isbn?: string;
  publisher?: string;
  /** Day the e-book came out, `YYYY-MM-DD`: often much later than the book. */
  released?: string;
  /** Number of the Open Library work, when the catalogue has the book. */
  work?: number;
  /** In the chart of the world: the country whose shop has this edition. */
  store?: ChartCountry;
}

export interface Charts {
  format: typeof CHARTS_FORMAT;
  country: ChartRegion;
  /** The day the charts were collected, `YYYY-MM-DD`. */
  updated: string;
  /**
   * How many days before `updated` the chart was that `was` and `climbing` compare with: 1 on the
   * second day, 7 after the first week, if no run was left out. 0 when there is none: nothing climbs.
   */
  known: number;
  books: ChartBook[];
  /** Places in `books`, the first in the chart first. `all` is the chart of all books. */
  charts: { all: number[] } & Partial<Record<Genre, number[]>>;
  /** Places in `books`: what has climbed most, or come in high, lately. The most remarkable first. */
  climbing: number[];
}

const COVER_PATH = /^[\w-]+(?:\/[\w.%~@+=,-]+){2,14}$/;
export const isCoverPath = (value: unknown): value is string =>
  typeof value === 'string' &&
  value.length < 300 &&
  COVER_PATH.test(value) &&
  !value.includes('..');

/** Apple fits the picture into the box; both sides have to be given. */
export const appleCoverUrl = (path: string, width: number, height: number): string =>
  `https://is1-ssl.mzstatic.com/image/thumb/${path}/${width}x${height}bb.jpg`;

export const appleBookUrl = (country: ChartCountry, id: string): string =>
  `https://books.apple.com/${country}/book/id${id}`;

export const isDay = (value: unknown): value is string =>
  typeof value === 'string' && /^\d{4}-(?:0[1-9]|1[0-2])-(?:0[1-9]|[12]\d|3[01])$/.test(value);

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const isText = (value: unknown): value is string => typeof value === 'string' && value !== '';
const isCount = (value: unknown): value is number =>
  typeof value === 'number' && Number.isSafeInteger(value) && value >= 1;
const absentOr = (value: unknown, valid: (value: unknown) => boolean) =>
  value === undefined || valid(value);

const isChartBook = (value: unknown): value is ChartBook =>
  isObject(value) &&
  typeof value.id === 'string' &&
  /^\d{1,20}$/.test(value.id) &&
  isText(value.title) &&
  typeof value.author === 'string' &&
  isGenreMask(value.genre) &&
  absentOr(value.cover, isCoverPath) &&
  absentOr(value.rank, isCount) &&
  absentOr(value.was, isCount) &&
  absentOr(value.days, isCount) &&
  absentOr(value.isbn, (v) => typeof v === 'string' && /^97[89]\d{10}$/.test(v)) &&
  absentOr(value.publisher, isText) &&
  absentOr(value.released, isDay) &&
  absentOr(value.work, isCount) &&
  absentOr(value.store, isChartCountry);

/** The file's content; null when any part of it is not as described here. */
export function parseCharts(text: string): Charts | null {
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    return null;
  }
  if (!isObject(json) || json.format !== CHARTS_FORMAT || !isChartRegion(json.country)) return null;
  const { books, charts, climbing, known } = json;
  if (!isDay(json.updated) || typeof known !== 'number' || !Number.isInteger(known) || known < 0)
    return null;
  if (!Array.isArray(books) || !books.every(isChartBook)) return null;
  if (json.country === WORLD && books.some(({ store }) => store === undefined)) return null;
  const isPlaces = (value: unknown): value is number[] =>
    Array.isArray(value) &&
    value.every((at) => Number.isInteger(at) && at >= 0 && at < books.length) &&
    new Set(value).size === value.length;
  if (!isObject(charts) || !isPlaces(charts.all) || !isPlaces(climbing)) return null;
  const names = Object.keys(charts).filter((name) => name !== 'all');
  if (!names.every((name) => isGenre(name) && isPlaces(charts[name]))) return null;
  return json as unknown as Charts;
}

/** The genres that have a chart of their own in this file, in the order of the genres. */
export const genresWithChart = (charts: Charts): Genre[] =>
  GENRES.filter((genre) => (charts.charts[genre]?.length ?? 0) > 0);
