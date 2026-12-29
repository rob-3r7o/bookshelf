import { describe, expect, it } from 'vitest';
import { Book } from '../../src/model/book';
import { BookFormat, BookStatus } from '../../src/core/constants/enums/enums';
import { DartDateTime } from '../../src/model/dart-date-time';
import { Reading } from '../../src/model/reading';
import {
  computeStatistics,
  occurrencesForYear,
  statisticsForYear,
} from '../../src/logic/statistics/compute-statistics';
import { ReadingTime } from '../../src/model/reading-time';

const date = (s: string) => DartDateTime.parse(s);
const read = (finish: string | null, start: string | null = null, ms: number | null = null) =>
  new Reading(
    start ? date(start) : null,
    finish ? date(finish) : null,
    ms === null ? null : ReadingTime.fromMilliSeconds(ms),
  );
function book(id: number, overrides: Partial<ConstructorParameters<typeof Book>[0]> = {}): Book {
  return new Book({
    id,
    title: `Title ${id}`,
    author: `Author ${id}`,
    status: BookStatus.read,
    readings: [],
    dateAdded: date('2020-01-01'),
    dateModified: date('2020-01-01'),
    ...overrides,
  });
}

describe('computeStatistics', () => {
  it('matches the hand-calculated All versus dated oracle and preserves duplicate occurrences', () => {
    const a = book(1, {
      pages: 100,
      rating: 40,
      hasCover: true,
      readings: [read('2026-01-02'), read('2026-01-02')],
    });
    const b = book(2, { pages: 200, rating: 20 });
    const c = book(3, { pages: 300, rating: 50, readings: [read(null, '2026-01-03')] });
    const d = book(4, { status: BookStatus.inProgress, readings: [read('2026-01-04')] });
    const e = book(5, { deleted: true, readings: [read('2026-01-04')] });
    const input = [a, b, c, d, e];
    const result = computeStatistics(input);
    expect(result.statusCounts).toEqual({ 0: 3, 1: 1, 2: 0, 3: 0 });
    expect(result.years).toEqual([2026]);
    expect([result.all.metrics.finishedBooks, result.all.metrics.finishedPages]).toEqual([3, 400]);
    expect(result.all.metrics.averageRating.value).toBe(3.8);
    expect(result.all.metrics.averagePages.value).toBe(175);
    const year = statisticsForYear(result, 2026);
    expect([year.metrics.finishedBooks, year.metrics.finishedPages]).toEqual([2, 200]);
    expect([year.metrics.averageRating.value, year.metrics.averagePages.value]).toEqual([4, 100]);
    expect(year.booksByMonth.all).toHaveLength(12);
    expect(year.pagesByMonth.all).toHaveLength(12);
    expect([year.booksByMonth.all[0], year.pagesByMonth.all[0]]).toEqual([2, 200]);
    expect(occurrencesForYear(result, 2026)).toEqual([
      {
        bookId: 1,
        title: a.title,
        author: a.author,
        rating: 40,
        finishDate: a.readings[0]!.finishDate,
        readingIndex: 0,
        originalIndex: 0,
      },
      {
        bookId: 1,
        title: a.title,
        author: a.author,
        rating: 40,
        finishDate: a.readings[1]!.finishDate,
        readingIndex: 1,
        originalIndex: 1,
      },
    ]);
    expect(result.coverById.get(1)).toBe(true);
    expect(occurrencesForYear(result, 2025)).toEqual([]);
    expect(input).toEqual([a, b, c, d, e]);
  });

  it('uses custom signed milliseconds for averages and records before formatting', () => {
    const negative = book(1, { readings: [read('2026-01-01', '2025-01-01', -60_000)] });
    const sole = computeStatistics([negative]);
    for (const metrics of [sole.all.metrics, statisticsForYear(sole, 2026).metrics]) {
      expect(metrics.averageReadingTime.value).toBe(-60_000);
      expect(metrics.fastestBook?.value).toBe(-60_000);
      expect(metrics.slowestBook?.value).toBe(-60_000);
      for (const value of [
        metrics.averageReadingTime.value,
        metrics.fastestBook?.value,
        metrics.slowestBook?.value,
      ]) {
        expect(ReadingTime.fromMilliSeconds(value!).format()).toBe('23 hours 59 minutes');
      }
    }
    const mixed = computeStatistics([
      negative,
      book(2, { readings: [read('2026-01-02', null, 120_000)] }),
    ]);
    expect(mixed.all.metrics.averageReadingTime.value).toBe(30_000);
    expect(mixed.all.metrics.fastestBook?.bookId).toBe(1);
    expect(mixed.all.metrics.slowestBook?.bookId).toBe(2);
  });

  it('rounds the 4.05 mean directly to one decimal for All and the finish year', () => {
    const result = computeStatistics([
      book(1, { rating: 40, readings: Array.from({ length: 9 }, () => read('2026-01-01')) }),
      book(2, { rating: 45, readings: [read('2026-01-02')] }),
    ]);
    for (const period of [result.all, statisticsForYear(result, 2026)]) {
      expect(period.metrics.averageRating).toEqual({ sum: 40.5, count: 10, value: 4 });
    }
  });

  it('gives the same average rating whatever the order of the books', () => {
    const ratings = [31, 31, 31, 33];
    const readings = [read('2026-01-02')];
    const averages = ratings.map((_, turn) => {
      const order = [...ratings.slice(turn), ...ratings.slice(0, turn)];
      const result = computeStatistics(order.map((rating, i) => book(i + 1, { rating, readings })));
      return [result.all, statisticsForYear(result, 2026)].map((p) => p.metrics.averageRating);
    });
    for (const both of averages)
      for (const average of both) expect(average).toEqual({ sum: 12.6, count: 4, value: 3.1 });
  });

  it('places books and pages in the exact month and format across years', () => {
    const result = computeStatistics([
      book(1, {
        bookFormat: BookFormat.paperback,
        pages: 10,
        readings: [read('2026-01-01'), read('2025-01-31')],
      }),
      book(2, { bookFormat: BookFormat.hardcover, pages: 20, readings: [read('2026-03-01')] }),
      book(3, { bookFormat: BookFormat.ebook, pages: -30, readings: [read('2026-07-01')] }),
      book(4, { bookFormat: BookFormat.audiobook, pages: 40, readings: [read('2026-12-31')] }),
    ]);
    for (const [period, januaryBooks, januaryPages] of [
      [result.all, 2, 20],
      [statisticsForYear(result, 2026), 1, 10],
    ] as const) {
      expect(period.booksByMonth).toEqual({
        all: [januaryBooks, 0, 1, 0, 0, 0, 1, 0, 0, 0, 0, 1],
        byFormat: {
          [BookFormat.paperback]: [januaryBooks, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
          [BookFormat.hardcover]: [0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0],
          [BookFormat.ebook]: [0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0],
          [BookFormat.audiobook]: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1],
        },
      });
      expect(period.pagesByMonth).toEqual({
        all: [januaryPages, 0, 20, 0, 0, 0, -30, 0, 0, 0, 0, 40],
        byFormat: {
          [BookFormat.paperback]: [januaryPages, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
          [BookFormat.hardcover]: [0, 0, 20, 0, 0, 0, 0, 0, 0, 0, 0, 0],
          [BookFormat.ebook]: [0, 0, 0, 0, 0, 0, -30, 0, 0, 0, 0, 0],
          [BookFormat.audiobook]: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 40],
        },
      });
    }
  });

  it('keeps zero samples distinct from absent ones', () => {
    const result = computeStatistics([
      book(1, { pages: 0, rating: 0, readings: [read('2030-03-01', null, 0)] }),
      book(2, { pages: 30, readings: [read('2030-03-01')] }),
    ]);
    const year = statisticsForYear(result, 2030);
    expect(year.metrics.averagePages.value).toBe(15);
    expect(year.metrics.averageRating.value).toBe(0);
    expect(year.metrics.averageReadingTime.value).toBe(0);
    expect(year.metrics.shortestBook?.bookId).toBe(2);
    expect(statisticsForYear(result, 2026).metrics.averagePages.value).toBeNull();
  });
});

