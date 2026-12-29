// Joining the lists of a book from two libraries (plans/sync/merge.md). Pure.
//
// Without `base` nothing is dropped, and equal entries are there as often as on the side that has
// more of them. With `base`, the version both came from, each side's additions, changes and removals
// count, entry by entry: a side that is as in `base` takes the other side's list exactly.
// The entries do not depend on which side is `mine`; the order of a list without one (tags) does.
import type { DartDateTime } from '../../../model/dart-date-time';
import type { ProgressEntry } from '../../../model/progress-entry';
import type { Quote } from '../../../model/quote';
import { Reading } from '../../../model/reading';

/** Line ends and spaces around a text are no difference. */
export const plainText = (text: string): string => text.replace(/\r\n?/g, '\n').trim();

export interface Kind<T> {
  /** All that an entry says. */
  readonly key: (entry: T) => string;
  /** Two entries that share this are the same thing, whatever else they say. */
  readonly identity: (entry: T) => string;
  /** Two entries can only be united if they share one of these. */
  readonly about: (entry: T) => readonly string[];
  /** One entry that says what both say, when they can be the same thing; the same both ways. */
  readonly unite: (a: T, b: T) => T | null;
}

/** The earlier date; '' is not known. */
const earlier = (a: string, b: string): string => (a === '' || (b !== '' && b < a) ? b : a);
/** The one of the earlier date, and of the same date always the same one. */
function firstOf<T>(a: T, b: T, date: (entry: T) => string, text: (entry: T) => string): T {
  if (date(a) !== date(b)) return earlier(date(a), date(b)) === date(a) ? a : b;
  const [ta, tb] = [text(a), text(b)];
  return ta.length !== tb.length ? (ta.length < tb.length ? a : b) : ta <= tb ? a : b;
}

const itself = (text: string) => text;
export const TAGS: Kind<string> = {
  key: itself,
  identity: itself,
  about: (tag) => [tag],
  unite: (a, b) => (a === b ? a : null),
};

/** The same passage added on two devices is one quote; its page can be missing on one side. */
export const QUOTES: Kind<Quote> = {
  key: ({ text, page, added }) => JSON.stringify([text, page, added]),
  identity: ({ text, page }) => JSON.stringify([plainText(text), page]),
  about: ({ text }) => [plainText(text)],
  unite: (a, b) =>
    plainText(a.text) === plainText(b.text) &&
    (a.page === b.page || a.page === null || b.page === null)
      ? {
          text: firstOf(
            a,
            b,
            (q) => q.added,
            (q) => q.text,
          ).text,
          page: a.page ?? b.page,
          added: earlier(a.added, b.added),
        }
      : null,
};

/** Other versions of a book: the same value is one version, from the earliest date. */
export const versionsKind = <T extends { readonly changed: string }>(
  identity: (version: T) => string,
): Kind<T> => ({
  key: (version) => JSON.stringify(version),
  identity,
  about: (version) => [identity(version)],
  unite: (a, b) =>
    identity(a) === identity(b)
      ? firstOf(
          a,
          b,
          (v) => v.changed,
          (v) => JSON.stringify(v),
        )
      : null,
});

const dateText = (date: DartDateTime | null) => date?.toIso8601String() ?? null;
const fits = <T>(a: T | null, b: T | null) => a === null || b === null || a === b;

/** A reading that was finished on one side only is one reading, not two. They share a date. */
export const READINGS: Kind<Reading> = {
  key: (reading) => reading.toString(),
  identity: (reading) => reading.toString(),
  about: ({ startDate, finishDate }) => [
    ...(startDate ? [`from ${dateText(startDate)}`] : []),
    ...(finishDate ? [`to ${dateText(finishDate)}`] : []),
  ],
  unite: (a, b) => {
    if (a.toString() === b.toString()) return a;
    const [start, otherStart] = [dateText(a.startDate), dateText(b.startDate)];
    const [finish, otherFinish] = [dateText(a.finishDate), dateText(b.finishDate)];
    const shared =
      (start !== null && start === otherStart) || (finish !== null && finish === otherFinish);
    return shared &&
      fits(start, otherStart) &&
      fits(finish, otherFinish) &&
      fits(a.customReadingTime?.milliSeconds ?? null, b.customReadingTime?.milliSeconds ?? null)
      ? new Reading(
          a.startDate ?? b.startDate,
          a.finishDate ?? b.finishDate,
          a.customReadingTime ?? b.customReadingTime,
        )
      : null;
  },
};

