// Two years side by side (P6-7). No Dart counterpart.
import { BookFormat } from '../../core/constants/enums/enums';
import {
  occurrencesForYear,
  statisticsForYear,
  type StatisticsPeriod,
  type StatisticsResult,
} from './compute-statistics';

export interface YearComparison {
  year: number;
  other: number;
  /** Both years up to today's day and month, when one of them is not over yet. */
  soFar: readonly [number, number] | null;
  periods: readonly [StatisticsPeriod, StatisticsPeriod];
  /** Finished books for each month, `year` first. */
  months: readonly (readonly [number, number])[];
}

const FORMATS = Object.values(BookFormat);
const booksIn = (period: StatisticsPeriod, month: number) =>
  FORMATS.reduce<number>(
    (sum, format) => sum + (period.booksByMonth.byFormat[format][month] ?? 0),
    0,
  );

export function compareYears(
  result: StatisticsResult,
  year: number,
  other: number,
  today: Date,
): YearComparison {
  const periods = [statisticsForYear(result, year), statisticsForYear(result, other)] as const;
  const until = (today.getMonth() + 1) * 100 + today.getDate();
  const finishedBy = (y: number) =>
    occurrencesForYear(result, y).filter(
      ({ finishDate }) => finishDate.month * 100 + finishDate.day <= until,
    ).length;
  const current = today.getFullYear();
  return {
    year,
    other,
    soFar: year === current || other === current ? [finishedBy(year), finishedBy(other)] : null,
    periods,
    months: Array.from(
      { length: 12 },
      (_, month) => [booksIn(periods[0], month), booksIn(periods[1], month)] as const,
    ),
  };
}
