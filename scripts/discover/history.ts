// The places of the last three weeks (`state/history.json`), and what they say about today's chart:
// where a book was a week ago, how long it has been there, and what climbs.
import { isDay } from '../../src/model/discover/charts.ts';
import { isChartCountry, type ChartCountry } from '../../src/model/discover/countries.ts';

export const HISTORY_FORMAT = 1;
/** So many days are kept, today included. */
export const HISTORY_DAYS = 21;

/**
 * The books of a chart by day (`YYYY-MM-DD`), the first in the chart first. A book is Apple's
 * number, or several joined by "+" when more than one edition of it was in the chart.
 */
export type ChartDays = Readonly<Record<string, readonly string[]>>;

export interface History {
  format: typeof HISTORY_FORMAT;
  charts: Partial<Record<ChartCountry, ChartDays>>;
}

const DAY_MS = 86_400_000;
/** Days are those of UTC everywhere in the job. */
export const dayOf = (time: number): string => new Date(time).toISOString().slice(0, 10);
export const daysFrom = (day: string, to: string): number =>
  Math.round((Date.parse(to) - Date.parse(day)) / DAY_MS);

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const isBook = (value: unknown) =>
  typeof value === 'string' && /^\d{1,20}(?:\+\d{1,20})*$/.test(value);

/** Null when any part of it is not as described here. Countries that have no chart any more are left out. */
export function parseHistory(text: string): History | null {
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    return null;
  }
  if (!isObject(json) || json.format !== HISTORY_FORMAT || !isObject(json.charts)) return null;
  const isValid = (days: unknown) =>
    isObject(days) &&
    Object.entries(days).every(
      ([day, books]) => isDay(day) && Array.isArray(books) && books.every(isBook),
    );
  if (!Object.values(json.charts).every(isValid)) return null;
  const charts = Object.entries(json.charts).filter(([country]) => isChartCountry(country));
  return { format: HISTORY_FORMAT, charts: Object.fromEntries(charts) };
}

/** The last day of all countries; null when there is none. */
export const lastDay = (history: History): string | null =>
  Object.values(history.charts)
    .flatMap((days) => Object.keys(days))
    .reduce<string | null>((last, day) => (last === null || day > last ? day : last), null);

/** With today's chart, in place of an earlier one of today, and without what is too old. */
export function withToday(days: ChartDays, today: string, books: readonly string[]): ChartDays {
  const kept = Object.entries({ ...days, [today]: books })
    .filter(([day]) => day <= today && daysFrom(day, today) < HISTORY_DAYS)
    .sort(([a], [b]) => (a < b ? -1 : 1));
  return Object.fromEntries(kept);
}

/** What the days before say about today's chart, by its places. */
export interface Movement {
  /** How many days ago the day was that today is compared with; 0 when there is none. */
  known: number;
  /** The place then, from 1; null when it was not in the chart. */
  was: (number | null)[];
  /** For how many days it has been in the chart without a break, today included. */
  days: number[];
  /** Places of `books`, from 0: what climbs, the most remarkable first. */
  climbing: number[];
}

/**
 * Compared is with the day nearest to a week ago, so a run that was left out does no harm. In the
 * first days that is a later one, at the very beginning yesterday: charts tremble from day to day,
 * but what climbs since yesterday is better than nothing.
 */
const WEEK = 7;
/** What is longer ago is not "lately". */
const LONGEST_AGO = 2 * WEEK;
/** Up to here every day counts: a day later than the compared one would hide what climbed since. */
const FIRST_DAYS = 3;
/** So many days without a chart are not taken for a break. */
const LONGEST_GAP = 3;

/** What counts as climbing: from this place up, by so many places, and so many books at most. */
const CLIMBING = { place: 60, places: 5, books: 40 };

/**
 * How remarkable it is to come from one place to another: the quotient, because sales fall about as
 * fast as places rise. So from 10 to 5 counts as much as from 60 to 30, and more than from 60 to 50.
 */
const climb = (from: number, to: number): number => Math.log(from / to);

export function movementOf(days: ChartDays, today: string, books: readonly string[]): Movement {
  const before = Object.keys(days)
    .filter((day) => day < today && daysFrom(day, today) < HISTORY_DAYS)
    .sort()
    .reverse()
    .map((day) => {
      const places = new Map<string, number>();
      days[day]!.forEach((book, i) => {
        for (const id of book.split('+')) places.set(id, places.get(id) ?? i + 1);
      });
      return { age: daysFrom(day, today), length: days[day]!.length, places };
    });
  const placeOn = (day: { places: ReadonlyMap<string, number> }, book: string): number | null => {
    const places = book.split('+').flatMap((id) => day.places.get(id) ?? []);
    return places.length === 0 ? null : Math.min(...places);
  };

  // `before` begins with the latest: of two that are equally near to a week ago, the older is taken.
  const then = before
    .filter(({ age }) => age <= LONGEST_AGO)
    .reduce<(typeof before)[number] | null>(
      (best, day) =>
        best === null || Math.abs(day.age - WEEK) <= Math.abs(best.age - WEEK) ? day : best,
      null,
    );

  // In small countries a few copies decide about the lower places, and most of them change every day.
  // So that a book that was missing on that one day is not taken for a new one, the days next to it
  // count as well: what `was` gives is the best place of the three.
  const around = before.filter(
    ({ age }) =>
      then !== null && Math.abs(age - then.age) <= 1 && (age >= then.age || then.age > FIRST_DAYS),
  );
  const was = books.map((book) => {
    const places = around.flatMap((day) => placeOn(day, book) ?? []);
    return places.length === 0 ? null : Math.min(...places);
  });
  const inChart = books.map((book) => {
    let since = 0;
    for (const day of before) {
      if (day.age - since > LONGEST_GAP || placeOn(day, book) === null) break;
      since = day.age;
    }
    return since + 1;
  });

  // A book that was not in the chart was at least one place below the last.
  const outside = Math.max(0, ...around.map(({ length }) => length)) + 1;
  const from = (i: number) => was[i] ?? outside;
  const climbing =
    then === null
      ? []
      : books
          .map((_, i) => i)
          .filter((i) => i < CLIMBING.place && from(i) - (i + 1) >= CLIMBING.places)
          .sort((a, b) => climb(from(b), b + 1) - climb(from(a), a + 1) || a - b)
          .slice(0, CLIMBING.books);

  return {
    known: then?.age ?? 0,
    was,
    days: inChart,
    climbing,
  };
}