/** The same entries in the same order. */
export const sameList = <T>(kind: Kind<T>, a: readonly T[], b: readonly T[]): boolean =>
  a === b || (a.length === b.length && a.every((entry, i) => kind.key(entry) === kind.key(b[i]!)));

/** The places of the entries that share a name, by that name. */
function placesBy<T>(
  list: readonly T[],
  places: Iterable<number>,
  names: (entry: T) => readonly string[],
): Map<string, number[]> {
  const found = new Map<string, number[]>();
  for (const at of places)
    for (const name of names(list[at]!)) {
      const others = found.get(name);
      if (others) others.push(at);
      else found.set(name, [at]);
    }
  return found;
}

const byText = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

/** Which entry is which, each once, as places in both lists. The same whichever list is first. */
function pairUp<T>(kind: Kind<T>, as: readonly T[], bs: readonly T[]): Map<number, number> {
  const pairs = new Map<number, number>();
  const leftA = new Set(as.keys());
  const leftB = new Set(bs.keys());
  const pair = (i: number, j: number) => {
    pairs.set(i, j);
    leftA.delete(i);
    leftB.delete(j);
  };
  // What is equal in every way, then what is the same thing for certain.
  for (const name of [kind.key, kind.identity]) {
    if (leftA.size === 0 || leftB.size === 0) return pairs;
    const inOrder = (list: readonly T[], places: number[]) =>
      places.sort((x, y) => byText(kind.key(list[x]!), kind.key(list[y]!)));
    const others = placesBy(bs, leftB, (entry) => [name(entry)]);
    for (const [text, places] of placesBy(as, leftA, (entry) => [name(entry)])) {
      const partners = inOrder(bs, others.get(text) ?? []);
      inOrder(as, places)
        .slice(0, partners.length)
        .forEach((i, n) => pair(i, partners[n]!));
    }
  }
  // Then what can be.
  const possible: { i: number; j: number; name: string }[] = [];
  const others = placesBy(bs, leftB, kind.about);
  for (const i of leftA)
    for (const j of new Set(kind.about(as[i]!).flatMap((name) => others.get(name) ?? [])))
      if (kind.unite(as[i]!, bs[j]!) !== null)
        possible.push({
          i,
          j,
          name: JSON.stringify([kind.key(as[i]!), kind.key(bs[j]!)].sort(byText)),
        });
  possible.sort((x, y) => byText(x.name, y.name));
  for (const { i, j } of possible) if (leftA.has(i) && leftB.has(j)) pair(i, j);
  return pairs;
}

/** Each entry of `theirs` has an entry of its own in `mine` that says all that it says. */
export function coversAll<T>(kind: Kind<T>, mine: readonly T[], theirs: readonly T[]): boolean {
  if (theirs.length > mine.length) return false;
  const left = placesBy(mine, mine.keys(), (entry) => [kind.key(entry)]);
  // An equal one is always as good as another.
  const rest = theirs.filter((entry) => left.get(kind.key(entry))?.pop() === undefined);
  if (rest.length === 0) return true;
  const free = placesBy(mine, [...left.values()].flat(), kind.about);
  const takenBy = new Map<number, T>();
  const place = (entry: T, tried: Set<number>): boolean =>
    kind
      .about(entry)
      .flatMap((name) => free.get(name) ?? [])
      .some((at) => {
        if (tried.has(at)) return false;
        tried.add(at);
        const both = kind.unite(mine[at]!, entry);
        if (both === null || kind.key(both) !== kind.key(mine[at]!)) return false;
        const other = takenBy.get(at);
        if (other !== undefined && !place(other, tried)) return false;
        takenBy.set(at, entry);
        return true;
      });
  return rest.every((entry) => place(entry, new Set()));
}

