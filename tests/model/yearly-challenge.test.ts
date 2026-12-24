import { describe, expect, it } from 'vitest';
import { MAX_GOAL, YearlyChallenge } from '../../src/model/yearly-challenge';

describe('YearlyChallenge', () => {
  it('round-trips with nullable targets', () => {
    for (const json of [
      { year: 2026, books: 30, pages: 9000 },
      { year: 2025, books: null, pages: 5000 },
      { year: 2024, books: 12, pages: null },
    ]) {
      expect(YearlyChallenge.fromJSON(json).toJSON()).toEqual(json);
      expect(JSON.stringify(YearlyChallenge.fromJSON(json))).toBe(JSON.stringify(json));
    }
  });
  it('requires a year', () => {
    expect(() => YearlyChallenge.fromJSON({ books: 1, pages: 2 })).toThrow();
  });
});

describe('YearlyChallenge monthly goal', () => {
  const year = { year: 2026, books: 30, pages: null };
  const read = (monthly: unknown) => YearlyChallenge.fromJSON({ ...year, monthly });

  it('is the last key, and is written only when one of its targets is set', () => {
    for (const monthly of [
      { books: 2, pages: 500 },
      { books: null, pages: 500 },
      { books: 1, pages: null },
      { books: MAX_GOAL, pages: MAX_GOAL },
    ]) {
      const text = JSON.stringify({ ...year, monthly });
      expect(JSON.stringify(read(monthly))).toBe(text);
    }
    // Keys in another order come out in ours.
    expect(JSON.stringify(read({ pages: 5, books: 1 }))).toBe(
      '{"year":2026,"books":30,"pages":null,"monthly":{"books":1,"pages":5}}',
    );
    for (const monthly of [undefined, null, { books: null, pages: null }])
      expect(JSON.stringify(read(monthly))).toBe(JSON.stringify(year));
    expect(JSON.stringify(new YearlyChallenge(2026, 30, null))).toBe(JSON.stringify(year));
  });

  it('never makes a goal unreadable: a damaged value is not set', () => {
    for (const monthly of [
      0,
      12,
      'two',
      true,
      [],
      [2, 500],
      {},
      { books: 0, pages: 0 },
      { books: -1, pages: 1.5 },
      { books: '2', pages: true },
      { books: MAX_GOAL + 1, pages: {} },
    ]) {
      const goal = read(monthly);
      expect(goal.monthly, JSON.stringify(monthly)).toBeNull();
      expect(goal.toJSON()).toEqual(year);
    }
    expect(read({ books: 3, pages: 'x' }).monthly).toEqual({ books: 3, pages: null });
    expect(read({ books: -3, pages: 40, more: 1 }).monthly).toEqual({ books: null, pages: 40 });
  });

  it('keeps the yearly values as strict as they were', () => {
    const monthly = { books: 1, pages: 1 };
    expect(() => YearlyChallenge.fromJSON({ year: '2026', monthly })).toThrow();
    expect(() => YearlyChallenge.fromJSON({ year: 2026, books: 1.5, monthly })).toThrow();
    expect(() => YearlyChallenge.fromJSON({ year: 2026, pages: '5', monthly })).toThrow();
  });

  it('cannot be built with a target the app would not read', () => {
    const goal = new YearlyChallenge(2026, 1, null, { books: 0, pages: 5 });
    expect(goal.monthly).toEqual({ books: null, pages: 5 });
    expect(new YearlyChallenge(2026, 1, null, { books: 0.5, pages: 0 }).monthly).toBeNull();
  });
});
