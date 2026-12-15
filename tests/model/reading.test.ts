import { describe, expect, it } from 'vitest';
import { Reading } from '../../src/model/reading';
import { ReadingTime } from '../../src/model/reading-time';

describe('ReadingTime', () => {
  it('splits milliseconds like Dart', () => {
    const t = ReadingTime.fromMilliSeconds(((2 * 24 + 3) * 60 + 4) * 60_000 + 59_999);
    expect([t.days, t.hours, t.minutes]).toEqual([2, 3, 4]);
  });
  it('builds milliseconds from parts', () => {
    expect(ReadingTime.toMilliSeconds(1, 2, 3).milliSeconds).toBe(93_780_000);
  });
});

describe('Reading', () => {
  it.each([
    '|2026-01-27T00:00:00.000|',
    '2025-12-01T00:00:00.000|2026-01-27T00:00:00.000|',
    '2025-12-01T00:00:00.000||3600000',
    '||7200000',
    '||',
  ])('round-trips %j', (s) => {
    expect(Reading.fromString(s).toString()).toBe(s);
  });

  it('gives an empty reading for malformed parts count', () => {
    expect(Reading.fromString('').isEmpty()).toBe(true);
    expect(Reading.fromString('a|b').isEmpty()).toBe(true);
  });

  it('throws on invalid date or number, as Dart does', () => {
    expect(() => Reading.fromString('nope||')).toThrow();
    expect(() => Reading.fromString('||12a')).toThrow();
  });
});
