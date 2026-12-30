// Joining the lists of a book from two libraries (plans/sync/merge.md). Pure.
//
// Without `base` nothing is dropped, and equal entries are there as often as on the side that has
// more of them. With `base`, the version both came from, each side's additions, changes and removals
// count, entry by entry: a side that is as in `base` takes the other side's list exactly.
// The entries do not depend on which side is `mine`; the order of a list without one (tags) does.
import { genreKey, type BookGenre } from '../../../model/book-genre';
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
  /** Entries of one identity differ in spelling only: no change that outlives a removal. */
  readonly spelling?: true;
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

/** Two spellings of a typed genre are one genre; always the same one of them stays. */
export const GENRES: Kind<BookGenre> = {
  key: itself,
  identity: genreKey,
  about: (genre) => [genreKey(genre)],
  unite: (a, b) => (genreKey(a) === genreKey(b) ? (a <= b ? a : b) : null),
  spelling: true,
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

/**
 * The most pairs of different entries that are looked at in one comparison of two lists. Real lists
 * need a few; those of a file can be of any length.
 */
const PAIR_BUDGET = 10_000;
/** The same for the steps of `coversAll`, which are lighter. */
const COVER_BUDGET = 50_000;
/** The same for the steps of `asManyAsCanBe`. */
const MOVE_BUDGET = 100_000;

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
  // Then what can be, of entries that say the same one for all. After the first step such a group is
  // on one side only, so that its place in the order of all names it.
  if (leftA.size === 0 || leftB.size === 0) return pairs;
  const [groupsA, groupsB] = [
    { list: as, left: leftA },
    { list: bs, left: leftB },
  ].map(({ list, left }) =>
    [...placesBy(list, left, (entry) => [kind.key(entry)])].map(([key, places]) => ({
      key,
      entry: list[places[0]!]!,
      places,
      rank: 0,
      used: 0,
    })),
  ) as [Group<T>[], Group<T>[]];
  const rank = new Map(
    [...groupsA, ...groupsB]
      .map(({ key }) => key)
      .sort(byText)
      .map((key, n) => [key, n]),
  );
  for (const one of [...groupsA, ...groupsB]) one.rank = rank.get(one.key)!;
  const byName = (groups: Group<T>[]) =>
    placesBy(groups, groups.keys(), ({ entry }) => kind.about(entry));
  const others = byName(groupsB);
  const shared = [...byName(groupsA)]
    .flatMap(([name, a]) => {
      const b = others.get(name);
      return b ? [{ name, a, b, size: a.length * b.length }] : [];
    })
    .sort((x, y) => x.size - y.size || byText(x.name, y.name));
  const possible = new Map<string, Edge<T>>();
  let looked = 0;
  for (const { a, b, size } of shared) {
    // Too many that could be each other: they stay entries of their own, which loses nothing.
    looked += size;
    if (looked > PAIR_BUDGET) break;
    for (const i of a)
      for (const j of b) {
        const [x, y] = [groupsA[i]!, groupsB[j]!];
        if (kind.unite(x.entry, y.entry) === null) continue;
        const [p, q] = [x.rank, y.rank];
        possible.set(`${i} ${j}`, {
          a: x,
          b: y,
          low: Math.min(p, q),
          high: Math.max(p, q),
          many: 0,
        });
      }
  }
  const edges = [...possible.values()].sort((x, y) => x.low - y.low || x.high - y.high);
  asManyAsCanBe(edges);
  for (const { a, b, many } of edges)
    for (let n = 0; n < many; n++) pair(a.places[--a.used]!, b.places[--b.used]!);
  return pairs;
}

/** Entries that can be each other, and how many of them are. */
interface Edge<T> {
  a: Group<T>;
  b: Group<T>;
  /** Their places in the order of all, the same whichever list is first. */
  low: number;
  high: number;
  many: number;
}

/**
 * Sets `many`: first each with the first it can be, then others move over for those that are left
 * alone, so that as few entries as possible stay. Ends with `used` as large as all its `many`.
 */
