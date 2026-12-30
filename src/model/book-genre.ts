// A book's genres (plans/genres.md). No Dart counterpart. Stored in `bs_genres` as a JSON list of
// texts: `g:fantasy` is one of the listed genres (model/discover/genres.ts), whose name is in the
// language of the app; `c:Magical realism` is one that the reader has typed.
import { normalizeForSearch } from '../core/helpers/helpers';
import { GENRES, type Genre } from './discover/genres';

export type BookGenre = `g:${string}` | `c:${string}`;

export const GENRE_MAX_LENGTH = 64;
/** So many a reader can choose; two libraries together may give a book more. */
export const MAX_GENRES = 20;

export const listedGenre = (genre: Genre): BookGenre => `g:${genre}`;

/** The listed genre that is meant; null for a typed one, and for one that only a later app has. */
export function listedOf(genre: BookGenre): Genre | null {
  return GENRES.find((each) => genre === `g:${each}`) ?? null;
}

/** What is shown of a genre that has no translated name. */
export const plainName = (genre: BookGenre): string => genre.slice(2);

const isName = (name: string): boolean =>
  name !== '' &&
  name.length <= GENRE_MAX_LENGTH &&
  !/@@@@@|\|/.test(name) &&
  // eslint-disable-next-line no-control-regex
  !/[\u0000-\u001f\u007f\u2028\u2029]|\p{Surrogate}/u.test(name);

/** A typed genre as it is stored; null when that is no name for one. */
export function typedGenre(text: string): BookGenre | null {
  const name = text.normalize('NFC').replace(/\s+/g, ' ').trim();
  return isName(name) ? `c:${name}` : null;
}

/** Names that differ in case, accents or punctuation are one genre, as with series. */
export const genreKey = (genre: BookGenre): string =>
  genre.startsWith('g:')
    ? genre
    : `c:${normalizeForSearch(plainName(genre)) || plainName(genre).toLowerCase()}`;

export const isGenre = (value: unknown): value is BookGenre =>
  typeof value === 'string' &&
  (/^g:[a-z]{1,30}$/.test(value) ||
    (value.startsWith('c:') && typedGenre(value.slice(2)) === value));

/** How many genres these are: two spellings of a name are one. */
export const countGenres = (genres: readonly BookGenre[]): number =>
  new Set(genres.map(genreKey)).size;

/** Adding genres would give a book more than it can have. Nothing was written. */
export class TooManyGenresError extends Error {
  override name = 'TooManyGenresError';
}

/** A genre in an address, where anything can stand. */
export const storedGenre = (value: string): BookGenre | null => (isGenre(value) ? value : null);

const byText = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

/**
 * As they are stored: the same text once, always in the same order. Nothing here may depend on the
 * browser's edition of Unicode, as `genreKey` does: an online copy has to read the same everywhere.
 */
const storedGenres = (genres: Iterable<BookGenre>): readonly BookGenre[] =>
  [...new Set(genres)].sort(byText);

/** Each genre once, in one spelling: for a book that is edited or merged. */
export function sortedGenres(genres: Iterable<BookGenre>): readonly BookGenre[] {
  const byKey = new Map<string, BookGenre>();
  for (const genre of [...genres].sort(byText)) {
    const key = genreKey(genre);
    if (!byKey.has(key)) byKey.set(key, genre);
  }
  return storedGenres(byKey.values());
}

/** The entries of a stored list; null when it is none. */
function entriesOf(raw: unknown): unknown[] | null {
  if (raw === undefined || raw === null || raw === '') return [];
  if (typeof raw !== 'string') return null;
  try {
    const list: unknown = JSON.parse(raw);
    return Array.isArray(list) ? list : null;
  } catch {
    return null;
  }
}

/** What is damaged is left out: it must not make a book unreadable. */
export const parseGenres = (raw: unknown): readonly BookGenre[] =>
  storedGenres((entriesOf(raw) ?? []).filter(isGenre));

/** Whether `parseGenres` leaves something out. */
export const hasDamagedGenres = (raw: unknown): boolean =>
  !(entriesOf(raw)?.every(isGenre) ?? false);

/** A cell that may have been written by hand: also plain names, which `named` tells the genre of. */
export function genresFromCell(
  cell: string,
  named: (name: string) => BookGenre | null,
): readonly BookGenre[] {
  const list = entriesOf(cell) ?? cell.split(/[;|\n]/);
  return sortedGenres(
    list.flatMap((entry) => {
      if (isGenre(entry)) return [entry];
      const genre = typeof entry === 'string' ? named(entry) : null;
      return genre === null ? [] : [genre];
    }),
  );
}

export const genresToString = (genres: readonly BookGenre[]): string | null =>
  genres.length === 0 ? null : JSON.stringify(storedGenres(genres));