describe('statistics edge rules', () => {
  it('uses the first row for equal extrema and excludes non-read statuses and trash', () => {
    const first = book(1, { pages: 100, readings: [read('2026-03-01', null, 0)] });
    const second = book(2, { pages: 100, readings: [read('2026-03-02', null, 0)] });
    const result = computeStatistics([
      first,
      second,
      book(3, { status: BookStatus.forLater, readings: [read('2026-03-03')] }),
      book(4, { status: BookStatus.unfinished, readings: [read('2026-03-04')] }),
      book(5, { deleted: true, readings: [read('2026-03-05')] }),
    ]);
    expect(result.statusCounts).toEqual({ 0: 2, 1: 0, 2: 1, 3: 1 });
    const m = result.all.metrics;
    for (const winner of [m.longestBook, m.shortestBook, m.fastestBook, m.slowestBook]) {
      expect(winner?.bookId).toBe(1);
      expect(winner?.readingIndex).toBe(0);
    }
    expect(result.occurrencesByYear.get(2026)).toHaveLength(2);
  });

  it('keeps incomplete readings out of totals, but in All averages, length and custom time', () => {
    const noReading = book(1, { pages: 40, rating: 10 });
    const incomplete = book(2, { pages: 80, rating: 30, readings: [read(null, null, -60_000)] });
    const result = computeStatistics([noReading, incomplete]);
    expect(result.years).toEqual([]);
    expect(result.all.metrics.finishedBooks).toBe(1);
    expect(result.all.metrics.finishedPages).toBe(40);
    expect(result.all.metrics.averagePages.value).toBe(60);
    expect(result.all.metrics.averageRating.value).toBe(2);
    expect(result.all.metrics.averageReadingTime.value).toBe(-60_000);
    expect(result.all.metrics.longestBook?.bookId).toBe(2);
    expect(statisticsForYear(result, 2026).metrics.finishedBooks).toBe(0);
  });

  it('attributes to represented finish fields, preserving future sparse years and edited metadata', () => {
    const cross = book(1, {
      pages: -100,
      rating: 40,
      bookFormat: BookFormat.ebook,
      readings: [
        read('2026-01-01T00:30+01:00', '2025-12-30T00:00:00Z'),
        read('2032-02-29T00:00:00Z'),
      ],
    });
    const result = computeStatistics([cross]);
    expect(result.years).toEqual([2032, 2025]);
    expect(statisticsForYear(result, 2025).pagesByMonth.byFormat[BookFormat.ebook][11]).toBe(-100);
    expect(statisticsForYear(result, 2032).booksByMonth.all[1]).toBe(1);
    expect(result.all.metrics.finishedPages).toBe(-200);
    expect(result.all.metrics.averagePages.value).toBe(-100);
    expect(occurrencesForYear(result, 2026)).toEqual([]);
    const changed = computeStatistics([cross.copyWith({ pages: 50, rating: 50, hasCover: true })]);
    expect(changed.all.metrics.finishedPages).toBe(100);
    expect(result.all.metrics.averageRating.value).toBe(4);
    expect(changed.all.metrics.averageRating).toEqual({ sum: 10, count: 2, value: 5 });
    for (const year of [2025, 2032]) {
      expect(statisticsForYear(result, year).metrics.averageRating.value).toBe(4);
      expect(statisticsForYear(changed, year).metrics.averageRating.value).toBe(5);
      expect(occurrencesForYear(changed, year)[0]?.rating).toBe(50);
    }
    expect(changed.coverById.get(1)).toBe(true);
    expect(result.coverById.get(1)).toBe(false);
  });

  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const transitions = new Map([
    ['UTC', { spring: '2026-03-29', next: '2026-03-30', fall: '2026-10-25', observesDst: false }],
    [
      'Europe/Rome',
      { spring: '2026-03-29', next: '2026-03-30', fall: '2026-10-25', observesDst: true },
    ],
    [
      'America/Los_Angeles',
      { spring: '2026-03-08', next: '2026-03-09', fall: '2026-11-01', observesDst: true },
    ],
  ]).get(zone);

  if (transitions) {
    const { spring, next, fall, observesDst } = transitions;
    // On the fall transition day these end 23.5 and 24.5 hours after midnight.
    it.each([
      [spring + 'T00:00', next + 'T00:00', observesDst ? 1 : 2],
      [fall + 'T00:00', fall + 'T22:30', 1],
      [fall + 'T00:00', fall + 'T23:30', observesDst ? 2 : 1],
    ] as const)('counts elapsed whole days plus one from %s to %s', (start, finish, days) => {
      const result = computeStatistics([book(1, { readings: [read(finish, start)] })]);
      for (const { metrics } of [result.all, statisticsForYear(result, 2026)]) {
        expect(metrics.averageReadingTime.value).toBe(days * 86_400_000);
        expect(metrics.fastestBook?.value).toBe(days * 86_400_000);
      }
    });
  }

  it('keeps reversed durations signed', () => {
    const reversed = book(1, { readings: [read('2026-03-01T00:00:00Z', '2026-03-05T00:00:00Z')] });
    const forward = book(2, { readings: [read('2026-03-02T00:00Z', '2026-03-01T00:00Z')] });
    const result = computeStatistics([reversed, forward]);
    expect(result.all.metrics.fastestBook?.value).toBe(-3 * 86_400_000);
    expect(result.all.metrics.slowestBook?.value).toBe(2 * 86_400_000);
    expect(result.all.metrics.averageReadingTime.value).toBe(-43_200_000);
    for (const year of result.years) {
      expect(occurrencesForYear(result, year)).toHaveLength(
        statisticsForYear(result, year).metrics.finishedBooks,
      );
    }
  });

  it('rounds negative imported averages away from zero at half steps', () => {
    const result = computeStatistics([
      book(1, { pages: -1, rating: -10 }),
      book(2, { pages: -2, rating: -15 }),
    ]);
    expect(result.all.metrics.averagePages.value).toBe(-2);
    expect(result.all.metrics.averageRating.value).toBe(-1.3);
  });

  it('does not sort or alter the supplied books and readings', () => {
    const readings = Object.freeze([read('2024-01-01'), read('2030-01-01')]);
    const first = book(1, { readings: readings as Reading[] });
    const second = book(2, { readings: [read('2026-01-01')] });
    const input = Object.freeze([first, second]);
    const result = computeStatistics(input);
    expect(result.years).toEqual([2030, 2026, 2024]);
    expect(first.readings).toEqual(readings);
    expect(input).toEqual([first, second]);
    expect(Object.isFrozen(result.years)).toBe(true);
    expect(Object.isFrozen(result.all.booksByMonth.all)).toBe(true);
  });
});
