// The catalogue the suggestions are chosen from (`v1/books.json`): about 20,000 books with the
// books that readers of each also liked. Made once a month by scripts/discover/catalogue.ts.
// Everything about a book is at the same place in every list, which packs far better than one
// object a book.
import { isDay } from './charts.ts';
import { isGenreMask } from './genres.ts';

export const CATALOGUE_FORMAT = 1;

/** The languages, apart from English, whose titles the catalogue has. */
export const TITLE_LANGUAGES = ['it', 'de', 'fr', 'es'] as const;
export type TitleLanguage = (typeof TITLE_LANGUAGES)[number];

/** At most so many entries in a book's list of `like`. */
export const MAX_LIKE = 16;
/**
 * The strength of a `like` as one character: '0' is the weakest, 'z' the strongest. All books have the
 * same scale, so the links of different books can be added up and compared: a character's place here,
 * divided by 35, is the strength from 0 to 1. The scale is linear. 1 is what only one of ten rated
 * books reaches with its best link; whatever is stronger is 1 as well. The links of books that nobody
 * has rated are guessed from similar ones, and made 15% weaker for that.
 */
export const WEIGHTS = '0123456789abcdefghijklmnopqrstuvwxyz';

export interface Catalogue {
  format: typeof CATALOGUE_FORMAT;
  /** `YYYY-MM-DD` */
  made: string;
  /** Every author once, by the name to show. Names that only `pen` has are never shown. */
  authors: string[];
  /**
   * Two names of one person, as places in `authors`: a pen name, then the main name. A book shows the
   * one it came out under and is found by both: "Thinner" is by Richard Bachman, who is Stephen King.
   */
  pen?: [pen: number, main: number][];
  /** Names of the series. */
  series: string[];

  // One entry a book, the most read first.
  /** Number of the Open Library work: 45883 is OL45883W. Unique. */
  work: number[];
  /** The English title, else the one the work is known by. */
  title: string[];
  /** Place in `authors`, or up to three of them. */
  author: (number | number[])[];
  /** Year the work first came out; 0 when unknown, negative before our era. */
  year: number[];
  /** Usual number of pages; 0 when unknown. */
  pages: number[];
  /** Number of an Open Library cover; 0 when there is none. */
  cover: number[];
  /** Bit mask, see genres.ts; 0 when unknown. */
  genre: number[];
  /** How much it is read, from 0 to 99, on a logarithmic scale. */
  readers: number[];
  /** What its readers also like: places of other books, the strongest first. */
  like: number[][];
  /** The strength of each entry of `like`, one character of `WEIGHTS` each. */
  weight: string[];

  // Only the books that have one.
  /** [book, place in `series`, number in it]; at most one entry a book. */
  inSeries: [number, number, number][];
  /** The title in other languages, by the place of the book. */
  titles: Partial<Record<TitleLanguage, Record<string, string>>>;
  /** Further titles to recognise a book by, never shown: [book, title]. */
  also: [number, string][];
}

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const isText = (value: unknown): value is string => typeof value === 'string' && value !== '';

/** The file's content; null when any part of it is not as described here. */
export function parseCatalogue(text: string): Catalogue | null {
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    return null;
  }
  return isCatalogue(json) ? json : null;
}

export function isCatalogue(json: unknown): json is Catalogue {
  if (!isObject(json) || json.format !== CATALOGUE_FORMAT || !isDay(json.made)) return false;
  const { work, authors, series, titles, inSeries, also } = json;
  if (!Array.isArray(work) || work.length === 0) return false;
  if (!Array.isArray(authors) || !Array.isArray(series)) return false;
  const count = work.length;
  const isPlace = (value: unknown, of: number = count): value is number =>
    typeof value === 'number' && Number.isInteger(value) && value >= 0 && value < of;
  const isWhole = (least: number, most: number) => (value: unknown) =>
    typeof value === 'number' && Number.isSafeInteger(value) && value >= least && value <= most;
  const each = (list: unknown, valid: (value: unknown, at: number) => boolean) =>
    Array.isArray(list) && list.length === count && list.every(valid);

  if (!each(work, isWhole(1, 1e15)) || new Set(work).size !== count) return false;
  if (!authors.every(isText) || !series.every(isText)) return false;
  const { pen = [] } = json;
  if (
    !Array.isArray(pen) ||
    !pen.every(
      (pair) =>
        Array.isArray(pair) &&
        pair.length === 2 &&
        pair.every((place) => isPlace(place, authors.length)) &&
        pair[0] !== pair[1],
    )
  )
    return false;
  if (!each(json.title, isText)) return false;
  const isAuthor = (value: unknown) => isPlace(value, authors.length);
  if (
    !each(json.author, (value) =>
      Array.isArray(value)
        ? value.length > 1 && value.length <= 3 && value.every(isAuthor)
        : isAuthor(value),
    )
  )
    return false;
  if (!each(json.year, isWhole(-5000, 9999)) || !each(json.pages, isWhole(0, 1e5))) return false;
  if (!each(json.cover, isWhole(0, 1e15)) || !each(json.genre, isGenreMask)) return false;
  if (!each(json.readers, isWhole(0, 99))) return false;
  const { like, weight } = json;
  if (!each(weight, (value) => typeof value === 'string' && /^[0-9a-z]*$/.test(value)))
    return false;
  if (
    !each(
      like,
      (value, at) =>
        Array.isArray(value) &&
        value.length <= MAX_LIKE &&
        value.length === (weight as string[])[at]!.length &&
        value.every((other) => isPlace(other) && other !== at),
    )
  )
    return false;
  if (
    !Array.isArray(inSeries) ||
    !inSeries.every(
      (entry) =>
        Array.isArray(entry) &&
        entry.length === 3 &&
        isPlace(entry[0]) &&
        isPlace(entry[1], series.length) &&
        typeof entry[2] === 'number' &&
        entry[2] >= 0,
    )
  )
    return false;
  if (
    !Array.isArray(also) ||
    !also.every((entry) => Array.isArray(entry) && isPlace(entry[0]) && isText(entry[1]))
  )
    return false;
  return (
    isObject(titles) &&
    Object.entries(titles).every(
      ([language, names]) =>
        (TITLE_LANGUAGES as readonly string[]).includes(language) &&
        isObject(names) &&
        Object.entries(names).every(([at, name]) => isPlace(Number(at)) && isText(name)),
    )
  );
}
