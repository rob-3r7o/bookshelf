// Loads the books for the similar-books screen and keeps them current: one query per library
// event (latest request wins, like the library store), so an edit, delete or restore elsewhere
// shows up here. The matching rules live in the repository (database_controler.dart:223-267):
// tags compare exactly (case and accents matter), authors and publishers after
// `normalizeForSearch`, ordered by `publication_year ASC`, with no home sort or filter. A series
// (Bookshelf only) is in reading order; a genre (likewise) is found in any spelling that is the same
// genre.
import { useEffect, useState } from 'react';
import { booksOfSeries } from '../../logic/series';
import type { Book } from '../../model/book';
import { genreKey, storedGenre } from '../../model/book-genre';
import { Repository } from '../../resources/repository';
import { useAppLibrary } from '../app-shell/app-stores';
import type { SimilarKind } from '../app-shell/routes';

export type SimilarState =
  | { status: 'loading'; books: readonly Book[] }
  | { status: 'ready'; books: readonly Book[] }
  | { status: 'error'; books: readonly Book[] };

/**
 * A book that lists the same tag twice is returned twice by the repository (parity with Dart).
 * The screen shows each book once (deviation: Dart showed duplicate cards).
 */
export function uniqueById(books: readonly Book[]): Book[] {
  const seen = new Set<number>();
  return books.filter((book) => {
    if (book.id === null || seen.has(book.id)) return false;
    seen.add(book.id);
    return true;
  });
}

/** `value` is a genre as it is stored; the oldest books come first, as in the other lists. */
export function booksOfGenre(books: readonly Book[], value: string): Book[] {
  const genre = storedGenre(value);
  if (genre === null) return [];
  const key = genreKey(genre);
  const year = (book: Book) => book.publicationYear ?? -Infinity;
  return books
    .filter((book) => book.genres.some((each) => genreKey(each) === key))
    .sort((a, b) => (year(a) === year(b) ? 0 : year(a) - year(b)));
}

export function useSimilarBooks(kind: SimilarKind, value: string): SimilarState {
  const lib = useAppLibrary();
  const [state, setState] = useState<SimilarState>({ status: 'loading', books: [] });

  useEffect(() => {
    const repo = new Repository(lib);
    let latest = 0;
    let alive = true;
    const fetchBooks = () =>
      kind === 'tag'
        ? repo.getBooksWithSameTag(value)
        : kind === 'author'
          ? repo.getBooksWithSameAuthor(value)
          : kind === 'publisher'
            ? repo.getBooksWithSamePublisher(value)
            : repo
                .getAllNotDeletedBooks()
                .then((books) => (kind === 'series' ? booksOfSeries : booksOfGenre)(books, value));
    const load = async () => {
      const token = ++latest;
      try {
        const books = uniqueById(await fetchBooks());
        if (alive && token === latest) setState({ status: 'ready', books });
      } catch (error) {
        console.error('Similar books failed to load', error);
        // Previous books stay visible; the screen shows the error.
        if (alive && token === latest) setState((s) => ({ status: 'error', books: s.books }));
      }
    };
    // Subscribe first, then load: nothing that happens in between can be missed.
    const stop = lib.events.subscribe((event) => {
      if (event.kind !== 'challenges') void load();
    });
    void load();
    return () => {
      alive = false;
      stop();
    };
  }, [lib, kind, value]);

  return state;
}