function asManyAsCanBe<T>(edges: readonly Edge<T>[]) {
  const roomOf = (group: Group<T>) => group.places.length - group.used;
  for (const edge of edges) {
    edge.many = Math.min(roomOf(edge.a), roomOf(edge.b));
    edge.a.used += edge.many;
    edge.b.used += edge.many;
  }
  if (edges.length === 0) return;
  // From the side that has the first entry of all, so that it does not matter which list is first.
  const first = edges.reduce((x, y) => (y.low < x.low ? y : x));
  const [from, to] = first.a.rank < first.b.rank ? (['a', 'b'] as const) : (['b', 'a'] as const);
  const [out, back] = [from, to].map((side) => {
    const found = new Map<Group<T>, Edge<T>[]>();
    for (const edge of edges) {
      const others = found.get(edge[side]);
      if (others) others.push(edge);
      else found.set(edge[side], [edge]);
    }
    return found;
  }) as [Map<Group<T>, Edge<T>[]>, Map<Group<T>, Edge<T>[]>];
  let steps = 0;
  for (const alone of out.keys())
    while (roomOf(alone) > 0) {
      // The shortest way to one with room.
      const reached = new Map<Group<T>, Edge<T>>();
      const leaves = new Map<Group<T>, Edge<T>>();
      const queue = [alone];
      let free: Group<T> | null = null;
      search: for (const one of queue)
        for (const edge of out.get(one)!) {
          if (++steps > MOVE_BUDGET) return;
          const other = edge[to];
          if (reached.has(other)) continue;
          reached.set(other, edge);
          if (roomOf(other) > 0) {
            free = other;
            break search;
          }
          for (const taken of back.get(other)!) {
            const mover = taken[from];
            if (taken.many === 0 || mover === alone || leaves.has(mover)) continue;
            leaves.set(mover, taken);
            queue.push(mover);
          }
        }
      if (free === null) break;
      const joins: Edge<T>[] = [];
      const parts: Edge<T>[] = [];
      for (let edge = reached.get(free)!; ; edge = reached.get(parts.at(-1)![to])!) {
        joins.push(edge);
        if (edge[from] === alone) break;
        parts.push(leaves.get(edge[from])!);
      }
      const many = parts.reduce(
        (least, edge) => Math.min(least, edge.many),
        Math.min(roomOf(alone), roomOf(free)),
      );
      for (const edge of joins) edge.many += many;
      for (const edge of parts) edge.many -= many;
      alone.used += many;
      free.used += many;
    }
}

/** Entries of one list that say the same. */
interface Group<T> {
  key: string;
  entry: T;
  places: number[];
  /** Its place in the order of all. */
  rank: number;
  /** How many of them have a partner. */
  used: number;
}

/**
 * Each entry of `theirs` has an entry of its own in `mine` that says all that it says. Also false
 * when that takes too long to find out: then the lists are joined, which loses nothing.
 */
