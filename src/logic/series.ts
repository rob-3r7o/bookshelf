// Books grouped by series (plans/phase-9.md contract 5). Pure. No Dart counterpart.
import { BookStatus } from '../core/constants/enums/book-status';
import { normalizeForSearch } from '../core/helpers/helpers';
import type { Book } from '../model/book';

/** Names that differ in case, accents or punctuation are one series, as with authors. */
export const seriesKey = (name: string): string =>
  normalizeForSearch(name) || name.trim().toLowerCase();

const byText = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

/** By number; books without one come after, by year of publication and title. */
function inOrder(a: Book, b: Book): number {
  const last = Number.POSITIVE_INFINITY;
  const [na, nb] = [a.seriesNumber ?? last, b.seriesNumber ?? last];
  if (na !== nb) return na < nb ? -1 : 1;
  const [ya, yb] = [a.publicationYear ?? last, b.publicationYear ?? last];
  if (ya !== yb) return ya < yb ? -1 : 1;
  return byText(normalizeForSearch(a.title), normalizeForSearch(b.title));
}

/** The books of one series, in reading order. */
export function booksOfSeries(books: readonly Book[], name: string): Book[] {
  const key = seriesKey(name);
  return books
    .filter((book) => book.series !== null && seriesKey(book.series) === key)
    .sort(inOrder);
}

export interface Series {
  /** As the first book has it. */
  readonly name: string;
  readonly books: readonly Book[];
  readonly finished: number;
  /** The one to read now or next; null when all are finished. */
  readonly next: Book | null;
}

const isFinished = (book: Book) => book.status === BookStatus.read;

/**
 * The first book after the last finished one that is not finished itself; if there is none, the
 * first that was left out. Another edition of a finished book, one with its number, is not unread.
 */
export function nextInSeries(ordered: readonly Book[]): Book | null {
  const finished = new Set(ordered.filter(isFinished).map((book) => book.seriesNumber));
  const unread = (book: Book) =>
    !isFinished(book) && (book.seriesNumber === null || !finished.has(book.seriesNumber));
  let after = ordered.length;
  while (after > 0 && !isFinished(ordered[after - 1]!)) after--;
  return ordered.slice(after).find(unread) ?? ordered.find(unread) ?? null;
}

const seriesOf = (name: string, books: readonly Book[]): Series => ({
  name,
  books,
  finished: books.filter(isFinished).length,
  next: nextInSeries(books),
});

/** One series, from books already in reading order. */
export const summarizeSeries = (ordered: readonly Book[]): Series =>
  seriesOf(ordered[0]?.series ?? '', ordered);

/** Every series of the library, by name. */
export function allSeries(books: readonly Book[]): Series[] {
  const groups = new Map<string, Book[]>();
  for (const book of books) {
    if (book.series === null) continue;
    const key = seriesKey(book.series);
    const group = groups.get(key);
    if (group) group.push(book);
    else groups.set(key, [book]);
  }
  return [...groups]
    .sort(([a], [b]) => byText(a, b))
    .map(([, group]) => summarizeSeries(group.sort(inOrder)));
}

/** The names, once each, for suggestions. */
export const seriesNames = (books: readonly Book[]): string[] =>
  allSeries(books).map(({ name }) => name);
