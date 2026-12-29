// Joining the lists of a book: how many equal entries stay, readings one to one, progress around a
// rereading, long histories (plans/codex/out/P13-2-review1.md, points 2, 3 and 7).
import { describe, expect, it } from 'vitest';
import {
  joinLists,
  joinProgress,
  QUOTES,
  READINGS,
  TAGS,
} from '../../../src/core/helpers/merge/join-lists';
import { Reading } from '../../../src/model/reading';
import { ReadingTime } from '../../../src/model/reading-time';
import type { ProgressEntry } from '../../../src/model/progress-entry';
import { progress, progressTexts, quote, readings } from './books';

const times = (text: string, n: number): string[] => Array<string>(n).fill(text);
const lasted = (reading: Reading | undefined, ms: number) =>
  new Reading(reading?.startDate, reading?.finishDate, ReadingTime.fromMilliSeconds(ms));
const texts = (list: readonly Reading[]) => list.map((r) => r.toString()).sort();
/** Both ways round, which must be the same. */
function joinReadings(a: Reading[], b: Reading[], base?: Reading[]) {
  const joined = texts(joinLists(READINGS, a, b, base));
  expect(texts(joinLists(READINGS, b, a, base))).toEqual(joined);
  return joined;
}

describe('equal entries', () => {
  it('without a base the larger number stays', () => {
    for (const x of [0, 1, 2, 3])
      for (const y of [0, 1, 2, 3])
        expect(joinLists(TAGS, times('a', x), times('a', y))).toHaveLength(Math.max(x, y));
  });

  it('with one, each side adds and removes as many as it did', () => {
    for (const n of [0, 1, 2, 3])
      for (const x of [0, 1, 2, 3])
        for (const y of [0, 1, 2, 3]) {
          const kept = Math.min(n, x, y) + Math.max(x - n, y - n, 0);
          expect(
            joinLists(TAGS, times('a', x), times('a', y), times('a', n)),
            `${n}: ${x} and ${y}`,
          ).toHaveLength(kept);
          const entry = (k: number) => progress(...times('1:10', k));
          expect(joinProgress(entry(x), entry(y), entry(n)), `${n}: ${x}, ${y}`).toHaveLength(kept);
        }
  });
});

describe('readings', () => {
  it('two on the same day stay two', () => {
    const twice = readings('3-3', '3-3');
    expect(joinReadings([], twice)).toEqual(texts(twice));
    expect(joinReadings(readings('3-3'), twice)).toEqual(texts(twice));
  });

  it('one that is known only by its time is no other one with that time', () => {
    const dated = lasted(readings('1-5')[0], 5000);
    const undated = lasted(undefined, 5000);
    expect(joinReadings([dated], [undated])).toEqual(texts([dated, undated]));
  });

  it('one entry completes one entry', () => {
    expect(joinReadings(readings('1-'), readings('1-5', '1-6'))).toEqual(
      texts(readings('1-5', '1-6')),
    );
    expect(joinReadings(readings('1-', '1-'), readings('1-5'))).toEqual(
      texts(readings('1-', '1-5')),
    );
  });

  it('with a base: a finish and a correction, each on its side', () => {
    const base = readings('1-', '10-12');
    expect(joinReadings(readings('1-5', '10-12'), readings('1-'), base)).toEqual(
      texts(readings('1-5')),
    );
    // The same finish noted twice, once as a change and once as an entry of its own.
    expect(joinReadings(readings('1-5'), readings('1-5', '1-'), readings('1-'))).toEqual(
      texts(readings('1-5')),
    );
  });

  it('with a base a side that did nothing takes the other exactly', () => {
    const base = readings('1-5', '1-');
    const other = [lasted(readings('1-')[0], 7)];
    expect(joinLists(READINGS, base, other, base)).toEqual(other);
    expect(joinLists(READINGS, other, base, base)).toBe(other);
  });
});