/** `mine` itself when nothing changes. New entries come last. */
export function joinLists<T>(
  kind: Kind<T>,
  mine: readonly T[],
  theirs: readonly T[],
  base?: readonly T[],
): readonly T[] {
  if (sameList(kind, mine, theirs)) return mine;
  if (base) {
    if (sameList(kind, mine, base)) return theirs;
    if (sameList(kind, theirs, base)) return mine;
  } else {
    if (coversAll(kind, mine, theirs)) return mine;
    if (coversAll(kind, theirs, mine)) return theirs;
  }

  interface Item {
    entry: T;
    at: number;
  }
  const out: Item[] = [];
  /** What a side has written since `base`. */
  const own: Item[] = [];
  const others: Item[] = [];
  const old = base ?? [];
  const inMine = pairUp(kind, old, mine);
  const inTheirs = pairUp(kind, old, theirs);
  old.forEach((before, n) => {
    const [i, j] = [inMine.get(n), inTheirs.get(n)];
    const same = (entry: T) => kind.key(entry) === kind.key(before);
    const a = i === undefined ? null : { entry: mine[i]!, at: i };
    const b = j === undefined ? null : { entry: theirs[j]!, at: i ?? mine.length + j };
    if (a && b) {
      if (same(a.entry) && same(b.entry)) out.push(a);
      else if (same(a.entry)) others.push(b);
      else if (same(b.entry)) own.push(a);
      else {
        const both = kind.unite(a.entry, b.entry);
        if (both !== null) out.push({ entry: both, at: a.at });
        else {
          own.push(a);
          others.push(b);
        }
      }
    }
    // Removed on one side: gone, unless the other side has changed it meanwhile.
    else if (a && !same(a.entry)) own.push(a);
    else if (b && !same(b.entry)) others.push(b);
  });
  const known = (pairs: Map<number, number>) => new Set(pairs.values());
  const [oldMine, oldTheirs] = [known(inMine), known(inTheirs)];
  mine.forEach((entry, at) => {
    if (!oldMine.has(at)) own.push({ entry, at });
  });
  theirs.forEach((entry, at) => {
    if (!oldTheirs.has(at)) others.push({ entry, at: mine.length + at });
  });

  const entries = (items: Item[]) => items.map(({ entry }) => entry);
  const pairs = pairUp(kind, entries(own), entries(others));
  const paired = known(pairs);
  own.forEach(({ entry, at }, i) => {
    const j = pairs.get(i);
    out.push({ entry: j === undefined ? entry : kind.unite(entry, others[j]!.entry)!, at });
  });
  others.forEach((item, j) => {
    if (!paired.has(j)) out.push(item);
  });
  const joined = entries(out.sort((x, y) => x.at - y.at));
  return sameList(kind, joined, mine) ? mine : joined;
}

const entryKey = (entry: ProgressEntry): string => `${entry.day}|${entry.unit}|${entry.value}`;
const sameEntry = (a: ProgressEntry, b: ProgressEntry) =>
  a.day === b.day && a.unit === b.unit && a.value === b.value;
const sameLog = (a: readonly ProgressEntry[], b: readonly ProgressEntry[]) =>
  a === b || (a.length === b.length && a.every((entry, i) => sameEntry(entry, b[i]!)));

/** `part` is in `whole`, in the same order. */
export function hasProgress(
  whole: readonly ProgressEntry[],
  part: readonly ProgressEntry[],
): boolean {
  let found = 0;
  for (const entry of whole) if (found < part.length && sameEntry(entry, part[found]!)) found++;
  return found === part.length;
}

/**
 * The most comparisons for one day. The app notes one mark a day; a file can hold any number, and
 * comparing two long lists needs memory for the product of their lengths.
 */
