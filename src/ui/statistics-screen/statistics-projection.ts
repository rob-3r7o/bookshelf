import type { StatisticsResult } from '../../logic/statistics/compute-statistics';
import type { YearlyChallenge } from '../../model/yearly-challenge';

export type StatisticsYear = 'all' | number;

/** All, then the sparse union of current, finished, and stored goal years. */
export function selectableYears(
  result: StatisticsResult,
  goals: readonly YearlyChallenge[],
  currentYear: number,
): readonly StatisticsYear[] {
  const years = new Set<number>([currentYear, ...result.years]);
  for (const goal of goals) years.add(goal.year);
  return ['all', ...[...years].sort((a, b) => b - a)];
}

export function parseStatisticsYear(
  raw: string | null,
  years: readonly StatisticsYear[],
): StatisticsYear | null {
  if (raw === null || raw === 'all') return 'all';
  if (!/^-?(0|[1-9]\d*)$/.test(raw)) return null;
  const year = Number(raw);
  return Number.isSafeInteger(year) && years.includes(year) ? year : null;
}

export function statisticsPath(year: StatisticsYear): string {
  return `/statistics?year=${year}`;
}
