// Two or three devices change the same book at random, and are merged with the version both came from, or
// without it: the result is the same on both, and nothing that was written is lost. What must be
// there is counted here on its own, not with the code of the merge.
import { expect, it } from 'vitest';
import { mergeBook, showVersion, withoutVersion } from '../../../src/core/helpers/merge/merge-book';
import { sortReadings, TAG_SEPARATOR, type Book } from '../../../src/model/book';
import { sortedGenres } from '../../../src/model/book-genre';
import type { OtherVersion } from '../../../src/model/other-version';
import type { Reading } from '../../../src/model/reading';
import type { ProgressEntry } from '../../../src/model/progress-entry';
import { book, day, hasEach, progress, quote, random, readings, type Random } from './books';

const READ = ['1-', '1-5', '1-6', '3-', '3-3', '-5'];
/** Two of them are the same genre. */
const GENRES = ['g:fantasy', 'c:Epic', 'c:epic'] as const;
const NOTES = [null, 'x', 'y', 'z', 'w'];

/** One thing a reader does. */
function step(r: Random, b: Book, onlyReads: boolean): Book {
  const without = <T>(list: readonly T[]) => {
    const at = r.below(list.length);
    return list.filter((_, i) => i !== at);
  };
  const last = b.progress.at(-1);
  const today = last ? Number(last.day.slice(8)) + r.below(2) : 1 + r.below(3);
  const version = b.versions.length > 0 ? r.pick(b.versions) : null;
  const changed = day(1 + r.below(6));
  const read = () =>
    b.copyWith({
      progress: [...b.progress, ...progress(`${today}:${r.pick(['10', '20', '30', 'end'])}`)],
    });
  const done = onlyReads
    ? read()
    : r.pick([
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
        () => b.copyWith({ genres: sortedGenres([...b.genres, r.pick(GENRES)]) }),
        () => b.copyWith({ genres: without(b.genres) }),
        read,
        () => b.copyWith({ progress: without(b.progress) }),
      ])();
  return r.chance(0.7) ? done.copyWith({ dateModified: changed }) : done;
}
// In the order in which the database gives them.
const readings2 = (own: readonly Reading[], text: string) =>
  sortReadings([...own, ...readings(text)]);
const steps = (r: Random, b: Book, most: number): Book => {
  // Sometimes only marks of progress: several on a day, on each side of an end, are rare otherwise.
  const onlyReads = r.chance(0.3);
  let out = b;
  for (let n = r.below(most + 1); n > 0; n--) out = step(r, out, onlyReads);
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

/** The same, after what is equal on both sides was brought together. */
function fewestReadings(as: readonly Reading[], bs: readonly Reading[]): number {
  const left = [...bs];
  const own = as.filter((a) => {
    const at = left.findIndex((b) => b.toString() === a.toString());
    if (at >= 0) left.splice(at, 1);
    return at < 0;
  });
  return as.length - own.length + fewest(own, left);
}
/** The fewest readings that say all of both lists, by trying every way to bring them together. */
function fewest(as: readonly Reading[], bs: readonly Reading[]): number {
  const [first, ...others] = as;
  if (!first) return bs.length;
  let best = 1 + fewest(others, bs);
  const own = first.toString().split('|');
  bs.forEach((b, at) => {
    const its = b.toString().split('|');
    const fits = own.every((part, i) => part === '' || its[i] === '' || part === its[i]);
    const shares = [0, 1].some((i) => own[i] !== '' && own[i] === its[i]);
    if (fits && (shares || first.toString() === b.toString()))
      best = Math.min(
        best,
        1 +
          fewest(
            others,
            bs.filter((_, i) => i !== at),
          ),
      );
  });
  return best;
}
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
    for (const entry of new Set(progressText(side.progress)))
      expect(
        count(progressText(result.progress), entry),
        `${where} ${entry}`,
      ).toBeGreaterThanOrEqual(count(progressText(side.progress), entry));
    expectOldMarksBefore(result, side, where);
    for (const note of notesOf(side)) expect([...notesOf(result)], where).toContain(note);
    for (const entry of new Set(progressText(side.progress))) {
      const [x, y] = [a, b].map((of) => count(progressText(of.progress), entry)) as [
        number,
        number,
      ];
      // On the day of an end one of two equal marks can be before it and the other after it.
      const most = endDays(result).has(entry.split('|')[0]!) ? x + y : Math.max(x, y);
      expect(count(progressText(result.progress), entry), `${where} ${entry}`).toBeLessThanOrEqual(
        most,
      );
    }
    expect(result.readings.length, `${where} number of readings`).toBe(
      fewestReadings(a.readings, b.readings),
    );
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
      const found = count(list(result), entry);
      const what = `${where} ${entry} ${n} ${x} ${y}`;
      const on = entry.split('|')[0]!;
      const thatDay = (side: Book) => side.progress.filter((e) => e.day === on).length;
      // Two orders of one day can contradict each other: then a mark is two. (The app writes one a
      // day.) And of equal ones each side can have removed another one: then both are gone.
      const most = [a, b].every((side) => thatDay(side) > 1) ? x + y : kept;
      const least = thatDay(base) > 1 && n > 1 ? Math.min(kept, Math.max(0, x + y - n)) : kept;
      expect(found, what).toBeGreaterThanOrEqual(least);
      expect(found, what).toBeLessThanOrEqual(most);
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
  const before = progressText(result.progress.slice(0, end));
  for (const entry of progressText(side.progress.filter((e) => e.day <= until)))
    if (!after.includes(entry)) expect(before, `${where} before the end`).toContain(entry);
}

