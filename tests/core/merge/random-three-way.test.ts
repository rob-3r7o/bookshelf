// Two devices change the same book at random, and are merged with the version both came from, or
// without it: the result is the same on both, and nothing that was written is lost. What must be
// there is counted here on its own, not with the code of the merge.
import { expect, it } from 'vitest';
import { mergeBook, showVersion, withoutVersion } from '../../../src/core/helpers/merge/merge-book';
import { sortReadings, TAG_SEPARATOR, type Book } from '../../../src/model/book';
import type { OtherVersion } from '../../../src/model/other-version';
import type { Reading } from '../../../src/model/reading';
import type { ProgressEntry } from '../../../src/model/progress-entry';
import { book, day, hasEach, progress, quote, random, readings, type Random } from './books';

const READ = ['1-', '1-5', '1-6', '3-', '3-3', '-5'];
const NOTES = [null, 'x', 'y', 'z', 'w'];

/** One thing a reader does. */
function step(r: Random, b: Book): Book {
  const without = <T>(list: readonly T[]) => {
    const at = r.below(list.length);
    return list.filter((_, i) => i !== at);
  };
  const last = b.progress.at(-1);
  const today = last ? Number(last.day.slice(8)) + r.below(2) : 1 + r.below(3);
  const version = b.versions.length > 0 ? r.pick(b.versions) : null;
  const changed = day(1 + r.below(6));
  const done = r.pick([
    () => b.copyWith({ notes: r.pick(NOTES) }),
    () => b.copyWith({ notes: r.pick(NOTES) }),
    () => (version ? showVersion(b, version, changed) : b),
    () => (version ? showVersion(b, version, changed) : b),
    () => (version ? withoutVersion(b, version) : b),
    () => b.copyWith({ series: r.pick(['S', 'T']), seriesNumber: r.pick([null, 1, 2]) }),
    () => b.copyWith({ series: null, seriesNumber: null }),
    () => b.copyWith({ favourite: !b.favourite }),
    () => b.copyWith({ deleted: !b.deleted }),
    () => b.copyWith({ tags: [...b.tagList, r.pick(['a', 'b'])].join(TAG_SEPARATOR) }),
    () => b.copyWith({ tags: without(b.tagList).join(TAG_SEPARATOR) || null }),
    () => b.copyWith({ readings: readings2(b.readings, r.pick(READ)) }),
    () => b.copyWith({ readings: without(b.readings) }),
    () =>
      b.copyWith({
        quotes: [
          ...b.quotes,
          quote(r.pick(['p', 'q']), r.pick([null, 1]), `2026-01-0${1 + r.below(3)}`),
        ],
      }),
    () => b.copyWith({ quotes: without(b.quotes) }),
    () =>
      b.copyWith({
        progress: [...b.progress, ...progress(`${today}:${r.pick(['10', '20', '30', 'end'])}`)],
      }),
    () => b.copyWith({ progress: without(b.progress) }),
  ])();
  return r.chance(0.7) ? done.copyWith({ dateModified: changed }) : done;
}
// In the order in which the database gives them.
const readings2 = (own: readonly Reading[], text: string) =>
  sortReadings([...own, ...readings(text)]);
const steps = (r: Random, b: Book, most: number): Book => {
  let out = b;
  for (let n = r.below(most + 1); n > 0; n--) out = step(r, out);
  return out;
};

const count = (list: readonly string[], text: string) => list.filter((t) => t === text).length;
const progressText = (list: readonly ProgressEntry[]) =>
  list.map((e) => `${e.day}|${e.unit}|${e.value}`);
/** Everything but the numbers of the book; the lists without an order are sorted. */
const content = (b: Book) => {
  const sorted = (list: readonly unknown[]) => list.map((e) => JSON.stringify(e)).sort();
  return {
    ...b.toRow(),
    id: null,
    uuid: null,
    bs_quotes: null,
    bs_versions: null,
    tags: sorted(b.tagList),
    quotes: sorted(b.quotes),
    versions: sorted(b.versions),
  };
};
const notesOf = (b: Book) =>
  new Set([b.notes, ...b.versions.map((v) => v.values.notes)].filter((n) => n != null));

const isShown = (b: Book, { values }: OtherVersion) =>
  Object.entries(values).every(([column, value]) => (b.toRow()[column] ?? null) === value);

const isPart = (whole: readonly string[], part: readonly string[]) => {
  let found = 0;
  for (const entry of whole) if (entry === part[found]) found++;
  return found === part.length;
};
/** By run: the marks before each `end`. */
const runsOf = (list: readonly ProgressEntry[]) => {
  const runs: ProgressEntry[][] = [[]];
  for (const e of list) {
    if (e.unit === 'end') runs.push([]);
    else runs.at(-1)!.push(e);
  }
  return runs;
};

const merged = (mine: Book, theirs: Book, base?: Book) =>
  mergeBook(mine, theirs, base)?.book ?? mine;

