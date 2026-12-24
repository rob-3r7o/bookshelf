// How far the reader is in a book, and when they will probably finish it (plans/phase-9.md
// contract 4). Pure. No Dart counterpart.
import { getLatestFinishDate } from '../core/helpers/helpers';
import type { Book } from '../model/book';
import { DartDateTime } from '../model/dart-date-time';
import { dayFromNumber, dayNumber, dayOf, type ProgressEntry } from '../model/progress-entry';

type Progressing = Pick<Book, 'progress' | 'readings' | 'pages'>;

/** The pace is that of the last days: an old pause must not count for ever. */
const PACE_DAYS = 30;
/** An estimate further away than this says nothing. */
const MAX_DAYS_LEFT = 730;

/** `findLastIndex`, which older browsers lack. */
function lastIndex(
  entries: readonly ProgressEntry[],
  matches: (entry: ProgressEntry) => boolean,
): number {
  let i = entries.length - 1;
  while (i >= 0 && !matches(entries[i]!)) i--;
  return i;
}
const latestFinish = (book: Progressing): number | null => {
  const date = getLatestFinishDate(book as Book);
  return date === null ? null : dayNumber(dayOf(date));
};

/** The day the reading under way began; null when there is none, or its start is not known. */
const openStart = (book: Progressing): number | null => {
  const date = book.readings.find((r) => r.finishDate === null)?.startDate ?? null;
  return date === null ? null : dayNumber(dayOf(date));
};

/** From 0 to 1; null when a page is known but not how many there are. */
function fraction(entry: ProgressEntry, pages: number | null): number | null {
  if (entry.unit === 'percent') return entry.value / 100;
  return pages === null || pages <= 0 ? null : Math.min(1, entry.value / pages);
}

/** The entries of the reading under way: those of an earlier, finished one do not count. */
export function currentRun(book: Progressing): readonly ProgressEntry[] {
  const end = lastIndex(book.progress, (entry) => entry.unit === 'end');
  const run = book.progress.slice(end + 1);
  const last = run.at(-1);
  if (!last) return [];
  const finish = latestFinish(book);
  // A finish up to the day of the mark belongs to what was read before it.
  const finishedSince = (day: number) =>
    finish !== null && finish >= day && !(end >= 0 && dayNumber(book.progress[end]!.day) >= finish);
  const lastDay = dayNumber(last.day);
  if (finishedSince(lastDay)) return [];
  // Noted after midnight, the finish put back to the evening before, and begun again since.
  const start = openStart(book);
  const again = start !== null && start > lastDay;
  const ended =
    finishedSince(Math.min(dayNumber(run[0]!.day), lastDay - 1)) ||
    fraction(last, book.pages) === 1;
  return again && ended ? [] : run;
}

export interface ReadingPosition {
  /** Null when only the percentage was given. */
  readonly page: number | null;
  /** Whole, and 100 only at the end; null when the book's pages are not known. */
  readonly percent: number | null;
}

/** Where the reader is; null when nothing was noted for this reading. */
export function readingPosition(book: Progressing): ReadingPosition | null {
  const last = currentRun(book).at(-1);
  if (!last) return null;
  const done = fraction(last, book.pages);
  return {
    page: last.unit === 'page' ? last.value : null,
    // 29 of 100 is 0.29, and 0.29 * 100 is a little under 29.
    percent: done === null ? null : Math.floor(done * 100 + 1e-9),
  };
}

/** The book's log with where the reader is today. One entry a day: the last one counts. */
export function withProgress(
  book: Progressing,
  now: { unit: 'page' | 'percent'; value: number },
  today: Date,
): readonly ProgressEntry[] {
  const all = book.progress;
  const last = all.at(-1);
  // A clock that was set back does not put the entries out of order.
  const day = last
    ? dayFromNumber(Math.max(dayNumber(last.day), dayNumber(dayOf(today))))
    : dayOf(today);
  const entry: ProgressEntry = { day, unit: now.unit, value: now.value };
  const run = currentRun(book);
  if (run.length > 0) {
    const same = run.at(-1)!.day === day;
    return [...(same ? all.slice(0, -1) : all), entry];
  }
  const finish = latestFinish(book);
  const marked = last?.unit === 'end' && (finish === null || dayNumber(last.day) >= finish);
  const needsMark =
    !marked && (last !== undefined || (finish !== null && finish >= dayNumber(day)));
  if (!needsMark) return [...all, entry];
  const markDay = Math.max(finish ?? 0, last ? dayNumber(last.day) : 0);
  return [...all, { day: dayFromNumber(markDay), unit: 'end', value: 0 }, entry];
}

/** The day this reading will probably end, at the pace of its last days; null when it cannot tell. */
export function estimatedFinish(book: Progressing, today: Date): DartDateTime | null {
  const run = currentRun(book);
  const last = run.at(-1);
  if (!last) return null;
  const done = fraction(last, book.pages);
  if (done === null || done >= 1) return null;

  const now = dayNumber(dayOf(today));
  // Today counts once something was noted for it.
  const until = dayNumber(last.day) >= now ? now : now - 1;
  const windowStart = until - PACE_DAYS + 1;
  const startDay = openStart(book);

  let from: number;
  let base: number | null;
  const before = run[lastIndex(run, (entry) => dayNumber(entry.day) < windowStart)];
  if (before) {
    from = windowStart;
    base = fraction(before, book.pages);
  } else if (startDay !== null && startDay <= dayNumber(run[0]!.day)) {
    from = Math.max(startDay, windowStart);
    // What was read before the window, at an even pace up to the first entry.
    const share = (from - startDay) / (dayNumber(run[0]!.day) - startDay + 1);
    const first = fraction(run[0]!, book.pages);
    base = share === 0 ? 0 : first === null ? null : first * share;
  } else {
    from = dayNumber(run[0]!.day) + 1;
    base = fraction(run[0]!, book.pages);
  }
  const days = until - from + 1;
  if (base === null || days <= 0 || done <= base) return null;
  const daysLeft = Math.ceil(((1 - done) * days) / (done - base) - 1e-9);
  if (daysLeft > MAX_DAYS_LEFT) return null;
  const [y, m, d] = dayFromNumber(until + daysLeft)
    .split('-')
    .map(Number) as [number, number, number];
  return DartDateTime.local(y, m, d);
}
