// Port of lib/logic/bloc/stats_bloc/stats_bloc.dart: its calculations, as one pure pass over the
// library. The store is ../bloc/stats-bloc/stats-bloc.ts.
import { BookStatus, type BookFormat } from '../../core/constants/enums/enums';
import type { Book } from '../../model/book';
import type { BookReadStat } from '../../model/book-read-stat';
import type { BookRecordStat, BookYearlyStat, SampleAverage } from '../../model/book-yearly-stat';
import type { DartDateTime } from '../../model/dart-date-time';

export interface FinishedOccurrence {
  readonly bookId: number;
  readonly title: string;
  readonly author: string;
  /** Persisted rating in tenths of stars. */
  readonly rating: number | null;
  readonly finishDate: DartDateTime;
  readonly readingIndex: number;
  readonly originalIndex: number;
}

export interface StatisticsPeriod {
  readonly booksByMonth: BookReadStat;
  readonly pagesByMonth: BookReadStat;
  readonly metrics: BookYearlyStat;
}

export interface StatisticsResult {
  readonly statusCounts: Readonly<Record<BookStatus, number>>;
  readonly years: readonly number[];
  readonly all: StatisticsPeriod;
  readonly byYear: ReadonlyMap<number, StatisticsPeriod>;
  readonly occurrencesByYear: ReadonlyMap<number, readonly FinishedOccurrence[]>;
  readonly coverById: ReadonlyMap<number, boolean>;
}

interface MutableAverage {
  sum: number;
  count: number;
}
interface MutableMetrics {
  finishedBooks: number;
  finishedPages: number;
  /** In tenths of a star, whole numbers: the order of the books cannot change their sum. */
  rating: MutableAverage;
  pages: MutableAverage;
  time: MutableAverage;
  longestBook: BookRecordStat | null;
  shortestBook: BookRecordStat | null;
  fastestBook: BookRecordStat | null;
  slowestBook: BookRecordStat | null;
}
interface MutableSeries {
  all: number[];
  byFormat: Record<BookFormat, number[]>;
}
interface MutablePeriod {
  books: MutableSeries;
  pages: MutableSeries;
  metrics: MutableMetrics;
}

const bins = () => Array<number>(12).fill(0);
const series = (): MutableSeries => ({
  all: bins(),
  byFormat: { 0: bins(), 1: bins(), 2: bins(), 3: bins() },
});
const average = (): MutableAverage => ({ sum: 0, count: 0 });
const period = (): MutablePeriod => ({
  books: series(),
  pages: series(),
  metrics: {
    finishedBooks: 0,
    finishedPages: 0,
    rating: average(),
    pages: average(),
    time: average(),
    longestBook: null,
    shortestBook: null,
    fastestBook: null,
    slowestBook: null,
  },
});
function addSample(target: MutableAverage, value: number): void {
  target.sum += value;
  target.count++;
}
function choose(
  target: MutableMetrics,
  key: 'longestBook' | 'shortestBook' | 'fastestBook' | 'slowestBook',
  candidate: BookRecordStat,
  greater: boolean,
): void {
  const old = target[key];
  if (old === null || (greater ? candidate.value > old.value : candidate.value < old.value))
    target[key] = candidate;
}
function addLength(target: MutableMetrics, book: Book, readingIndex: number | null): void {
  if (book.pages === null || book.pages === 0) return;
  const candidate = {
    bookId: book.id,
    title: book.title,
    author: book.author,
    value: book.pages,
    readingIndex,
  };
  choose(target, 'longestBook', candidate, true);
  choose(target, 'shortestBook', candidate, false);
}
function addTime(target: MutableMetrics, book: Book, readingIndex: number, ms: number): void {
  addSample(target.time, ms);
  const candidate = {
    bookId: book.id,
    title: book.title,
    author: book.author,
    value: ms,
    readingIndex,
  };
  choose(target, 'fastestBook', candidate, false);
  choose(target, 'slowestBook', candidate, true);
}
function finishAverage(
  source: MutableAverage,
  precision: 'rating' | 'pages' | 'time',
): SampleAverage {
  if (source.count === 0) return { ...source, value: null };
  const mean = source.sum / source.count;
  // Match Dart's toStringAsFixed directly. Scaling first can round 4.05 up to 4.1.
  const value =
    precision === 'time' ? Math.trunc(mean) : Number(mean.toFixed(precision === 'rating' ? 1 : 0));
  return { ...source, value: value || 0 };
}
function finishSeries(source: MutableSeries): BookReadStat {
  for (const bins of Object.values(source.byFormat)) Object.freeze(bins);
  return Object.freeze({
    all: Object.freeze(source.all),
    byFormat: Object.freeze(source.byFormat),
  });
}
function finishPeriod(source: MutablePeriod): StatisticsPeriod {
  const m = source.metrics;
  return Object.freeze({
    booksByMonth: finishSeries(source.books),
    pagesByMonth: finishSeries(source.pages),
    metrics: Object.freeze({
      finishedBooks: m.finishedBooks,
      finishedPages: m.finishedPages,
      averageRating: finishAverage({ ...m.rating, sum: m.rating.sum / 10 }, 'rating'),
      averagePages: finishAverage(m.pages, 'pages'),
      averageReadingTime: finishAverage(m.time, 'time'),
      longestBook: m.longestBook,
      shortestBook: m.shortestBook,
      fastestBook: m.fastestBook,
      slowestBook: m.slowestBook,
    }),
  });
}
function addFinished(p: MutablePeriod, book: Book, month: number, readingIndex: number): void {
  const i = month - 1;
  p.books.all[i] = (p.books.all[i] ?? 0) + 1;
  p.books.byFormat[book.bookFormat][i] = (p.books.byFormat[book.bookFormat][i] ?? 0) + 1;
  p.metrics.finishedBooks++;
  if (book.pages !== null) {
    p.pages.all[i] = (p.pages.all[i] ?? 0) + book.pages;
    p.pages.byFormat[book.bookFormat][i] = (p.pages.byFormat[book.bookFormat][i] ?? 0) + book.pages;
    p.metrics.finishedPages += book.pages;
  }
  if (book.rating !== null) addSample(p.metrics.rating, book.rating);
  if (book.pages !== null) addSample(p.metrics.pages, book.pages);
  addLength(p.metrics, book, readingIndex);
}

