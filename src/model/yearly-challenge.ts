// Port of lib/model/yearly_challenge.dart. `monthly` is Bookshelf's own: Openreads ignores the key.

/** The largest goal the app takes. */
export const MAX_GOAL = 999999;

/** A goal for every month of a year; a target that is not set is null. */
export interface MonthlyGoal {
  readonly books: number | null;
  readonly pages: number | null;
}

export interface YearlyChallengeJSON {
  year: number;
  books: number | null;
  pages: number | null;
  monthly?: MonthlyGoal;
}

export class YearlyChallenge {
  /** Null when neither of its targets is set. */
  readonly monthly: MonthlyGoal | null;

  constructor(
    readonly year: number,
    readonly books: number | null,
    readonly pages: number | null,
    monthly: MonthlyGoal | null = null,
  ) {
    this.monthly = monthlyGoal(monthly);
  }

  /**
   * Like Dart, `year` must be an int and `books`/`pages` an int or null; anything else throws.
   * A damaged `monthly` is just not set: it must not make the year's goal unreadable.
   */
  static fromJSON(json: Record<string, unknown>): YearlyChallenge {
    if (!Number.isInteger(json.year)) throw new Error('YearlyChallenge: year must be an integer');
    return new YearlyChallenge(
      json.year as number,
      intOrNull(json.books, 'books'),
      intOrNull(json.pages, 'pages'),
      monthlyGoal(json.monthly),
    );
  }

  /** `monthly` comes last and only when set: without it the bytes are those of Openreads. */
  toJSON(): YearlyChallengeJSON {
    const json = { year: this.year, books: this.books, pages: this.pages };
    return this.monthly === null ? json : { ...json, monthly: this.monthly };
  }
}

/** The monthly goal in `value`, keeping the targets from 1 to `MAX_GOAL`; null when none is. */
function monthlyGoal(value: unknown): MonthlyGoal | null {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return null;
  const { books, pages } = value as Record<string, unknown>;
  const goal = { books: target(books), pages: target(pages) };
  return goal.books === null && goal.pages === null ? null : goal;
}

function target(v: unknown): number | null {
  return Number.isInteger(v) && (v as number) >= 1 && (v as number) <= MAX_GOAL
    ? (v as number)
    : null;
}

function intOrNull(v: unknown, field: string): number | null {
  if (v === null || v === undefined) return null;
  if (!Number.isInteger(v)) throw new Error(`YearlyChallenge: ${field} must be an integer or null`);
  return v as number;
}