const DAY_BUDGET = 250_000;

/** table[i * width + j]: the most entries that a from i and b from j share, in order. */
function commonTable(a: readonly ProgressEntry[], b: readonly ProgressEntry[]) {
  if (a.length * b.length > DAY_BUDGET) return null;
  const width = b.length + 1;
  const table = new Uint32Array((a.length + 1) * width);
  for (let i = a.length - 1; i >= 0; i--)
    for (let j = b.length - 1; j >= 0; j--)
      table[i * width + j] = sameEntry(a[i]!, b[j]!)
        ? table[(i + 1) * width + j + 1]! + 1
        : Math.max(table[(i + 1) * width + j]!, table[i * width + j + 1]!);
  return (i: number, j: number) => table[i * width + j]!;
}

/** Of one day the furthest comes last: it is where the reader is. */
const byValue = (a: ProgressEntry, b: ProgressEntry) =>
  a.unit === b.unit ? a.value - b.value : byText(b.unit, a.unit);

/** The marks of one day in one reading: both lists in their order, what they share once. */
function joinDay(a: readonly ProgressEntry[], b: readonly ProgressEntry[]) {
  if (hasProgress(a, b)) return a;
  if (hasProgress(b, a)) return b;
  const common = commonTable(a, b);
  if (!common) {
    // Too many to compare in their order: all of them, the furthest last.
    const left = new Map<string, number>();
    for (const entry of a) left.set(entryKey(entry), (left.get(entryKey(entry)) ?? 0) + 1);
    const more = b.filter((entry) => {
      const n = left.get(entryKey(entry)) ?? 0;
      left.set(entryKey(entry), n - 1);
      return n <= 0;
    });
    return [...a, ...more].sort(byValue);
  }
  const out: ProgressEntry[] = [];
  let i = 0;
  let j = 0;
  while (i < a.length && j < b.length) {
    const [own, other] = [a[i]!, b[j]!];
    if (sameEntry(own, other)) {
      out.push(own);
      i++;
      j++;
      continue;
    }
    // Never past an entry that both have.
    const order = common(i + 1, j) - common(i, j + 1) || byValue(other, own);
    if (order > 0) out.push(a[i++]!);
    else out.push(b[j++]!);
  }
  return [...out, ...a.slice(i), ...b.slice(j)];
}

/** The entries of each day, for a list that is in the order of its days. */
function* daysOf(...lists: (readonly ProgressEntry[])[]): Generator<ProgressEntry[][]> {
  const next = lists.map(() => 0);
  for (;;) {
    let day: string | null = null;
    lists.forEach((list, n) => {
      const entry = list[next[n]!];
      if (entry && (day === null || entry.day < day)) day = entry.day;
    });
    if (day === null) return;
    yield lists.map((list, n) => {
      const from = next[n]!;
      while (list[next[n]!]?.day === day) next[n]!++;
      return list.slice(from, next[n]);
    });
  }
}

/** For each entry of `base`, in the order of the days, whether `side` still has it, and where. */
function keptIn(base: readonly ProgressEntry[], side: readonly ProgressEntry[]): (number | null)[] {
  const kept: (number | null)[] = [];
  let start = 0;
  for (const [old, now] of daysOf(base, side) as Generator<[ProgressEntry[], ProgressEntry[]]>) {
    const common = commonTable(old, now);
    if (common) {
      let j = 0;
      old.forEach((entry, i) => {
        while (j < now.length && !sameEntry(entry, now[j]!) && common(i, j + 1) === common(i, j))
          j++;
        const found = j < now.length && sameEntry(entry, now[j]!);
        kept.push(found ? start + j++ : null);
      });
    } else {
      const places = placesBy(now, now.keys(), (entry) => [entryKey(entry)]);
      for (const list of places.values()) list.reverse();
      for (const entry of old) {
        const at = places.get(entryKey(entry))?.pop();
        kept.push(at === undefined ? null : start + at);
      }
    }
    start += now.length;
  }
  return kept;
}

