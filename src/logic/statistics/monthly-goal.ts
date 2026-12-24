// The months of a year against a monthly goal. No Dart counterpart.

export interface MonthlyTally {
  /** What the running month has so far; null when the year is not today's. */
  readonly running: number | null;
  /** In how many of the `months` the goal was reached. */
  readonly reached: number;
  /**
   * The months that count: those that are over, and the running one once it has reached the goal
   * (nobody has failed a month that is still running).
   */
  readonly months: number;
}

/**
 * `byMonth` is what was finished in each month of `year`: `booksByMonth.all` or
 * `pagesByMonth.all`, so that the months add up to what the yearly goal counts.
 */
export function tallyMonths(
  byMonth: readonly number[],
  target: number,
  year: number,
  today: Date,
): MonthlyTally {
  const thisYear = today.getFullYear();
  const over = year < thisYear ? 12 : year > thisYear ? 0 : today.getMonth();
  const running = year === thisYear ? byMonth[over]! : null;
  const done = running !== null && running >= target ? 1 : 0;
  return {
    running,
    reached: byMonth.slice(0, over).filter((n) => n >= target).length + done,
    months: over + done,
  };
}
