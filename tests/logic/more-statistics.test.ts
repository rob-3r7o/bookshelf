import { describe, expect, it } from 'vitest';
import { BookStatus } from '../../src/core/constants/enums/enums';
import {
  indexReadings,
  moreStatistics as fromIndex,
  streakOf,
} from '../../src/logic/statistics/more-statistics';
import type { Book, BookInit } from '../../src/model/book';
import type { BookGenre } from '../../src/model/book-genre';
import { DartDateTime } from '../../src/model/dart-date-time';
import { parseProgress } from '../../src/model/progress-entry';
import { Reading } from '../../src/model/reading';
import { makeBook } from '../ui/helpers/books';

const d = (day: string) => DartDateTime.parse(`${day}T00:00:00.000`);
const today = new Date(2026, 11, 24, 15);
const moreStatistics = (books: readonly Book[], year: number | 'all', now: Date) =>
  fromIndex(indexReadings(books), year, now);
let id = 0;
const book = (init: Partial<BookInit> & { read?: [string | null, string | null][] }) => {
  const { read = [], ...rest } = init;
  return makeBook(++id, {
    readings: read.map(([s, f]) => new Reading(s ? d(s) : null, f ? d(f) : null)),
    ...rest,
  });
};

describe('authors and tags', () => {
  const books = [
    book({ author: 'Ana Ruiz', tags: 'sea|||||sea|||||old', read: [[null, '2025-03-01']] }),
    book({ author: 'ANA RUÍZ', tags: 'sea', read: [[null, '2026-03-01']] }),
    book({
      author: 'Bo',
      tags: 'old',
      read: [
        [null, '2026-01-01'],
        [null, '2026-05-01'],
      ],
    }),
    book({ author: 'Undated', tags: 'sea' }),
    book({ author: 'Undated' }),
    book({ author: 'Bo', tags: 'sea', status: BookStatus.forLater }),
    book({ author: 'Bo', tags: 'sea', deleted: true, read: [[null, '2026-01-01']] }),
  ];

  it('counts finished readings, a tag once a book, and leaves out single books', () => {
    const { topAuthors, topTags } = moreStatistics(books, 'all', today);
    expect(topAuthors).toEqual([
      { name: 'Ana Ruiz', count: 2 },
      { name: 'Bo', count: 2 },
      { name: 'Undated', count: 2 },
    ]);
    expect(topTags).toEqual([
      { name: 'old', count: 3 },
      { name: 'sea', count: 3 },
    ]);
  });

  it('takes only what was finished in the year', () => {
    const { topAuthors, topTags } = moreStatistics(books, 2026, today);
    expect(topAuthors).toEqual([{ name: 'Bo', count: 2 }]);
    expect(topTags).toEqual([{ name: 'old', count: 2 }]);
  });

  it('ranks genres like tags: each once a book, two spellings as one', () => {
    const read = (genres: BookGenre[]) => book({ genres });
    const books = [
      read(['g:fantasy', 'c:Epic']),
      read(['c:epic', 'c:Epic', 'g:horror']),
      read(['g:fantasy']),
      read(['g:fantasy']),
    ];
    const { topGenres } = moreStatistics(books, 'all', today);
    expect(topGenres).toEqual([
      { name: 'g:fantasy', count: 3 },
      { name: 'c:Epic', count: 2 },
    ]);
  });

  it('stops at five', () => {
    const many = Array.from({ length: 14 }, (_, i) => book({ author: `A${i % 7}` }));
    expect(moreStatistics(many, 'all', today).topAuthors).toHaveLength(5);
  });
});

describe('pages per day', () => {
  const pages = (year: number | 'all', ...books: Parameters<typeof book>[0][]) =>
    moreStatistics(books.map(book), year, today).pagesPerDay;

  it('counts the first and the last day', () =>
    expect(pages('all', { pages: 300, read: [['2026-01-01', '2026-01-10']] })).toBe(30));
  it('counts a day once when two books were read on it', () =>
    expect(
      pages(
        'all',
        { pages: 300, read: [['2026-01-01', '2026-01-10']] },
        { pages: 100, read: [['2026-01-06', '2026-01-15']] },
        { pages: 50, read: [['2026-01-02', '2026-01-03']] },
      ),
    ).toBe(30));
  it('leaves the days between books out', () =>
    expect(
      pages(
        'all',
        { pages: 100, read: [['2026-01-01', '2026-01-10']] },
        { pages: 100, read: [['2026-06-01', '2026-06-10']] },
      ),
    ).toBe(10));
  it('needs pages and both dates, in order', () =>
    expect(
      pages(
        'all',
        { pages: null, read: [['2026-01-01', '2026-01-10']] },
        { pages: 100, read: [[null, '2026-01-10']] },
        { pages: 100, read: [['2026-01-10', '2026-01-01']] },
      ),
    ).toBeNull());
  it('leaves out a date with a mistyped year instead of giving no number at all', () =>
    expect(
      pages(
        'all',
        { pages: 300, read: [['2026-01-01', '2026-01-10']] },
        { pages: 100, read: [['2025-01-01', '20255-01-09']] },
        { pages: 100, read: [['20255-01-01', '2026-01-09']] },
      ),
    ).toBe(30));
  it('is of the year it was finished in', () =>
    expect(pages(2025, { pages: 300, read: [['2026-01-01', '2026-01-10']] })).toBeNull());
});

describe('in a row', () => {
  it('finds the longest and the one that goes on', () => {
    expect(streakOf(new Set([1, 2, 3, 7, 8]), 8)).toEqual({ longest: 3, current: 2 });
    // The one under way has nothing yet.
    expect(streakOf(new Set([1, 2, 3, 7, 8]), 9)).toEqual({ longest: 3, current: 2 });
    expect(streakOf(new Set([1, 2, 3, 7, 8]), 10)).toEqual({ longest: 3, current: 0 });
    expect(streakOf(new Set(), 10)).toEqual({ longest: 0, current: 0 });
  });

  it('counts months over the turn of the year', () => {
    const books = ['2025-11-30', '2025-12-01', '2026-01-31', '2026-01-02', '2026-11-05'].map((f) =>
      book({ read: [[null, f]] }),
    );
    expect(moreStatistics(books, 'all', today).monthsInARow).toEqual({ longest: 3, current: 1 });
    expect(moreStatistics(books, 2025, today).monthsInARow.longest).toBe(2);
  });

  it('counts days with progress in any book', () => {
    const books = [
      book({
        status: BookStatus.inProgress,
        progress: parseProgress('2026-12-21|5;2026-12-22|9;2026-12-22|end'),
      }),
      book({ progress: parseProgress('2026-12-23|10%;2025-01-01|end') }),
    ];
    expect(moreStatistics(books, 'all', today).daysInARow).toEqual({ longest: 3, current: 3 });
    expect(moreStatistics(books, 2025, today).daysInARow.longest).toBe(0);
  });
});
