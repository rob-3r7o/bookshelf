import type { FinishedOccurrence, StatisticsPeriod } from './compute-statistics';

export interface SummaryOptions {
  rating: number;
  sort: 'finish' | 'rating' | 'title';
  direction: 'asc' | 'desc';
  covers: boolean;
  rereads: boolean;
  booksGoal: boolean;
  pagesGoal: boolean;
  theme: 'dark' | 'light';
}

export const defaultSummaryOptions: Readonly<SummaryOptions> = Object.freeze({
  rating: 0,
  sort: 'finish',
  direction: 'asc',
  covers: false,
  rereads: true,
  booksGoal: true,
  pagesGoal: false,
  theme: 'dark',
});

export function parseSummaryOptions(params: URLSearchParams): SummaryOptions {
  const rating = Number(params.get('rating'));
  const choice = <T extends string>(key: string, values: readonly T[], fallback: T): T => {
    const value = params.get(key);
    return values.find((item) => item === value) ?? fallback;
  };
  const flag = (key: string, fallback: boolean) =>
    choice(key, ['0', '1'], fallback ? '1' : '0') === '1';
  return {
    rating:
      params.has('rating') && rating >= 0 && rating <= 5 && rating * 2 === Math.trunc(rating * 2)
        ? rating
        : 0,
    sort: choice('sort', ['finish', 'rating', 'title'], 'finish'),
    direction: choice('direction', ['asc', 'desc'], 'asc'),
    covers: flag('covers', false),
    rereads: flag('rereads', true),
    booksGoal: flag('booksGoal', true),
    pagesGoal: flag('pagesGoal', false),
    theme: choice('theme', ['dark', 'light'], 'dark'),
  };
}

export function summaryOptionsPath(year: number, options: SummaryOptions): string {
  const params = new URLSearchParams();
  for (const key of Object.keys(defaultSummaryOptions) as (keyof SummaryOptions)[]) {
    if (options[key] !== defaultSummaryOptions[key]) {
      const value = options[key];
      params.set(key, typeof value === 'boolean' ? (value ? '1' : '0') : String(value));
    }
  }
  const query = params.toString();
  return `/statistics/year/${year}${query ? `?${query}` : ''}`;
}

export interface YearSummarySelection {
  readonly period: StatisticsPeriod;
  readonly matches: readonly FinishedOccurrence[];
  readonly count: number;
  readonly tiles: readonly FinishedOccurrence[];
}

/** Selection is pure: no repository, cover bytes or clock access. */
export function selectYearSummary(
  period: StatisticsPeriod,
  occurrences: readonly FinishedOccurrence[],
  coverById: ReadonlyMap<number, boolean>,
  options: SummaryOptions,
): YearSummarySelection {
  let candidates: readonly FinishedOccurrence[] = occurrences;
  if (!options.rereads) {
    const latest = new Map<number, FinishedOccurrence>();
    for (const occurrence of occurrences) {
      const prior = latest.get(occurrence.bookId);
      if (
        !prior ||
        occurrence.finishDate.compareTo(prior.finishDate) > 0 ||
        (occurrence.finishDate.compareTo(prior.finishDate) === 0 &&
          occurrence.originalIndex < prior.originalIndex)
      )
        latest.set(occurrence.bookId, occurrence);
    }
    candidates = [...latest.values()];
  }
  const matches = candidates.filter(
    (item) =>
      (options.rating === 0 || (item.rating ?? 0) >= options.rating * 10) &&
      (!options.covers || (coverById.get(item.bookId) ?? false)),
  );
  const sign = options.direction === 'asc' ? 1 : -1;
  matches.sort((a, b) => {
    if (options.sort === 'rating') {
      const rating = ((a.rating ?? 0) - (b.rating ?? 0)) * sign;
      return rating || a.finishDate.compareTo(b.finishDate) || a.originalIndex - b.originalIndex;
    }
    const primary =
      options.sort === 'finish'
        ? a.finishDate.compareTo(b.finishDate)
        : compareTitles(a.title.toLowerCase(), b.title.toLowerCase());
    return primary * sign || a.originalIndex - b.originalIndex;
  });
  return { period, matches, count: matches.length, tiles: matches.slice(0, 52) };
}

// Dart String.compareTo compares UTF-16 code units.
function compareTitles(a: string, b: string) {
  return a < b ? -1 : a > b ? 1 : 0;
}
