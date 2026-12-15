// Port of the sort options part of lib/ui/home_screen/widgets/sort_bottom_sheet.dart:30-78 (`_getValidSortOptions`).
import { BookStatus } from '../../core/constants/enums/book-status';
import { SortType } from '../../core/constants/enums/sort-type';
import type { ListKind } from './sort-state';

const COMMON_TAIL = [
  SortType.byPublisher,
  SortType.byPublicationYear,
  SortType.byDateAdded,
  SortType.byDateModified,
] as const;

const OPTIONS: Readonly<Record<ListKind, readonly SortType[]>> = {
  [BookStatus.read]: [
    SortType.byTitle,
    SortType.byAuthor,
    SortType.byRating,
    SortType.byPages,
    SortType.byStartDate,
    SortType.byFinishDate,
    ...COMMON_TAIL,
  ],
  [BookStatus.inProgress]: [
    SortType.byTitle,
    SortType.byAuthor,
    SortType.byPages,
    SortType.byStartDate,
    ...COMMON_TAIL,
  ],
  [BookStatus.forLater]: [SortType.byTitle, SortType.byAuthor, SortType.byPages, ...COMMON_TAIL],
  [BookStatus.unfinished]: [
    SortType.byTitle,
    SortType.byAuthor,
    SortType.byPages,
    SortType.byStartDate,
    ...COMMON_TAIL,
  ],
};

/** Sort types offered by a list's dropdown, in Dart's order. */
export function sortOptionsFor(listKind: ListKind): readonly SortType[] {
  return OPTIONS[listKind];
}
