// The library as the engine of Discover looks at it: only what says something about the reader.
import { isDay } from '../../model/discover/charts';
import type { Book } from '../../model/book';
import type { DartDateTime } from '../../model/dart-date-time';
import type { OwnBook, Reader } from './contract';

const two = (n: number) => String(n).padStart(2, '0');

/** The day on the reader's own calendar, `YYYY-MM-DD`. */
export const dayOf = (date: Date): string =>
  `${String(date.getFullYear()).padStart(4, '0')}-${two(date.getMonth() + 1)}-${two(date.getDate())}`;

function lastFinished({ readings }: Book): string | null {
  let last: DartDateTime | null = null;
  for (const { finishDate } of readings)
    if (finishDate !== null && (last === null || finishDate.isAfter(last))) last = finishDate;
  const day = last?.toIso8601String().slice(0, 10);
  return isDay(day) ? day : null;
}

export const ownBooksOf = (books: readonly Book[]): OwnBook[] =>
  books.map((book) => ({
    id: book.id!,
    title: book.title,
    author: book.author,
    olid: book.olid,
    status: book.status,
    rating: book.rating,
    favourite: book.favourite,
    pages: book.pages,
    year: book.publicationYear,
    series: book.series,
    seriesNumber: book.seriesNumber,
    finished: lastFinished(book),
  }));

/** Both are lists of flat records with the same fields. */
function sameRecords<T extends object>(a: readonly T[], b: readonly T[]): boolean {
  if (a === b) return true;
  if (a.length !== b.length) return false;
  return a.every((one, i) => {
    const other = b[i]!;
    for (const field in one) if (one[field] !== other[field]) return false;
    return true;
  });
}

/** Most changes of a library, such as a new cover, are none for the engine. */
export const sameReader = (a: Reader, b: Reader): boolean =>
  a.language === b.language &&
  a.today === b.today &&
  sameRecords(a.hidden, b.hidden) &&
  sameRecords(a.trashed, b.trashed) &&
  sameRecords(a.books, b.books);