const endDays = (b: Book) => new Set(b.progress.filter((e) => e.unit === 'end').map((e) => e.day));
/** The marks that come after an end of their own day. */
const afterEnd = (b: Book) => {
  const passed = new Set<string>();
  return progressText(
    b.progress.filter((e) => {
      if (e.unit === 'end') passed.add(e.day);
      return e.unit !== 'end' && passed.has(e.day);
    }),
  );
};
/** A mark comes after an end of its day only if somebody wrote it after one. */
function expectNoneTakenAlong(result: Book, written: readonly Book[], where: string) {
  const known = new Set(written.flatMap(afterEnd));
  for (const entry of afterEnd(result))
    expect(known.has(entry), `${where} ${entry} after an end`).toBe(true);
}

/** A copy at one place that three devices bring their changes to, one of them twice. */
function threeDevices(r: Random, base: Book, where: string) {
  const [a, b, c] = [steps(r, base, 4), steps(r, base, 4), steps(r, base, 4)];
  const both = merged(b, a, base);
  const all = merged(c, both, base);
  const later = steps(r, a, 3);
  const end = merged(later, all, a);
  expect(content(merged(all, later, a)), `${where} other way round`).toEqual(content(end));
  for (const result of [both, all, end]) {
    expectRunsInOrder(result, where);
    expectNoneTakenAlong(result, [a, b, c, later], where);
  }
  // What one device alone wrote is there for the others.
  for (const side of [a, b, c])
    for (const entry of new Set(progressText(side.progress)))
      if (!progressText(base.progress).includes(entry))
        expect(progressText(all.progress), `${where} ${entry}`).toContain(entry);
  for (const note of [a, b, c].flatMap((x) => [...notesOf(x)]))
    if (!notesOf(base).has(note)) expect([...notesOf(all)], `${where} note`).toContain(note);
  // And without a common version, one after the other. A later date alone is not written then, so
  // the next rounds can still change which text is shown and the date of the other one. It settles.
  const round = (from: Book) => [a, b, c].reduce((book, side) => merged(book, side), from);
  const joined = round(round(round(a)));
  expectNoneTakenAlong(joined, [a, b, c], where);
  for (const side of [a, b, c]) expect(mergeBook(joined, side), `${where} settles`).toBeNull();
}

/** No mark is later than the end of its reading, or earlier than the end of the one before. */
function expectRunsInOrder(b: Book, where: string) {
  const days = b.progress.map((e) => e.day);
  expect(days, `${where} days`).toEqual([...days].sort());
  expect(runsOf(b.progress).length, where).toBe(
    1 + b.progress.filter((e) => e.unit === 'end').length,
  );
}

const SEEDS = Number(process.env.MERGE_SEEDS ?? 6000);
const FIRST = Number(process.env.MERGE_FIRST ?? 1);

it('gives the same on both devices and loses nothing', () => {
  for (let seed = FIRST; seed < FIRST + SEEDS; seed++) {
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
    for (const from of [undefined, base]) expectNoneTakenAlong(merged(a, b, from), [a, b], where);
    threeDevices(r, base, where);
    expectRunsInOrder(merged(a, b), where);
    expectRunsInOrder(merged(a, b, base), where);
  }
}, 30_000);
