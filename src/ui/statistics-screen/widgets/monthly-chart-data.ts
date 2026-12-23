import { BookFormat } from '../../../core/constants/enums/enums';
import type { BookReadStat } from '../../../model/book-read-stat';
import { t, type StringKey } from '../../../core/i18n/en';

const monthKeys: readonly StringKey[] = [
  'bookshelf_month_january',
  'bookshelf_month_february',
  'bookshelf_month_march',
  'bookshelf_month_april',
  'bookshelf_month_may',
  'bookshelf_month_june',
  'bookshelf_month_july',
  'bookshelf_month_august',
  'bookshelf_month_september',
  'bookshelf_month_october',
  'bookshelf_month_november',
  'bookshelf_month_december',
];

export function monthName(index: number): string {
  return t(monthKeys[index]!);
}

const shortMonths = [
  'january_short',
  'february_short',
  'march_short',
  'april_short',
  'may_short',
  'june_short',
  'july_short',
  'august_short',
  'september_short',
  'october_short',
  'november_short',
  'december_short',
] as const;

export function shortMonthName(index: number): string {
  return t(shortMonths[index]!);
}

export interface MonthlyChartRow {
  readonly paper: number;
  readonly ebook: number;
  readonly audio: number;
  readonly total: number;
  readonly positive: number;
  readonly negative: number;
  readonly hasComponent: boolean;
}

export interface MonthlyChartData {
  readonly rows: readonly MonthlyChartRow[];
  readonly domain: readonly [number, number];
  readonly sums: Readonly<Pick<MonthlyChartRow, 'paper' | 'ebook' | 'audio' | 'total'>>;
}

/** Prepare signed stacks once; paper formats are combined before separating signs. */
export function monthlyChartData(series: BookReadStat): MonthlyChartData {
  const rows = Array.from({ length: 12 }, (_, i): MonthlyChartRow => {
    const paper =
      (series.byFormat[BookFormat.paperback][i] ?? 0) +
      (series.byFormat[BookFormat.hardcover][i] ?? 0);
    const ebook = series.byFormat[BookFormat.ebook][i] ?? 0;
    const audio = series.byFormat[BookFormat.audiobook][i] ?? 0;
    const values = [paper, ebook, audio];
    return {
      paper,
      ebook,
      audio,
      total: paper + ebook + audio,
      positive: values.reduce((sum, value) => sum + Math.max(0, value), 0),
      negative: values.reduce((sum, value) => sum + Math.min(0, value), 0),
      hasComponent: values.some((value) => value !== 0),
    };
  });
  const highest = Math.max(...rows.map((row) => row.positive));
  const lowest = Math.min(...rows.map((row) => row.negative));
  const domain: readonly [number, number] =
    highest === 0 && lowest === 0 ? [0, 1] : [lowest * 1.2, highest * 1.2];
  const sums = rows.reduce(
    (sum, row) => ({
      paper: sum.paper + row.paper,
      ebook: sum.ebook + row.ebook,
      audio: sum.audio + row.audio,
      total: sum.total + row.total,
    }),
    { paper: 0, ebook: 0, audio: 0, total: 0 },
  );
  return { rows, domain, sums };
}
