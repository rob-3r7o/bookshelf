// Statistics Openreads does not have (plans/phase-9.md contract 7): the authors, genres and tags read most,
// pages per day, and months or days in a row. Pure.
import { BookStatus } from '../../core/constants/enums/enums';
import { normalizeForSearch } from '../../core/helpers/helpers';
import type { Book } from '../../model/book';
import { genreKey, sortedGenres, type BookGenre } from '../../model/book-genre';
import { dayNumber, dayOf } from '../../model/progress-entry';

export interface Ranked<Name extends string = string> {
  /** As the first book has it. */
  readonly name: Name;
  /** Finished books, counted as `finishedBooks` does: a book read twice counts twice. */
  readonly count: number;
}
export interface Streak {
  readonly longest: number;
  /** The one that still goes on; 0 when there is none. */
  readonly current: number;
}
export interface MoreStatistics {
  /** Only names with more than one book: a list of single books says nothing. */
  readonly topAuthors: readonly Ranked[];
  /** Not yet by their names, which are in the language of the app. */
  readonly topGenres: readonly Ranked<BookGenre>[];
  readonly topTags: readonly Ranked[];
  /** Over the days on which at least one book was being read; null without such books. */
  readonly pagesPerDay: number | null;
  readonly monthsInARow: Streak;
  readonly daysInARow: Streak;
}

const TOP = 5;

class Ranking<Name extends string = string> {
  private readonly names = new Map<string, { name: Name; count: number }>();
  add(name: Name, key: string, count: number): void {
    const known = this.names.get(key);
    if (known) known.count += count;
    else this.names.set(key, { name, count });
  }
  top(): Ranked<Name>[] {
    return [...this.names.values()]
      .filter(({ count }) => count > 1)
      .sort((a, b) => b.count - a.count || (a.name < b.name ? -1 : 1))
      .slice(0, TOP);
  }
}

/** Runs of consecutive numbers; `last` is the newest that may still go on (this month, today). */
export function streakOf(numbers: ReadonlySet<number>, last: number): Streak {
  let longest = 0;
  for (const n of numbers) {
    if (numbers.has(n - 1)) continue;
    let length = 1;
    while (numbers.has(n + length)) length++;
    longest = Math.max(longest, length);
  }
  // The one under way is not over yet: nothing in it so far does not break the run.
  let end = numbers.has(last) ? last : last - 1;
  let current = 0;
  while (numbers.has(end--)) current++;
  return { longest, current };
}

/** Days covered by the periods, each day once. */
function daysCovered(periods: readonly (readonly [number, number])[]): number {
  let days = 0;
  let until = Number.NEGATIVE_INFINITY;
  for (const [from, to] of [...periods].sort((a, b) => a[0] - b[0])) {
    if (to <= until) continue;
    days += to - Math.max(from - 1, until);
    until = to;
  }
  return days;
}

interface Bucket {
  readonly authors: Ranking;
  readonly genres: Ranking<BookGenre>;
  readonly tags: Ranking;
  readonly months: Set<number>;
  readonly days: Set<number>;
  /** First and last day of each finished reading with pages, start and finish. */
  readonly periods: [number, number][];
  pages: number;
}
/** What was read, by year of the finish date (or of the progress), and all of it. */
export type ReadingIndex = ReadonlyMap<number | 'all', Bucket>;

const bucket = (): Bucket => ({
  authors: new Ranking(),
  genres: new Ranking(),
  tags: new Ranking(),
  months: new Set(),
  days: new Set(),
  periods: [],
  pages: 0,
});

/** One pass over the library, so that changing the year does not take another. */
export function indexReadings(books: readonly Book[]): ReadingIndex {
  const all = bucket();
  const index = new Map<number | 'all', Bucket>([['all', all]]);
  const of = (year: number): Bucket => {
    let found = index.get(year);
    if (!found) index.set(year, (found = bucket()));
    return found;
  };
  for (const book of books) {
    if (book.deleted) continue;
    for (const { day, unit } of book.progress) {
      if (unit === 'end') continue;
      for (const b of [all, of(Number(day.slice(0, 4)))]) b.days.add(dayNumber(day));
    }
    if (book.status !== BookStatus.read) continue;
    const times = new Map<Bucket, number>(book.readings.length === 0 ? [[all, 1]] : []);
    for (const { startDate, finishDate } of book.readings) {
      if (finishDate === null) continue;
      const from = startDate === null ? null : dayNumber(dayOf(startDate));
      const to = dayNumber(dayOf(finishDate));
      for (const b of [all, of(finishDate.year)]) {
        times.set(b, (times.get(b) ?? 0) + 1);
        b.months.add(finishDate.year * 12 + finishDate.month - 1);
        // Not `to < from`: a mistyped year such as 20255 has no day number (NaN).
        if (from === null || !(to >= from) || !book.pages) continue;
        b.periods.push([from, to]);
        b.pages += book.pages;
      }
    }
    if (times.size === 0) continue;
    const author = normalizeForSearch(book.author) || book.author;
    const genres = sortedGenres(book.genres);
    const tags = new Set(book.tagList);
    for (const [b, count] of times) {
      b.authors.add(book.author, author, count);
      for (const genre of genres) b.genres.add(genre, genreKey(genre), count);
      for (const tag of tags) b.tags.add(tag, tag, count);
    }
  }
  return index;
}

export function moreStatistics(
  index: ReadingIndex,
  year: number | 'all',
  today: Date,
): MoreStatistics {
  const { authors, genres, tags, months, days, periods, pages } = index.get(year) ?? bucket();
  return {
    topAuthors: authors.top(),
    topGenres: genres.top(),
    topTags: tags.top(),
    pagesPerDay: periods.length === 0 ? null : Math.round(pages / daysCovered(periods)),
    monthsInARow: streakOf(months, today.getFullYear() * 12 + today.getMonth()),
    daysInARow: streakOf(days, dayNumber(dayOf(today))),
  };
}
