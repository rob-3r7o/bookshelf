// Which books of a CSV file are in the library already (plans/phase-5a.md contract 8). Dart imports
// everything again. In doubt a book counts as new: a duplicate can be deleted, an omission goes
// unnoticed.
import { canonicalIsbn } from '../../../resources/open-library-ids';
import { removeDiacritics } from '../helpers';
import { runAtOnce } from '../in-slices';

export interface PresenceKey {
  title: string;
  author: string;
  isbn: string | null;
}

/** A title or an author, however it is written. */
export const foldName = (text: string): string =>
  removeDiacritics(text.toLowerCase()).replace(/\s+/g, ' ').trim();

/** Title and author, or null when either is empty: such a book matches nothing by name. */
function nameKey({ title, author }: PresenceKey): string | null {
  const [t, a] = [foldName(title), foldName(author)];
  return t === '' || a === '' ? null : JSON.stringify([t, a]);
}

/**
 * Two valid ISBNs decide alone; if either book has none, title and author do. `library` is read
 * once, here, so books of the same file are never compared with each other.
 */
export function presenceIn(library: Iterable<PresenceKey>): (book: PresenceKey) => boolean {
  return runAtOnce(presenceSteps(library));
}

/** `books` apart: those the library has and the others. Yields between books (in-slices.ts). */
export function* splitByPresence<T extends PresenceKey>(
  library: Iterable<PresenceKey>,
  books: readonly T[],
): Generator<void, { fresh: T[]; present: T[] }> {
  const isPresent = yield* presenceSteps(library);
  const fresh: T[] = [];
  const present: T[] = [];
  for (const book of books) {
    (isPresent(book) ? present : fresh).push(book);
    yield;
  }
  return { fresh, present };
}

function* presenceSteps(
  library: Iterable<PresenceKey>,
): Generator<void, (book: PresenceKey) => boolean> {
  const isbns = new Set<string>();
  const names = new Set<string>();
  const namesWithoutIsbn = new Set<string>();
  for (const book of library) {
    yield;
    const isbn = canonicalIsbn(book.isbn);
    const name = nameKey(book);
    if (isbn !== null) isbns.add(isbn);
    if (name === null) continue;
    names.add(name);
    if (isbn === null) namesWithoutIsbn.add(name);
  }
  return (book) => {
    const isbn = canonicalIsbn(book.isbn);
    if (isbn !== null && isbns.has(isbn)) return true;
    const name = nameKey(book);
    return name !== null && (isbn === null ? names : namesWithoutIsbn).has(name);
  };
}
