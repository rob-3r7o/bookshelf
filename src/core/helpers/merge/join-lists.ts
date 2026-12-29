// Joining the lists of a book from two libraries: nothing is dropped and nothing is there twice.
// With `base`, the version both came from, what one side removed since stays removed. Pure.
import { DartDateTime } from '../../../model/dart-date-time';
import { dayNumber, type ProgressEntry } from '../../../model/progress-entry';
import type { Quote } from '../../../model/quote';
import { Reading } from '../../../model/reading';

/** Line ends and spaces around a text are no difference. */
export const plainText = (text: string): string => text.replace(/\r\n?/g, '\n').trim();

interface Kind<T> {
  /** `a` says everything that `b` says. */
  covers(a: T, b: T): boolean;
  /** One entry that covers both, when they are the same thing; else null. */
  unite(a: T, b: T): T | null;
}

export const TAGS: Kind<string> = { covers: (a, b) => a === b, unite: () => null };

/** The same passage added on two devices is one quote; its page can be missing on one side. */
export const QUOTES: Kind<Quote> = {
  covers: (a, b) =>
    plainText(a.text) === plainText(b.text) && (b.page === null || a.page === b.page),
  unite: (a, b) =>
    plainText(a.text) === plainText(b.text) && (a.page === null || b.page === null)
      ? { ...a, page: a.page ?? b.page }
      : null,
};

const sameDate = (a: DartDateTime | null, b: DartDateTime | null) =>
  a !== null && b !== null && a.toIso8601String() === b.toIso8601String();
const fits = (same: boolean, a: unknown, b: unknown) => same || a === null || b === null;

/** A reading that was finished on one side only is one reading, not two. */
export const READINGS: Kind<Reading> = {
  covers: (a, b) =>
    (b.startDate === null || sameDate(a.startDate, b.startDate)) &&
    (b.finishDate === null || sameDate(a.finishDate, b.finishDate)) &&
    (b.customReadingTime === null ||
      a.customReadingTime?.milliSeconds === b.customReadingTime.milliSeconds),
  unite: (a, b) => {
    const start = sameDate(a.startDate, b.startDate);
    const finish = sameDate(a.finishDate, b.finishDate);
    const time = a.customReadingTime?.milliSeconds === b.customReadingTime?.milliSeconds;
    return (start || finish) &&
      fits(start, a.startDate, b.startDate) &&
      fits(finish, a.finishDate, b.finishDate) &&
      fits(time, a.customReadingTime, b.customReadingTime)
      ? new Reading(
          a.startDate ?? b.startDate,
          a.finishDate ?? b.finishDate,
          a.customReadingTime ?? b.customReadingTime,
        )
      : null;
  },
};

export const coversAll = <T>(kind: Kind<T>, mine: readonly T[], theirs: readonly T[]): boolean =>
  theirs.every((b) => mine.some((a) => kind.covers(a, b)));

/** `mine` itself when nothing changes. New entries come last. */
export function joinLists<T>(
  kind: Kind<T>,
  mine: readonly T[],
  theirs: readonly T[],
  base?: readonly T[],
): readonly T[] {
  /** Both had it, and `side` has it no more. */
  const removed = (entry: T, side: readonly T[]) =>
    base !== undefined &&
    base.some((old) => kind.covers(old, entry) && kind.covers(entry, old)) &&
    !side.some((other) => kind.covers(other, entry));
  const out = mine.filter((entry) => !removed(entry, theirs));
  let changed = out.length < mine.length;
  for (const entry of theirs) {
    if (out.some((own) => kind.covers(own, entry)) || removed(entry, mine)) continue;
    changed = true;
    const at = out.findIndex((own) => kind.unite(own, entry) !== null);
    if (at < 0) out.push(entry);
    else out[at] = kind.unite(out[at]!, entry)!;
  }
  return changed ? out : mine;
}

const sameEntry = (a: ProgressEntry, b: ProgressEntry) =>
  a.day === b.day && a.unit === b.unit && a.value === b.value;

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
 * The progress log is a story: an `end` separates two readings. So the order of both sides stays,
 * and what they have in common is there once (their shortest common supersequence).
 */
export function joinProgress(
  mine: readonly ProgressEntry[],
  theirs: readonly ProgressEntry[],
  base?: readonly ProgressEntry[],
): readonly ProgressEntry[] {
  const removed = (entry: ProgressEntry, side: readonly ProgressEntry[]) =>
    base !== undefined &&
    base.some((old) => sameEntry(old, entry)) &&
    !side.some((other) => sameEntry(other, entry));
  const a = mine.filter((entry) => !removed(entry, theirs));
  const b = theirs.filter((entry) => !removed(entry, mine));
  if (hasProgress(a, b)) return a.length === mine.length ? mine : a;

  // common[i][j]: the most entries that a from i and b from j share, in order.
  const common = Array.from({ length: a.length + 1 }, () => new Uint32Array(b.length + 1));
  for (let i = a.length - 1; i >= 0; i--)
    for (let j = b.length - 1; j >= 0; j--)
      common[i]![j] = sameEntry(a[i]!, b[j]!)
        ? common[i + 1]![j + 1]! + 1
        : Math.max(common[i + 1]![j]!, common[i]![j + 1]!);

  const out: ProgressEntry[] = [];
  let i = 0;
  let j = 0;
  while (i < a.length || j < b.length) {
    const own = a[i];
    const other = b[j];
    if (own && other && sameEntry(own, other)) {
      out.push(own);
      i++;
      j++;
    } else if (!other || (own && takesFirst())) {
      out.push(own!);
      i++;
    } else {
      out.push(other);
      j++;
    }
  }
  return out;

  /** Whether `a[i]` comes before `b[j]`: never past an entry that both have. */
  function takesFirst(): boolean {
    const skipOwn = common[i + 1]![j]!;
    const skipOther = common[i]![j + 1]!;
    if (skipOwn !== skipOther) return skipOwn > skipOther;
    const [own, other] = [a[i]!, b[j]!];
    if (own.day !== other.day) return dayNumber(own.day) < dayNumber(other.day);
    return own.unit !== other.unit || own.value <= other.value;
  }
}
