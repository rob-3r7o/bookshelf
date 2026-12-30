// The books of a list by their genres, and the genres that a library has (plans/genres.md). Pure.
// No Dart counterpart.
import type { Book } from '../model/book';
import { genreKey, sortedGenres, type BookGenre } from '../model/book-genre';
import { NO_GENRE, type SortState } from './sort/sort-state';

type Chosen = SortState['genres'];
const keyOf = (genre: Chosen[number]) => genre && genreKey(genre);

/** Every genre that one of the books has, in one spelling. */
export const genresOfBooks = (books: readonly Book[]): readonly BookGenre[] =>
  sortedGenres(new Set(books.flatMap(({ genres }) => genres)));

export interface GenreGroup {
  /** Also `NO_GENRE`. */
  readonly genre: Chosen[number];
  readonly key: string;
  readonly books: readonly Book[];
}

/**
 * A book is in the group of each of its genres, once, and each group keeps the order of `books`.
 * With `chosen`, only those groups. In no particular order: their names have one.
 */
export function groupByGenre(books: readonly Book[], chosen: Chosen = []): GenreGroup[] {
  const wanted = chosen.length > 0 ? new Set(chosen.map(keyOf)) : null;
  const groups = new Map<string, { genre: Chosen[number]; books: Book[] }>();
  for (const book of books) {
    const its = book.genres.length > 0 ? sortedGenres(book.genres) : [NO_GENRE as typeof NO_GENRE];
    for (const genre of its) {
      const key = keyOf(genre);
      if (wanted && !wanted.has(key)) continue;
      const group = groups.get(key);
      if (!group) groups.set(key, { genre, books: [book] });
      else {
        group.books.push(book);
        // The same spelling whatever the order of the list.
        if (genre < group.genre) group.genre = genre;
      }
    }
  }
  return [...groups].map(([key, group]) => ({ key, ...group }));
}
