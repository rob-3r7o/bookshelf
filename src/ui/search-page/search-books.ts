// The search rule of lib/resources/database_controler.dart `searchBooks`, run in memory over the
// loaded library (plans/phase-2.md contract 9): `normalizeForSearch(query)` contained in the
// normalized title, subtitle or author. Tags, ISBN, publisher and description are not searched.
// Decision 5: an empty query, or one that normalizes to empty ("!!!"), finds nothing (Dart matched
// every book for the latter).
import { normalizeForSearch } from '../../core/helpers/helpers';
import type { Book } from '../../model/book';

const cache = new WeakMap<Book, readonly string[]>();

/** Normalized title, subtitle, author and series (Bookshelf only), computed once per book object. */
function searchable(book: Book): readonly string[] {
  let fields = cache.get(book);
  if (!fields) {
    fields = [book.title, book.subtitle ?? '', book.author, book.series ?? ''].map(
      normalizeForSearch,
    );
    cache.set(book, fields);
  }
  return fields;
}

export function searchBooks(books: readonly Book[], query: string): Book[] {
  const normalized = normalizeForSearch(query);
  if (normalized === '') return [];
  return books.filter((book) => searchable(book).some((field) => field.includes(normalized)));
}
