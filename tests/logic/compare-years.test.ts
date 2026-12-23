import { describe, expect, it } from 'vitest';
import { BookStatus } from '../../src/core/constants/enums/enums';
import { compareYears } from '../../src/logic/statistics/compare-years';
import { computeStatistics } from '../../src/logic/statistics/compute-statistics';
import { goalPace } from '../../src/logic/statistics/goal-pace';
import { Book } from '../../src/model/book';
import { DartDateTime } from '../../src/model/dart-date-time';
import { Reading } from '../../src/model/reading';

const date = (s: string) => DartDateTime.parse(s);
const book = (id: number, finishes: string[], pages = 100) =>
  new Book({
    id,
    title: `T${id}`,
    author: 'A',
    status: BookStatus.read,
    pages,
    readings: finishes.map((f) => new Reading(null, date(f), null)),
    dateAdded: date('2020-01-01'),
    dateModified: date('2020-01-01'),
  });

describe('goalPace', () => {
  it.each([
    // Half of a common year has passed on the morning of July 2 (182 of 365 days).
    [27, 52, new Date(2026, 6, 2), 1],
    [26, 52, new Date(2026, 6, 2), 0],
    [25, 52, new Date(2026, 6, 2), 0],
    [24, 52, new Date(2026, 6, 2), -1],
    [0, 365, new Date(2026, 0, 1), 0],
    [0, 365, new Date(2026, 11, 31), -364],
    [0, 366, new Date(2028, 11, 31), -365],
    [5, 12, new Date(2026, 0, 1), 5],
  ])('%i of %i on %s: %i', (actual, target, today, pace) => {
    expect(goalPace(actual, target, today)).toBe(pace);
  });
});

describe('compareYears', () => {
  const result = computeStatistics([
    book(1, ['2026-01-10', '2025-01-31']),
    book(2, ['2026-06-15'], 300),
    book(3, ['2025-06-15']),
    book(4, ['2025-06-16']),
    book(5, ['2025-12-31']),
    book(6, ['2024-06-01']),
  ]);

  it('counts both years up to the same day while one is not over', () => {
    const c = compareYears(result, 2026, 2025, new Date(2026, 5, 15));
    expect(c.soFar).toEqual([2, 2]);
    expect(c.periods.map((p) => p.metrics.finishedBooks)).toEqual([2, 4]);
    expect(c.periods.map((p) => p.metrics.finishedPages)).toEqual([400, 400]);
    expect(c.months[0]).toEqual([1, 1]);
    expect(c.months[5]).toEqual([1, 2]);
    expect(c.months[11]).toEqual([0, 1]);
  });

  it('two finished years need no such count', () => {
    expect(compareYears(result, 2025, 2024, new Date(2026, 5, 15)).soFar).toBeNull();
  });
});