function withoutBase(a: Book, b: Book, where: string) {
  const result = merged(a, b);
  // Where the notes say so: the trash is this library's, and with equal dates the text shown.
  const other = merged(b.copyWith({ deleted: a.deleted }), a);
  // A later date of change alone is nothing to write, nor is a version like the text that is shown.
  const undated = (x: Book) => ({
    ...content(x.copyWith({ versions: x.versions.filter((v) => !isShown(x, v)) })),
    date_modified: null,
  });
  if (a.dateModified.compareTo(b.dateModified) !== 0)
    expect(undated(other), where).toEqual(undated(result));
  for (const side of [a, b]) {
    expect(mergeBook(result, side), `${where} again`).toBeNull();
    expect(hasEach(result.readings, side.readings), `${where} readings`).toBe(true);
    expect(isPart(progressText(result.progress), progressText(side.progress)), where).toBe(true);
    expectOldMarksBefore(result, side, where);
    for (const note of notesOf(side)) expect([...notesOf(result)], where).toContain(note);
    for (const { day: on, ...rest } of side.progress) {
      // Two orders of the same day can contradict each other: then a mark is two.
      const crowded = [a, b].every((x) => x.progress.filter((e) => e.day === on).length > 1);
      const [entry] = progressText([{ day: on, ...rest }]) as [string];
      const [x, y] = [a, b].map((of) => count(progressText(of.progress), entry)) as [
        number,
        number,
      ];
      if (!crowded)
        expect(count(progressText(result.progress), entry), `${where} ${entry}`).toBe(
          Math.max(x, y),
        );
    }
    for (const tag of side.tagList)
      expect(count(result.tagList, tag), where).toBe(
        Math.max(count(a.tagList, tag), count(b.tagList, tag)),
      );
  }
}

function withBase(base: Book, a: Book, b: Book, where: string) {
  const result = merged(a, b, base);
  expect(content(merged(b, a, base)), `${where} other way round`).toEqual(content(result));
  // A side that did nothing takes the other exactly; of two dates of change the later one stays.
  const [x, y] = [a.dateModified, base.dateModified];
  const exactly = content(a.copyWith({ dateModified: x.isAfter(y) ? x : y }));
  expect(content(merged(base, a, base)), where).toEqual(exactly);
  expect(content(merged(a, base, base)), where).toEqual(exactly);
  expect(content(merged(result, result, base)), where).toEqual(content(result));

  const [old, inA, inB] = [base, a, b].map(notesOf) as [Set<unknown>, Set<unknown>, Set<unknown>];
  for (const note of new Set([...inA, ...inB]))
    if ((inA.has(note) && inB.has(note)) || !old.has(note))
      expect([...notesOf(result)], `${where} note`).toContain(note);

  const lists: ((x: Book) => string[])[] = [(x) => x.tagList, (x) => progressText(x.progress)];
  for (const list of lists)
    for (const entry of new Set([...list(a), ...list(b)])) {
      const [n, x, y] = [base, a, b].map((side) => count(list(side), entry)) as [
        number,
        number,
        number,
      ];
      const kept = Math.min(n, x, y) + Math.max(x - n, y - n, 0);
      expect(count(list(result), entry), `${where} ${entry} ${n} ${x} ${y}`).toBe(kept);
    }
  // A reading that both still have, or that one side added.
  const entries = (side: Book) => side.readings.map((x) => x.toString());
  for (const text of new Set([...entries(a), ...entries(b)])) {
    const [n, x, y] = [base, a, b].map((side) => count(entries(side), text)) as [
      number,
      number,
      number,
    ];
    if (n === 0 && x + y > 0)
      expect(
        hasEach(
          result.readings,
          [...a.readings, ...b.readings].filter((q) => q.toString() === text).slice(0, 1),
        ),
        `${where} reading ${text}`,
      ).toBe(true);
  }
}

/**
 * A side that has not begun again has all its marks up to the day of the other's first `end` in the
 * reading before it, unless the other has the same mark after it.
 */
function expectOldMarksBefore(result: Book, side: Book, where: string) {
  if (side.progress.some((e) => e.unit === 'end')) return;
  const end = result.progress.findIndex((e) => e.unit === 'end');
  if (end < 0) return;
  const until = result.progress[end]!.day;
  const after = progressText(result.progress.slice(end));
  expect(
    isPart(
      progressText(result.progress.slice(0, end)),
      progressText(side.progress.filter((e) => e.day <= until)).filter((e) => !after.includes(e)),
    ),
    `${where} marks before the end`,
  ).toBe(true);
}

/** No mark is later than the end of its reading, or earlier than the end of the one before. */
function expectRunsInOrder(b: Book, where: string) {
  const days = b.progress.map((e) => e.day);
  expect(days, `${where} days`).toEqual([...days].sort());
  expect(runsOf(b.progress).length, where).toBe(
    1 + b.progress.filter((e) => e.unit === 'end').length,
  );
}

const SEEDS = 6000;

it('gives the same on both devices and loses nothing', () => {
  for (let seed = 1; seed <= SEEDS; seed++) {
    const r = random(seed);
    const where = `seed ${seed}:`;
    const base = steps(
      r,
      book({
        notes: r.pick(NOTES),
        versions: r.chance(0.5)
          ? [{ values: { notes: r.pick(['x', 'y', 'v']) }, changed: '' }]
          : [],
      }),
      5,
    );
    const [a, b] = [steps(r, base, 4), steps(r, base, 4)];
    withoutBase(a, b, where);
    withBase(base, a, b, where);
    expectRunsInOrder(merged(a, b), where);
    expectRunsInOrder(merged(a, b, base), where);
  }
}, 30_000);
