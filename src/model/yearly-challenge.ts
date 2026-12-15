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

  static fromJSON(json: Record<string, unknown>): YearlyChallenge {
    if (typeof json.year !== 'number') throw new Error('YearlyChallenge: missing year');
    return new YearlyChallenge(json.year, numOrNull(json.books), numOrNull(json.pages));
  }

  toJSON(): YearlyChallengeJSON {
    return { year: this.year, books: this.books, pages: this.pages };
  }
}

function numOrNull(v: unknown): number | null {
  return typeof v === 'number' ? v : null;
}
