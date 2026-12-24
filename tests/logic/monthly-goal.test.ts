import { describe, expect, it } from 'vitest';
import { BookStatus } from '../../src/core/constants/enums/book-status';
import {
  computeStatistics,
  statisticsForYear,
} from '../../src/logic/statistics/compute-statistics';
import { tallyMonths } from '../../src/logic/statistics/monthly-goal';
import { Book } from '../../src/model/book';
import { DartDateTime } from '../../src/model/dart-date-time';
import { Reading } from '../../src/model/reading';

const added = DartDateTime.parse('2020-01-01');
let id = 0;
const book = (pages: number | null, ...finished: string[]) =>
  new Book({
    id: ++id,
    title: `Book ${id}`,
    author: 'Writer',
    status: BookStatus.read,
    pages,
    readings: finished.map((day) => new Reading(null, DartDateTime.parse(day))),
    dateAdded: added,
    dateModified: added,
  });
const periodOf = (year: number, ...books: Book[]) =>
  statisticsForYear(computeStatistics(books), year);
/** Books in each month of `year`, tallied against `target` on the day `today`. */
const tally = (year: number, books: Book[], target: number, today: Date) =>
  tallyMonths(periodOf(year, ...books).booksByMonth.all, target, year, today);

describe('tallyMonths', () => {
  it('counts the months that are over, and the running one only once it is reached', () => {
    const books = [book(100, '2026-01-05'), book(100, '2026-03-02'), book(100, '2026-03-09')];
    // March is running and has two of two: it counts.
    expect(tally(2026, books, 2, new Date(2026, 2, 10))).toEqual({
      running: 2,
      reached: 1,
      months: 3,
    });
    // March has two of three: nobody has failed it yet.
    expect(tally(2026, books, 3, new Date(2026, 2, 10))).toEqual({
      running: 2,
      reached: 0,
      months: 2,
    });
    expect(tally(2026, books, 1, new Date(2026, 3, 1))).toEqual({
      running: 0,
      reached: 2,
      months: 3,
    });
  });

  it('gives 0 of 0 while no month is over and the first one is not reached', () => {
    expect(tally(2026, [], 1, new Date(2026, 0, 31))).toEqual({
      running: 0,
      reached: 0,
      months: 0,
    });
    expect(tally(2026, [book(1, '2026-01-01')], 1, new Date(2026, 0, 1))).toEqual({
      running: 1,
      reached: 1,
      months: 1,
    });
  });

  it('turns a month over at its end, and a year at its end', () => {
    const books = [book(100, '2026-01-31'), book(100, '2026-02-01'), book(100, '2026-12-31')];
    const byMonth = periodOf(2026, ...books).booksByMonth.all;
    expect(byMonth).toEqual([1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1]);
    expect(tallyMonths(byMonth, 2, 2026, new Date(2026, 0, 31, 23, 59)).months).toBe(0);
    expect(tallyMonths(byMonth, 2, 2026, new Date(2026, 1, 1)).months).toBe(1);
    expect(tallyMonths(byMonth, 1, 2026, new Date(2026, 11, 31))).toEqual({
      running: 1,
      reached: 3,
      months: 12,
    });
    // December runs on the last day, is over the next one, and the new year starts at nothing.
    expect(tallyMonths(byMonth, 2, 2026, new Date(2026, 11, 31)).months).toBe(11);
    expect(tallyMonths(byMonth, 2, 2026, new Date(2027, 0, 1))).toEqual({
      running: null,
      reached: 0,
      months: 12,
    });
    expect(tally(2027, books, 1, new Date(2027, 0, 1))).toEqual({
      running: 0,
      reached: 0,
      months: 0,
    });
  });

  it('counts twelve months of a past year and none of a coming one', () => {
    expect(tally(2020, [], 1, new Date(2026, 5, 1))).toEqual({
      running: null,
      reached: 0,
      months: 12,
    });
    expect(tally(2030, [book(100, '2030-01-01')], 1, new Date(2026, 5, 1))).toEqual({
      running: null,
      reached: 0,
      months: 0,
    });
  });

  it('knows the 29th of February', () => {
    const books = [book(100, '2028-02-29'), book(100, '2028-03-01')];
    const byMonth = periodOf(2028, ...books).booksByMonth.all;
    expect(byMonth.slice(0, 3)).toEqual([0, 1, 1]);
    // On the leap day February still runs; the day after it is over.
    expect(tallyMonths(byMonth, 2, 2028, new Date(2028, 1, 29)).months).toBe(1);
    expect(tallyMonths(byMonth, 2, 2028, new Date(2028, 2, 1)).months).toBe(2);
    expect(tallyMonths(byMonth, 1, 2028, new Date(2028, 1, 29))).toEqual({
      running: 1,
      reached: 1,
      months: 2,
    });
  });

  it('counts a book each time it was finished, and pages only of books that have them', () => {
    const books = [
      book(150, '2026-04-02', '2026-04-20'),
      book(null, '2026-04-03'),
      book(400, '2026-05-01'),
    ];
    const period = periodOf(2026, ...books);
    const today = new Date(2026, 5, 15);
    expect(tallyMonths(period.booksByMonth.all, 3, 2026, today)).toMatchObject({ reached: 1 });
    expect(period.booksByMonth.all[3]).toBe(3);
    expect(period.pagesByMonth.all[3]).toBe(300);
    expect(tallyMonths(period.pagesByMonth.all, 300, 2026, today)).toMatchObject({ reached: 2 });
    expect(tallyMonths(period.pagesByMonth.all, 301, 2026, today)).toMatchObject({ reached: 1 });
    // The months add up to what the yearly goal counts.
    const sum = (months: readonly number[]) => months.reduce((total, n) => total + n, 0);
    expect(sum(period.booksByMonth.all)).toBe(period.metrics.finishedBooks);
    expect(sum(period.pagesByMonth.all)).toBe(period.metrics.finishedPages);
  });
});
