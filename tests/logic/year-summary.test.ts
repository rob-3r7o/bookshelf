import { describe, expect, it, vi } from 'vitest';
import { DartDateTime } from '../../src/model/dart-date-time';
import {
  defaultSummaryOptions,
  parseSummaryOptions,
  selectYearSummary,
  summaryOptionsPath,
} from '../../src/logic/statistics/year-summary';
import type {
  FinishedOccurrence,
  StatisticsPeriod,
} from '../../src/logic/statistics/compute-statistics';

const period = { metrics: { finishedBooks: 99, finishedPages: 999 } } as StatisticsPeriod;
const occurrence = (
  id: number,
  day: number,
  rating: number | null = 40,
  index = id,
): FinishedOccurrence => ({
  bookId: id,
  title: `Title ${id}`,
  author: 'Synthetic author',
  rating,
  finishDate: DartDateTime.local(2026, 1, day),
  readingIndex: 0,
  originalIndex: index,
});
const flags = new Map([
  [1, true],
  [2, false],
]);
const select = (items: FinishedOccurrence[], patch = {}) =>
  selectYearSummary(period, items, flags, { ...defaultSummaryOptions, ...patch });

describe('year summary selector', () => {
  it('keeps totals and caps only tiles, with no image I/O', () => {
    const items = Array.from({ length: 53 }, (_, i) => occurrence(i + 1, 1, 40, i));
    const createUrl = vi.spyOn(URL, 'createObjectURL');
    const result = select(items);
    expect(select(items.slice(0, 52)).count).toBe(52);
    expect(select(items, { covers: true }).period).toBe(period);
    expect(createUrl).not.toHaveBeenCalled();
    createUrl.mockRestore();
    expect(result.period).toBe(period);
    expect(result.count).toBe(53);
    expect(result.matches).toHaveLength(53);
    expect(result.tiles).toHaveLength(52);
    expect(select([]).tiles).toHaveLength(0);
    expect(select([items[0]!]).tiles).toHaveLength(1);
  });
  it('includes negative imports and unrated books under All ratings', () => {
    const items = [occurrence(1, 1, -1), occurrence(2, 2, null), occurrence(3, 3, 5)];
    expect(select(items).matches).toEqual(items);
    expect(select(items, { covers: true }).matches).toEqual([items[0]]);
    expect(select(items, { rating: 0.5 }).matches).toEqual([items[2]]);
  });
  it('filters ratings and treats false and absent flags as coverless', () => {
    const items = [occurrence(1, 1), occurrence(2, 2), occurrence(3, 3, null)];
    expect(select(items, { covers: true }).matches.map((x) => x.bookId)).toEqual([1]);
    expect(select(items, { rating: 4.5 }).count).toBe(0);
    expect(select(items, { rating: 0 }).count).toBe(3);
  });
  it('keeps latest reread, earliest encounter on equal instant', () => {
    const items = [occurrence(1, 1, 20, 0), occurrence(1, 3, 20, 1), occurrence(1, 3, 20, 2)];
    expect(select(items, { rereads: false }).matches[0]?.originalIndex).toBe(1);
    expect(select(items).count).toBe(3);
  });
  it('sorts ratings with ascending finish ties and stable final ties', () => {
    const items = [occurrence(1, 3, 30, 0), occurrence(2, 1, 30, 1), occurrence(3, 2, 40, 2)];
    expect(
      select(items, { sort: 'rating', direction: 'desc' }).matches.map((x) => x.bookId),
    ).toEqual([3, 2, 1]);
    expect(
      select(items, { sort: 'finish', direction: 'desc' }).matches.map((x) => x.bookId),
    ).toEqual([1, 3, 2]);
    expect(
      select(items, { sort: 'title', direction: 'desc' }).matches.map((x) => x.bookId),
    ).toEqual([3, 2, 1]);
  });
  it('uses lowercase UTF-16 order and keeps encounter ties in both directions', () => {
    const items = ['éclair', 'Zebra', '!Z', 'zebra', '_A'].map((title, i) => ({
      ...occurrence(i, 1),
      title,
    }));
    for (const [direction, expected] of [
      ['asc', [2, 4, 1, 3, 0]],
      ['desc', [0, 1, 3, 4, 2]],
    ] as const) {
      expect(select(items, { sort: 'title', direction }).matches.map((x) => x.bookId)).toEqual(
        expected,
      );
    }
  });
  it('validates URL options and emits only deviations', () => {
    expect(parseSummaryOptions(new URLSearchParams('rating=5.1&sort=bad&covers=7'))).toEqual(
      defaultSummaryOptions,
    );
    expect(
      parseSummaryOptions(new URLSearchParams('rating=4.5&sort=rating&direction=desc&covers=1'))
        .rating,
    ).toBe(4.5);
    expect(summaryOptionsPath(2026, defaultSummaryOptions)).toBe('/statistics/year/2026');
  });
});
