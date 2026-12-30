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
  !name.includes('@@@@@') &&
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

const isGenre = (value: unknown): value is BookGenre =>
  typeof value === 'string' &&
  (/^g:[a-z]{1,30}$/.test(value) ||
    (value.startsWith('c:') && typedGenre(value.slice(2)) === value));

const byText = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

/** Each once, always in the same order, whatever the language: the order of a list says nothing. */
export function sortedGenres(genres: Iterable<BookGenre>): readonly BookGenre[] {
  const byKey = new Map<string, BookGenre>();
  for (const genre of [...genres].sort(byText)) {
    const key = genreKey(genre);
    if (!byKey.has(key)) byKey.set(key, genre);
  }
  return [...byKey].sort(([a], [b]) => byText(a, b)).map(([, genre]) => genre);
}

/** What is damaged is left out: it must not make a book unreadable. */
export function parseGenres(raw: unknown): readonly BookGenre[] {
  if (typeof raw !== 'string' || raw === '') return [];
  let list: unknown;
  try {
    list = JSON.parse(raw);
  } catch {
    return [];
  }
  return Array.isArray(list) ? sortedGenres(list.filter(isGenre)) : [];
}

export const genresToString = (genres: readonly BookGenre[]): string | null =>
  genres.length === 0 ? null : JSON.stringify(sortedGenres(genres));