/** Pure, one-pass Openreads statistics over the repository's full Books snapshot. */
export function computeStatistics(books: readonly Book[]): StatisticsResult {
  const all = period();
  const years = new Map<number, MutablePeriod>();
  const occurrences = new Map<number, FinishedOccurrence[]>();
  const covers = new Map<number, boolean>();
  const counts: Record<BookStatus, number> = { 0: 0, 1: 0, 2: 0, 3: 0 };
  let originalIndex = 0;
  for (const book of books) {
    if (book.deleted) continue;
    counts[book.status]++;
    if (book.status !== BookStatus.read) continue;
    // Lifetime length and duration records can come from books without a dated finish.
    if (book.id !== null) covers.set(book.id, book.hasCover);
    if (book.readings.length === 0) {
      all.metrics.finishedBooks++;
      if (book.pages !== null) all.metrics.finishedPages += book.pages;
      if (book.rating !== null) addSample(all.metrics.rating, book.rating);
      if (book.pages !== null) addSample(all.metrics.pages, book.pages);
      addLength(all.metrics, book, null);
      continue;
    }
    book.readings.forEach((reading, readingIndex) => {
      const finish = reading.finishDate;
      const year = finish?.year;
      let yearly: MutablePeriod | undefined;
      if (finish !== null) {
        if (book.id === null) throw new Error('Finished statistics require persisted book IDs');
        yearly = years.get(year!);
        if (!yearly) {
          yearly = period();
          years.set(year!, yearly);
          occurrences.set(year!, []);
        }
        addFinished(all, book, finish.month, readingIndex);
        addFinished(yearly, book, finish.month, readingIndex);
        occurrences.get(year!)!.push(
          Object.freeze({
            bookId: book.id,
            title: book.title,
            author: book.author,
            rating: book.rating,
            finishDate: finish,
            readingIndex,
            originalIndex,
          }),
        );
        originalIndex++;
      }
      // All averages and length records include undated reading entries as well.
      if (finish === null) {
        if (book.rating !== null) addSample(all.metrics.rating, book.rating);
        if (book.pages !== null) addSample(all.metrics.pages, book.pages);
        addLength(all.metrics, book, readingIndex);
      }
      const ms =
        reading.customReadingTime?.milliSeconds ??
        (reading.startDate !== null && finish !== null
          ? (finish.difference(reading.startDate).inDays + 1) * 86_400_000
          : null);
      if (ms !== null) {
        addTime(all.metrics, book, readingIndex, ms);
        if (yearly) addTime(yearly.metrics, book, readingIndex, ms);
      }
    });
  }
  const sortedYears = [...years.keys()].sort((a, b) => b - a);
  return {
    statusCounts: Object.freeze(counts),
    years: Object.freeze(sortedYears),
    all: finishPeriod(all),
    byYear: new Map(sortedYears.map((year) => [year, finishPeriod(years.get(year)!)])),
    occurrencesByYear: new Map(
      sortedYears.map((year) => [year, Object.freeze(occurrences.get(year)!)]),
    ),
    coverById: covers,
  };
}

/** Absent years share a zero-valued period without inventing selector years. */
export function statisticsForYear(result: StatisticsResult, year: number): StatisticsPeriod {
  return result.byYear.get(year) ?? finishPeriod(period());
}

/** A lookup returns an empty list for years without eligible finishes. */
export function occurrencesForYear(
  result: StatisticsResult,
  year: number,
): readonly FinishedOccurrence[] {
  return result.occurrencesByYear.get(year) ?? [];
}
