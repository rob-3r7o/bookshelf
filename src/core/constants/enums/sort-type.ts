// Port of lib/core/constants/enums/sort_type.dart. Declaration order matters: Openreads persists
// the index (SortState `sort_type`).
export const SortType = {
  byTitle: 0,
  byAuthor: 1,
  byRating: 2,
  byPages: 3,
  byStartDate: 4,
  byFinishDate: 5,
  byPublicationYear: 6,
  byDateAdded: 7,
  byDateModified: 8,
  byPublisher: 9,
} as const;
export type SortType = (typeof SortType)[keyof typeof SortType];

/** Index → SortType; null when unknown (callers fall back to byTitle like SortState.fromJson). */
export function parseSortType(value: unknown): SortType | null {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= 9
    ? (value as SortType)
    : null;
}
