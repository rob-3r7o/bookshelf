// Joining the lists of a book: how many equal entries stay, readings one to one, progress around a
// rereading, long histories (plans/codex/out/P13-2-review1.md, points 2, 3 and 7).
import { describe, expect, it } from 'vitest';
import {
  coversAll,
  GENRES,
  joinLists,
  joinProgress,
  type Kind,
  QUOTES,
  READINGS,
  TAGS,
} from '../../../src/core/helpers/merge/join-lists';
import type { BookGenre } from '../../../src/model/book-genre';
import { DartDateTime } from '../../../src/model/dart-date-time';
import { Reading } from '../../../src/model/reading';
import { ReadingTime } from '../../../src/model/reading-time';
import type { ProgressEntry } from '../../../src/model/progress-entry';
import { hasEach, progress, progressTexts, quote, random, readings } from './books';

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

describe('genres', () => {
  const joinGenres = (mine: BookGenre[], theirs: BookGenre[], base: BookGenre[]) =>
    joinLists(GENRES, mine, theirs, base);

  it('stay removed when the other side only spelled one differently', () => {
    expect(joinGenres([], ['c:epic'], ['c:Epic'])).toEqual([]);
    expect(joinGenres(['c:epic'], ['g:fantasy'], ['c:Epic'])).toEqual(['g:fantasy']);
    // Both spelled it anew: one of them, the same both ways.
    for (const [a, b] of [
      ['c:epic', 'c:EPIC'],
      ['c:EPIC', 'c:epic'],
    ] as const)
      expect(joinGenres([a], [b], ['c:Epic'])).toEqual(['c:EPIC']);
  });
});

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

it('finds out whether one list says all that another says, as trying everything does', () => {
  const r = random(7);
  let covered = 0;
  for (let n = 0; n < 5000; n++) {
    const some = (most: number) =>
      Array.from({ length: r.below(most + 1) }, () => {
        const reading = readings(r.pick(['1-', '1-5', '1-6', '-5', '2-5', '2-']))[0]!;
        return r.chance(0.3) ? lasted(reading, r.pick([7, 8])) : reading;
      });
    const [whole, parts] = [some(6), some(5)];
    const wanted = hasEach(whole, parts);
    if (wanted && parts.length > 1) covered++;
    expect(
      coversAll(READINGS, whole, parts),
      `${texts(whole).join()} / ${texts(parts).join()}`,
    ).toBe(wanted);
  }
  expect(covered).toBeGreaterThan(200);
});