/** In the order of the days, as the app writes it. */
const inOrder = (log: readonly ProgressEntry[]): readonly ProgressEntry[] =>
  log.every((entry, i) => i === 0 || log[i - 1]!.day <= entry.day)
    ? log
    : [...log].sort((a, b) => byText(a.day, b.day));

const isEnd = (entry: ProgressEntry) => entry.unit === 'end';

/**
 * The progress log is a story: an `end` separates two readings, and is written when the next one
 * begins. So first the ends of both sides are put together; then each mark goes to its reading: not
 * across an end that its own side has, and as to one that only the other side has, up to and with
 * its day to the reading before it. Within a reading the marks are in the order of their days, and
 * within a day in the order of each side.
 */
export function joinProgress(
  mine: readonly ProgressEntry[],
  theirs: readonly ProgressEntry[],
  base?: readonly ProgressEntry[],
): readonly ProgressEntry[] {
  if (sameLog(mine, theirs)) return mine;
  if (base) {
    if (sameLog(mine, base)) return theirs;
    if (sameLog(theirs, base)) return mine;
  } else {
    if (hasProgress(mine, theirs)) return mine;
    if (hasProgress(theirs, mine)) return theirs;
  }
  let a = inOrder(mine);
  let b = inOrder(theirs);
  if (base) {
    // What one side has removed since, the other loses too, occurrence by occurrence.
    const old = inOrder(base);
    const [inA, inB] = [keptIn(old, a), keptIn(old, b)];
    const gone = (kept: (number | null)[], other: (number | null)[]) =>
      new Set(kept.filter((at, n) => at !== null && other[n] === null));
    const [goneA, goneB] = [gone(inA, inB), gone(inB, inA)];
    a = a.filter((_, i) => !goneA.has(i));
    b = b.filter((_, i) => !goneB.has(i));
  }

  const ends: ProgressEntry[] = [];
  /** By side, the place of each of its ends among all. */
  const places: [number[], number[]] = [[], []];
  for (const both of daysOf(a.filter(isEnd), b.filter(isEnd))) {
    both.forEach((of, side) => of.forEach((_, n) => places[side]!.push(ends.length + n)));
    const [x, y] = both as [ProgressEntry[], ProgressEntry[]];
    ends.push(...(x.length >= y.length ? x : y));
  }
  /** The marks of each reading. */
  const readings = Array.from(
    { length: ends.length + 1 },
    (): [ProgressEntry[], ProgressEntry[]] => [[], []],
  );
  /** By side, the first reading in which its own ends allow a mark. */
  const earliest = [a, b].map((log, side) => {
    const first = new Map<string, number>();
    let passed = 0;
    for (const entry of log) {
      if (isEnd(entry)) passed++;
      else if (!first.has(entryKey(entry)))
        first.set(entryKey(entry), passed === 0 ? 0 : places[side]![passed - 1]! + 1);
    }
    return first;
  });
  [a, b].forEach((log, side) => {
    const own = places[side]!;
    const other = earliest[1 - side]!;
    let passed = 0;
    let at = 0;
    for (const entry of log) {
      if (isEnd(entry)) {
        at = own[passed++]! + 1;
        continue;
      }
      const last = own[passed] ?? ends.length;
      const isAfter = (end: ProgressEntry) =>
        end.day < entry.day ||
        // The other side has the very same mark after this end.
        (end.day === entry.day && (other.get(entryKey(entry)) ?? 0) > at);
      while (at < last && isAfter(ends[at]!)) at++;
      readings[at]![side]!.push(entry);
    }
  });
  const out: ProgressEntry[] = [];
  readings.forEach((marks, n) => {
    for (const [x, y] of daysOf(...marks) as Generator<[ProgressEntry[], ProgressEntry[]]>)
      for (const entry of joinDay(x, y)) out.push(entry);
    if (ends[n]) out.push(ends[n]);
  });
  return sameLog(out, mine) ? mine : out;
}
