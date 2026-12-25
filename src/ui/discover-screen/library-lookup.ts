// What the cards want to know of the library: which suggestions it has by now, and their covers.
// The engine knows better, but what is on the page stays as it is while somebody reads; a book added
// meanwhile, here or through the form, gets its mark from this. No Dart counterpart.
import type { DiscoverBook } from '../../logic/discover/contract';
import type { Book } from '../../model/book';
import { useLibrary } from '../app-shell/app-stores';

export interface LibraryLookup {
  /** The library's copy, whichever list it is on; undefined when it has none (any more). */
  copyOf(book: DiscoverBook): Book | undefined;
  byId(id: number): Book | undefined;
}

const nameKey = (title: string, author: string) => `${title}\n${author}`.toLowerCase();

const lookups = new WeakMap<readonly Book[], LibraryLookup>();

export function lookupOf(books: readonly Book[]): LibraryLookup {
  const known = lookups.get(books);
  if (known !== undefined) return known;
  const ids = new Map<number, Book>();
  const works = new Map<string, Book>();
  const names = new Map<string, Book>();
  for (const book of books) {
    ids.set(book.id!, book);
    if (book.olid !== null) works.set(book.olid, book);
    names.set(nameKey(book.title, book.author), book);
  }
  const lookup: LibraryLookup = {
    byId: (id) => ids.get(id),
    copyOf: ({ own, work, title, author }) =>
      (own === null ? undefined : ids.get(own.id)) ??
      (work === null ? undefined : works.get(work)) ??
      names.get(nameKey(title, author)),
  };
  lookups.set(books, lookup);
  return lookup;
}

export const useLibraryLookup = (): LibraryLookup => lookupOf(useLibrary((s) => s.books));