describe('very long lists', { timeout: 20_000 }, () => {
  const N = 10_000;
  const many = <T>(entry: (i: number) => T) => Array.from({ length: N }, (_, i) => entry(i));
  const [open, done] = [readings('1-')[0]!, readings('1-5')[0]!];
  /** Joined both ways and once more with each side, in time that grows with the length only. */
  function join<T>(kind: Kind<T>, a: readonly T[], b: readonly T[]) {
    const started = performance.now();
    const joined = joinLists(kind, a, b);
    const other = joinLists(kind, b, a);
    for (const side of [a, b]) expect(joinLists(kind, joined, side)).toBe(joined);
    joinLists(kind, a, b, []);
    joinLists(kind, a, b, a.slice(1));
    expect(performance.now() - started).toBeLessThan(5000);
    const sorted = (list: readonly T[]) => list.map(kind.key).sort();
    expect(sorted(other)).toEqual(sorted(joined));
    return joined;
  }

  it('of equal readings are joined one to one', () => {
    expect(
      join(
        READINGS,
        many(() => open),
        many(() => done),
      ),
    ).toHaveLength(N);
    // None covers the other: each pair says more than its two parts.
    const timed = many(() => lasted(open, 7));
    const joined = join(
      READINGS,
      timed,
      many(() => done),
    );
    expect(joined).toHaveLength(N);
    expect(new Set(texts(joined))).toEqual(new Set([lasted(done, 7).toString()]));
  });

  it('of readings that could all be each other lose nothing', () => {
    const a = many((i) => lasted(open, i + 1));
    const b = many((i) => new Reading(open.startDate, DartDateTime.local(2026, 1, 1 + i)));
    const joined = join(READINGS, a, b);
    const [started, finished] = [new Set<string>(), new Set<string>()];
    for (const r of joined) {
      if (r.customReadingTime)
        started.add(lasted(open, r.customReadingTime.milliSeconds).toString());
      if (r.finishDate) finished.add(new Reading(r.startDate, r.finishDate).toString());
    }
    expect(texts(a).every((text) => started.has(text))).toBe(true);
    expect(texts(b).every((text) => finished.has(text))).toBe(true);
  });

  it('of one quote on many pages lose nothing', () => {
    const a = many((i) => quote('Q', i + 1));
    const b = many((i) => quote('Q', null, `2026-01-01T10:00:${String(i).padStart(5, '0')}Z`));
    const pages = join(QUOTES, a, b).map(({ page }) => page);
    expect(new Set(pages.filter((page) => page !== null)).size).toBe(N);
    expect(pages.length).toBeGreaterThanOrEqual(N);
    join(
      QUOTES,
      a,
      a.map((q, i) => ({ ...q, added: b[i]!.added })),
    );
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
  function join(
    a: readonly ProgressEntry[],
    b: readonly ProgressEntry[],
    base?: readonly ProgressEntry[],
  ) {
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

  it('one mark that is after the end does not take the others along', () => {
    // A third device: one has begun again, two others have read on in the reading before.
    const again = progress('1:10', '2:end', '2:5');
    const readOn = progress('1:10', '2:5', '2:100');
    const wanted = ['1:10', '2:100', '2:end', '2:5'];
    expect(join(again, readOn)).toEqual(wanted);
    expect(join(again, readOn, progress('1:10'))).toEqual(wanted);
    expect(join(progress(...wanted), [...readOn])).toEqual(wanted);
    // Of two equal ones only as many as the other side has there.
    expect(join(progress('2:end', '2:5'), progress('2:5', '2:100', '2:5'))).toEqual([
      '2:5',
      '2:100',
      '2:end',
      '2:5',
    ]);
  });

  it('an end that both still have is not taken for a new one', () => {
    const base = progress('2:30', '2:end', '2:30');
    expect(
      join(progress('2:end', '2:30', '2:30'), [...base, ...progress('2:20', '2:end')], base).filter(
        (text) => text === '2:end',
      ),
    ).toHaveLength(2);
  });

  it('any number of ends', () => {
    const ends = (n: number) => long(n, () => 0, n).map((e) => ({ ...e, unit: 'end' as const }));
    const [a, b] = [ends(150_000), [...ends(150_001), ...progress('1:5')]];
    expect(joinProgress([...a, ...progress('1:7')], b)).toHaveLength(150_003);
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

describe('what a second look at the same backup must not change', () => {
  it('one that fits only one reading gets it, though another could have it too', () => {
    const joined = joinLists(READINGS, readings('1-1', '1-2'), readings('-1', '1-', '20-21'));
    expect(joined.map(String).sort()).toEqual(readings('1-1', '1-2', '20-21').map(String).sort());
  });

  it('marks of one day on both sides of an end', () => {
    const backup = progress('1:10', '1:10', '1:20');
    const first = joinProgress(progress('1:20', '1:10', '1:end', '1:10'), backup);
    expect(joinProgress(first, backup)).toBe(first);
    expect(progressTexts({ progress: first })).toEqual(['1:10', '1:20', '1:end', '1:10']);
  });

  it('pages and percent of one day: the furthest is last, when the pages are known', () => {
    const [page, percent] = [progress('1:10'), progress('1:90%')];
    const texts = (a: typeof page, b: typeof page, pages: number | null) =>
      progressTexts({ progress: joinProgress(a, b, undefined, pages) });
    expect(texts(page, percent, 100)).toEqual(['1:10', '1:90%']);
    expect(texts(percent, page, 100)).toEqual(['1:10', '1:90%']);
    expect(texts(progress('1:95'), percent, 100)).toEqual(['1:90%', '1:95']);
    expect(texts(page, percent, null)).toEqual(texts(percent, page, null));
  });
});
