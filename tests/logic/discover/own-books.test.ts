import { describe, expect, it } from 'vitest';
import { BookStatus } from '../../../src/core/constants/enums/book-status';
import type { SqlValue } from '../../../src/database/sql-db';
import { dayOf, ownBooksOf, sameReader } from '../../../src/logic/discover/own-books';
import { Book } from '../../../src/model/book';
import { DartDateTime } from '../../../src/model/dart-date-time';
import { Reading } from '../../../src/model/reading';
import { trashedBooks } from '../../../src/resources/trashed-books';
import { DATA_DAY } from '../../helpers/discover-data';
import { memoryLibrary } from '../../helpers/library';
import { ownBook, readerWith } from '../../helpers/discover-reader';

const day = (year: number, month: number, date: number, hour = 0) =>
  DartDateTime.local(year, month, date, hour);

describe('the library as the engine sees it', () => {
  it('has what says something about the reader, and nothing else', () => {
    const book = Object.assign(Book.empty(BookStatus.inProgress), {
      id: 7,
      title: 'The Salt Crown',
      author: 'Mira Holloway',
      olid: 'OL1W',
      rating: 45,
      favourite: true,
      pages: 420,
      publicationYear: 2011,
      series: 'Salt',
      seriesNumber: 1.5,
      notes: 'lent to a friend',
      myReview: 'private',
    });
    expect(ownBooksOf([book])).toEqual([
      {
        id: 7,
        title: 'The Salt Crown',
        author: 'Mira Holloway',
        olid: 'OL1W',
        status: BookStatus.inProgress,
        rating: 45,
        favourite: true,
        pages: 420,
        year: 2011,
        series: 'Salt',
        seriesNumber: 1.5,
        finished: null,
      },
    ]);
  });

  it('has the last day a book was finished', () => {
    const finished = (...readings: Reading[]) =>
      ownBooksOf([Object.assign(Book.empty(), { id: 1, readings })])[0]!.finished;
    const [old, late] = [day(2019, 5, 3), day(2024, 11, 30, 23)];
    expect(finished(new Reading(null, late), new Reading(null, old))).toBe('2024-11-30');
    expect(finished(new Reading(null, old), new Reading(day(2025, 1, 1), null))).toBe('2019-05-03');
    expect(finished(new Reading(day(2025, 1, 1), null))).toBeNull();
    expect(finished()).toBeNull();
  });
});

describe('dayOf', () => {
  it('is the day on the reader’s own calendar', () => {
    expect(dayOf(new Date(2026, 0, 5, 0, 0, 1))).toBe('2026-01-05');
    expect(dayOf(new Date(2026, 11, 31, 23, 59, 59))).toBe('2026-12-31');
  });
});

describe('sameReader', () => {
  const [salt, lund] = [ownBook('The Salt Crown', 'Mira Holloway'), ownBook('Lund', 'Clara Voss')];
  const reader = readerWith([salt, lund], {
    trashed: [{ title: 'Old', author: 'Somebody', olid: null }],
    hidden: [{ key: 'OL4W', title: 'Thornwood', author: 'Edwin Marsh' }],
  });
  it('compares by what is in the books, not by which objects they are', () => {
    expect(sameReader(reader, structuredClone(reader))).toBe(true);
  });
  it.each<[string, Partial<typeof reader>]>([
    ['the day', { today: '2026-12-26' }],
    ['the language', { language: 'it-IT' }],
    ['a rating', { books: [salt, { ...lund, rating: 40 }] }],
    ['a book more', { books: [salt, lund, lund] }],
    ['the order', { books: [lund, salt] }],
    ['the trash', { trashed: [] }],
    ['the hidden books', { hidden: [{ key: 'OL5W', title: 'Thornwood', author: 'Edwin Marsh' }] }],
  ])('notices %s', (_, changes) => {
    expect(sameReader(reader, { ...reader, ...changes })).toBe(false);
  });
});

describe('the books in the trash', () => {
  it('are read by name, without those that are in the library', async () => {
    const { sql, db } = await memoryLibrary();
    const insert = (title: string, deleted: number, olid: SqlValue) =>
      sql.exec(
        `INSERT INTO booksTable (title, author, status, favourite, deleted, olid, date_added, date_modified)
         VALUES (?, 'Mira Holloway', 0, 0, ?, ?, ?, ?)`,
        [title, deleted, olid, `${DATA_DAY}T00:00:00.000`, `${DATA_DAY}T00:00:00.000`],
      );
    insert('Kept', 0, null);
    insert('Thrown away', 1, 'OL1W');
    insert('This too', 1, null);
    expect(await trashedBooks(db)).toEqual([
      { title: 'Thrown away', author: 'Mira Holloway', olid: 'OL1W' },
      { title: 'This too', author: 'Mira Holloway', olid: null },
    ]);
  });
});
