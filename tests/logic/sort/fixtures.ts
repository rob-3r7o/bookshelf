// Invented books for the sort tests. Titles are short so expected orders read at a glance.
import { BookStatus } from '../../../src/core/constants/enums/book-status';
import { Book, type BookInit } from '../../../src/model/book';
import { DartDateTime } from '../../../src/model/dart-date-time';
import { Reading } from '../../../src/model/reading';

export const day = (y: number, m: number, d: number, h = 0, mi = 0): DartDateTime =>
  DartDateTime.local(y, m, d, h, mi);

const EPOCH = DartDateTime.local(2020, 1, 1);

export function mk(title: string, o: Partial<BookInit> = {}): Book {
  return new Book({
    title,
    author: 'Nobody',
    status: BookStatus.read,
    readings: [],
    dateAdded: EPOCH,
    dateModified: EPOCH,
    ...o,
  });
}

/** Reading with only the given dates. */
export const reading = (start: DartDateTime | null, finish: DartDateTime | null = null): Reading =>
  new Reading(start, finish);

export const titles = (list: readonly Book[]): string[] => list.map((b) => b.title);