export function coversAll<T>(kind: Kind<T>, mine: readonly T[], theirs: readonly T[]): boolean {
  if (theirs.length > mine.length) return false;
  const left = placesBy(mine, mine.keys(), (entry) => [kind.key(entry)]);
  // An equal one is always as good as another.
  const rest = theirs.filter((entry) => left.get(kind.key(entry))?.pop() === undefined);
  if (rest.length === 0) return true;
  const free = [...left].flatMap(([key, { length }]) =>
    // Entries that say the same are one node, with room for so many.
    length > 0 ? [{ key, entry: mine[left.get(key)![0]!]!, room: length, taken: new Map() }] : [],
  ) as { key: string; entry: T; room: number; taken: Map<string, number> }[];
  const byName = placesBy(free, free.keys(), ({ entry }) => kind.about(entry));
  const wanted = new Map(
    [...placesBy(rest, rest.keys(), (entry) => [kind.key(entry)])].map(([key, places]) => {
      const entry = rest[places[0]!]!;
      // One that says all of it shares every name with it: the shortest list will do.
      const lists = kind.about(entry).map((name) => byName.get(name) ?? []);
      const near = lists.reduce<number[] | null>(
        (best, list) => (best === null || list.length < best.length ? list : best),
        null,
      );
      return [key, { entry, near: near ?? [], need: places.length }];
    }),
  );
  let steps = 0;
  for (const [first, group] of wanted)
    while (group.need > 0) {
      // The shortest way to free room, others moving over if they must.
      const cameFrom = new Map<number, string>();
      const movedFrom = new Map<string, number>();
      const queue = [first];
      let found: number | null = null;
      search: for (const key of queue) {
        const { entry, near } = wanted.get(key)!;
        for (const at of near) {
          if (++steps > COVER_BUDGET) return false;
          if (cameFrom.has(at)) continue;
          const node = free[at]!;
          const both = kind.unite(node.entry, entry);
          if (both === null || kind.key(both) !== node.key) continue;
          cameFrom.set(at, key);
          if (node.room > 0) {
            found = at;
            break search;
          }
          for (const other of node.taken.keys())
            if (other !== first && !movedFrom.has(other)) {
              movedFrom.set(other, at);
              queue.push(other);
            }
        }
      }
      if (found === null) return false;
      const way: { at: number; key: string }[] = [];
      for (let at: number | undefined = found; at !== undefined;) {
        const key: string = cameFrom.get(at)!;
        way.push({ at, key });
        at = key === first ? undefined : movedFrom.get(key);
      }
      // As many at once as go this way.
      let many = Math.min(group.need, free[found]!.room);
      for (const { key } of way.slice(0, -1))
        many = Math.min(many, free[movedFrom.get(key)!]!.taken.get(key)!);
      free[found]!.room -= many;
      for (const { at, key } of way) {
        const { taken } = free[at]!;
        taken.set(key, (taken.get(key) ?? 0) + many);
        if (key === first) continue;
        const before = free[movedFrom.get(key)!]!.taken;
        if (before.get(key) === many) before.delete(key);
        else before.set(key, before.get(key)! - many);
      }
      group.need -= many;
    }
  return true;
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
    const unchanged = (entry: T) =>
      same(entry) || (kind.spelling === true && kind.identity(entry) === kind.identity(before));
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
    else if (a && !unchanged(a.entry)) own.push(a);
    else if (b && !unchanged(b.entry)) others.push(b);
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

const isEnd = (entry: ProgressEntry) => entry.unit === 'end';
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

/**
 * table[i * width + j]: the most entries that a from i and b from j share, in order. An `end` counts
 * more than all marks together: the marks are lined up between the ends, not the other way round.
 */
function commonTable(a: readonly ProgressEntry[], b: readonly ProgressEntry[]) {
  if (a.length * b.length > DAY_BUDGET) return null;
  const width = b.length + 1;
  const heavy = Math.min(a.length, b.length) + 1;
  const table = new Uint32Array((a.length + 1) * width);
  for (let i = a.length - 1; i >= 0; i--)
    for (let j = b.length - 1; j >= 0; j--)
      table[i * width + j] = sameEntry(a[i]!, b[j]!)
        ? table[(i + 1) * width + j + 1]! + (isEnd(a[i]!) ? heavy : 1)
        : Math.max(table[(i + 1) * width + j]!, table[i * width + j + 1]!);
  return (i: number, j: number) => table[i * width + j]!;
}

/**
 * Of one day the furthest comes last: it is where the reader is. Pages and percent can only be
 * compared when it is known how many pages the book has.
 */
const byValue = (pages: number | null) => (a: ProgressEntry, b: ProgressEntry) => {
  const share = ({ unit, value }: ProgressEntry) => value / (unit === 'percent' ? 100 : pages!);
  const order = a.unit === b.unit ? a.value - b.value : pages ? share(a) - share(b) : 0;
  return order || byText(b.unit, a.unit);
};

const countOf = (marks: readonly ProgressEntry[]) => {
  const count = new Map<string, number>();
  for (const mark of marks) count.set(entryKey(mark), (count.get(entryKey(mark)) ?? 0) + 1);
  return count;
};

/**
 * The marks of one day in one reading, each as often as on the side that has it more often. Two
 * orders of one day can contradict each other, so where a side does not have them all, they stand in
 * the order of their values: that way joining the same once more changes nothing.
 */
function joinDay(
  a: readonly ProgressEntry[],
  b: readonly ProgressEntry[],
  pages: number | null,
): readonly ProgressEntry[] {
  if (sameLog(a, b)) return a;
  const inA = countOf(a);
  const more = b.filter((mark) => {
    const key = entryKey(mark);
    const n = inA.get(key) ?? 0;
    inA.set(key, n - 1);
    return n <= 0;
  });
  if (more.length === 0 && a.length > b.length) return a;
  if (a.length + more.length === b.length && a.length < b.length) return b;
  return [...a, ...more].sort(byValue(pages));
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

/**
 * The progress log is a story: an `end` separates two readings, and is written when the next one
 * begins. So first the ends of both sides are put together; then each mark goes to its reading: not
 * across an end that its own side has, and as to one that only the other side has, up to and with
 * its day to the reading before it. But a mark of that very day that the other side has after the end
 * is that one: each mark for itself, the others of its side stay before. Within a reading the marks
 * are in the order of their days.
 */
export function joinProgress(
  mine: readonly ProgressEntry[],
  theirs: readonly ProgressEntry[],
  base?: readonly ProgressEntry[],
  /** Of the book. */
  pages: number | null = null,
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
    for (const end of x.length >= y.length ? x : y) ends.push(end);
  }
  /** The marks of each reading. */
  const readings = Array.from(
    { length: ends.length + 1 },
    (): [ProgressEntry[], ProgressEntry[]] => [[], []],
  );
  /**
   * By side, the readings of each mark of a day, as far as the side's own ends tell. Of a day's ends
   * one side has all, so that its marks are certain and only those of the other side can be not.
   */
  const certain = [new Map<string, number[]>(), new Map<string, number[]>()] as const;
  const placed = [a, b].map((log, side) => {
    const own = places[side]!;
    const marks: { entry: ProgressEntry; at: number; open: boolean }[] = [];
    let passed = 0;
    let at = 0;
    for (const entry of log) {
      if (isEnd(entry)) {
        at = own[passed++]! + 1;
        continue;
      }
      const last = own[passed] ?? ends.length;
      while (at < last && ends[at]!.day < entry.day) at++;
      const open = at < last && ends[at]!.day === entry.day;
      marks.push({ entry, at, open });
      if (open) continue;
      const known = certain[side]!.get(entryKey(entry));
      if (known) known.push(at);
      else certain[side]!.set(entryKey(entry), [at]);
    }
    return marks;
  });
  placed.forEach((marks, side) => {
    const open = placesBy(marks, marks.keys(), (mark) => (mark.open ? [entryKey(mark.entry)] : []));
    for (const [key, own] of open) {
      const from = marks[own[0]!]!.at;
      const known = (certain[1 - side]!.get(key) ?? []).filter((at) => at >= from);
      // Those that this side has more of come first.
      const more = Math.max(0, own.length - known.length);
      own.forEach((n, i) => {
        if (i >= more) marks[n]!.at = known[i - more]!;
      });
    }
    for (const { entry, at } of marks) readings[at]![side]!.push(entry);
  });
  const out: ProgressEntry[] = [];
  readings.forEach((marks, n) => {
    for (const [x, y] of daysOf(...marks) as Generator<[ProgressEntry[], ProgressEntry[]]>)
      for (const entry of joinDay(x, y, pages)) out.push(entry);
    if (ends[n]) out.push(ends[n]);
  });
  return sameLog(out, mine) ? mine : out;
}