it('the same quote keeps its earliest date, whichever side has it', () => {
  const [a, b] = [quote('Q', 1, '2026-01-05'), quote('Q', 1, '2026-01-02')];
  expect(joinLists(QUOTES, [a], [b])).toEqual([b]);
  expect(joinLists(QUOTES, [b], [a])).toEqual([b]);
  // Not the one without a page.
  const some = joinLists(QUOTES, [a], [quote('Q', null, '2026-01-01'), b]);
  expect(some).toHaveLength(2);
});

describe('progress', () => {
  function join(a: readonly ProgressEntry[], b: readonly ProgressEntry[], base?: ProgressEntry[]) {
    const joined = joinProgress(a, b, base);
    expect(progressTexts({ progress: joinProgress(b, a, base) })).toEqual(
      progressTexts({ progress: joined }),
    );
    return progressTexts({ progress: joined });
  }

  it('a mark of the reading before stays before its end', () => {
    // Read to the end on both; one has begun again on the same day.
    expect(join(progress('1:10', '2:end', '2:5'), progress('1:10', '2:100'))).toEqual([
      '1:10',
      '2:100',
      '2:end',
      '2:5',
    ]);
    // Twice begun again.
    expect(
      join(progress('1:10', '4:end', '4:5', '9:end', '9:7'), progress('1:10', '3:90', '7:60')),
    ).toEqual(['1:10', '3:90', '4:end', '4:5', '7:60', '9:end', '9:7']);
  });

  it('a mark that the other side has after its end is that one, not a second', () => {
    expect(join(progress('1:end', '1:10'), progress('1:10', '3:5'))).toEqual([
      '1:end',
      '1:10',
      '3:5',
    ]);
  });

  it('of one day the furthest mark is the last one', () => {
    expect(join(progress('1:10', '2:80'), progress('1:10', '2:60'))).toEqual([
      '1:10',
      '2:60',
      '2:80',
    ]);
  });

  it('with a base: a corrected mark replaces the old one, a removed end is gone', () => {
    const base = [...progress('1:10', '2:20', '3:end', '3:5')];
    expect(
      join(progress('1:10', '2:25', '3:end', '3:5'), progress('1:10', '2:20', '4:9'), base),
    ).toEqual(['1:10', '2:25', '4:9']);
  });

  const DAY_ONE = Date.UTC(1990, 0, 1);
  const long = (n: number, value: (i: number) => number, perDay = 1): ProgressEntry[] =>
    Array.from({ length: n }, (_, i) => ({
      day: new Date(DAY_ONE + Math.floor(i / perDay) * 86_400_000).toISOString().slice(0, 10),
      unit: 'page',
      value: value(i),
    }));
  const counts = (list: readonly ProgressEntry[]) => {
    const all = new Map<string, number>();
    for (const e of list) {
      const key = `${e.day} ${e.unit} ${e.value}`;
      all.set(key, (all.get(key) ?? 0) + 1);
    }
    return all;
  };

  it.each([
    ['one a day', 1],
    ['many on one day', 5000],
    ['all on one day', 20_000],
  ])('long histories are fast and complete: %s', (_, perDay) => {
    const a = long(20_000, (i) => i % 977, perDay);
    const b = long(20_000, (i) => (i * 7) % 1009, perDay);
    const started = performance.now();
    const joined = joinProgress(a, b);
    const again = joinProgress(joined, b);
    expect(performance.now() - started).toBeLessThan(2000);
    expect(again).toBe(joined);
    expect(joinProgress(b, a)).toEqual(joined);
    // Everything of both, and what is equal once.
    const [inA, inB] = [counts(a), counts(b)];
    const wanted = new Map(inA);
    for (const [key, n] of inB) wanted.set(key, Math.max(n, inA.get(key) ?? 0));
    expect(counts(joined)).toEqual(wanted);
    expect(joinProgress(a, b, a)).toBe(b);
  });
});
