import { describe, expect, it } from 'vitest';
import { YearlyChallenge } from '../../src/model/yearly-challenge';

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
