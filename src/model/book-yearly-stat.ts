// Port of lib/model/book_yearly_stat.dart
/** One period's scalar metrics and first-in-input record winners. */
export interface BookRecordStat {
  readonly bookId: number | null;
  readonly title: string;
  readonly author: string;
  readonly value: number;
  readonly readingIndex: number | null;
}

export interface SampleAverage {
  readonly sum: number;
  readonly count: number;
  /** Null means no sample. A sampled zero remains zero. */
  readonly value: number | null;
}

export interface BookYearlyStat {
  readonly finishedBooks: number;
  readonly finishedPages: number;
  /** Rating is in stars, rounded to one decimal. */
  readonly averageRating: SampleAverage;
  /** Pages are rounded to the nearest integer. */
  readonly averagePages: SampleAverage;
  /** Signed milliseconds, truncated toward zero before display. */
  readonly averageReadingTime: SampleAverage;
  readonly longestBook: BookRecordStat | null;
  readonly shortestBook: BookRecordStat | null;
  readonly fastestBook: BookRecordStat | null;
  readonly slowestBook: BookRecordStat | null;
}
