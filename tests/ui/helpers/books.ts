// Book fixtures for UI tests (synthetic).
import { BookFormat } from '../../../src/core/constants/enums/book-format';
import { BookStatus } from '../../../src/core/constants/enums/book-status';
import { Book, type BookInit } from '../../../src/model/book';
import { DartDateTime } from '../../../src/model/dart-date-time';
import { Reading } from '../../../src/model/reading';

const date = DartDateTime.parse('2026-01-01T10:05:00.000');

export function makeBook(id: number, extra: Partial<BookInit> = {}): Book {
  return new Book({
    id,
    title: `Title ${id}`,
    author: `Author ${id}`,
    status: BookStatus.read,
    readings: [],
    dateAdded: date,
    dateModified: date,
    bookFormat: BookFormat.paperback,
    ...extra,
  });
}

export const makeBooks = (n: number, extra: Partial<BookInit> = {}): Book[] =>
  Array.from({ length: n }, (_, i) => makeBook(i + 1, extra));

export { BookFormat, BookStatus, DartDateTime, Reading };
