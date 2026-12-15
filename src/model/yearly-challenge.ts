// Port of lib/model/yearly_challenge.dart
export interface YearlyChallengeJSON {
  year: number;
  books: number | null;
  pages: number | null;
}

export class YearlyChallenge {
  constructor(
    readonly year: number,
    readonly books: number | null,
    readonly pages: number | null,
  ) {}

  /** Like Dart, `year` must be an int and `books`/`pages` an int or null; anything else throws. */
  static fromJSON(json: Record<string, unknown>): YearlyChallenge {
    if (!Number.isInteger(json.year)) throw new Error('YearlyChallenge: year must be an integer');
    return new YearlyChallenge(
      json.year as number,
      intOrNull(json.books, 'books'),
      intOrNull(json.pages, 'pages'),
    );
  }

  toJSON(): YearlyChallengeJSON {
    return { year: this.year, books: this.books, pages: this.pages };
  }
}

function intOrNull(v: unknown, field: string): number | null {
  if (v === null || v === undefined) return null;
  if (!Number.isInteger(v)) throw new Error(`YearlyChallenge: ${field} must be an integer or null`);
  return v as number;
}
