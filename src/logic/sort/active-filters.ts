// Which filters of a list's sort state are switched on. Dart shows no indicator (scout §3.5);
// Bookshelf shows one next to the lists (documented deviation). Sorting and "ignore articles"
// are not filters. Favourite and finish years exist for the read list only (books_screen.dart:35-112).
import { BookStatus } from '../../core/constants/enums/book-status';
import type { ListKind, SortState } from './sort-state';

export function activeFilterCount(state: SortState, listKind: ListKind): number {
  let n = 0;
  if (listKind === BookStatus.read) {
    if (state.onlyFavourite) n++;
    if (state.years !== null) n++;
  }
  if (state.tags !== null) n++;
  if (state.bookType !== null) n++;
  if (state.genres.length > 0) n++;
  return n;
}
