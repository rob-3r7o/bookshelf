// Port of the sorting and filtering parts of lib/ui/books_screen/books_screen.dart:35-771. Dart has four near-identical copies
// (_sortReadList, _sortInProgressList, _sortForLaterList, _sortUnfinishedList) and ten sort
// functions with the same skeleton; here it is one pure function.
//
// Semantics kept from Dart:
// - filters in Dart's order: favourite (read list only), finish years (read list only), tags,
//   book format; a filter is applied only when its state field is non-null / true;
// - strings compare by UTF-16 code unit (Dart `String.compareTo`), never localeCompare;
// - "nulls last" in both directions: books without a value are appended after the sorted
//   ones in input order and are never reversed;
// - the direction applies at EVERY level of a comparator chain, tie-breakers included;
// - the publication-year step runs only when BOTH books have a year;
// - dates compare by milliseconds since the epoch; "latest" start/finish date per book is
//   chosen by `isAfter` (microsecond precision) first.
//
// Intentional deviations (documented improvements):
// - the input array is never reordered (Dart sorts the shared stream snapshot in place);
// - keys (`getTitleSortKey`, removeDiacritics(lower)) are computed once per book, not inside
//   the comparator;
// - ties that the chain does not resolve keep INPUT order (JS sort is stable; Dart's List.sort
//   is not, so equal keys came out in an unspecified order there). Descending does not reverse
//   tied books: they stay in input order;
// - the "pubYear step only if both non-null" chain is not a strict weak order when some books
//   lack a year (A(1990) ~ B(null) by title, B ~ C(1980) by title, but A vs C by year). Dart's
//   result then depends on its sort algorithm; ours is deterministic for a given input order
//   but is not claimed to match Dart in that corner case.
import { SortType } from '../../core/constants/enums/sort-type';
import {
  getLatestFinishDate,
  getLatestStartDate,
  getTitleSortKey,
  removeDiacritics,
} from '../../core/helpers/helpers';
import type { Book } from '../../model/book';
import { BookStatus } from '../../core/constants/enums/book-status';
import { SELECTION_SEPARATOR, type ListKind, type SortState } from './sort-state';

/** Returns a new array; neither the array nor the books are modified. */
export function applySortAndFilter(
  books: readonly Book[],
  sortState: SortState,
  listKind: ListKind,
): Book[] {
  let list: Book[] = [...books];

  // Only the read list has the favourite and year filters (books_screen.dart:35-58 vs :60-112).
  if (listKind === BookStatus.read) {
    if (sortState.onlyFavourite) list = list.filter((b) => b.favourite);
    if (sortState.years !== null) list = filterYears(list, sortState.years);
  }
  if (sortState.tags !== null) {
    list = filterTags(list, sortState.tags, sortState.filterTagsAsAnd, sortState.filterOutTags);
  }
  if (sortState.bookType !== null) {
    const format = sortState.bookType;
    list = list.filter((b) => b.bookFormat === format);
  }

  return sortBooks(list, sortState.sortType, sortState.isAsc, sortState.ignoreArticles);
}

// --- Filters (books_screen.dart:114-300) ---

/** `_filterOutYears`: any reading whose finish date has a selected year (the date's own year). */
function filterYears(list: Book[], years: string): Book[] {
  const selected = new Set(years.split(SELECTION_SEPARATOR));
  return list.filter((b) =>
    b.readings.some((r) => r.finishDate !== null && selected.has(String(r.finishDate.year))),
  );
}

/**
 * `_filterTags`: exclude is checked first, then AND, then OR. Exact, case-sensitive string
 * equality of the `|||||`-separated parts; the stored `tags` split is not trimmed or filtered.
 * OR and AND drop books without tags; exclude keeps them.
 */
function filterTags(list: Book[], tags: string, asAnd: boolean, exclude: boolean): Book[] {
  const selected = tags.split(SELECTION_SEPARATOR);
  return list.filter((book) => {
    if (book.tags === null) return exclude;
    const bookTags = book.tags.split(SELECTION_SEPARATOR);
    if (exclude) return !selected.some((t) => bookTags.includes(t));
    if (asAnd) return selected.every((t) => bookTags.includes(t));
    return bookTags.some((t) => selected.includes(t));
  });
}

// --- Sorting (books_screen.dart:300-771) ---

type Key = string | number;

interface Entry {
  book: Book;
  /** `getTitleSortKey(title, ignoreArticles)`. */
  title: string;
  /** Primary sort value; null = the book has no value (appended after, input order). */
  primary: Key | null;
}

/** Which tie-breakers follow the primary key. */
type Chain = 'none' | 'title' | 'pubYearThenTitle';

/** Dart `String.compareTo` for strings (UTF-16 code units) and `int.compareTo` for numbers. */
function cmp(a: Key, b: Key): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

/** `removeDiacritics(x.toLowerCase())`: the key of byAuthor and byPublisher (not trimmed). */
const lowerKey = (s: string): string => removeDiacritics(s.toLowerCase());

function sortBooks(
  list: Book[],
  sortType: SortType,
  isAsc: boolean,
  ignoreArticles: boolean,
): Book[] {
  const chain: Chain =
    sortType === SortType.byTitle
      ? 'none'
      : sortType === SortType.byPublisher || sortType === SortType.byPublicationYear
        ? 'title'
        : 'pubYearThenTitle';
  const dir = isAsc ? 1 : -1;

  const withValue: Entry[] = [];
  const withoutValue: Book[] = [];
  for (const book of list) {
    const title = getTitleSortKey(book.title, ignoreArticles);
    const primary = primaryKey(book, sortType, title);
    if (primary === null) withoutValue.push(book);
    else withValue.push({ book, title, primary });
  }

  withValue.sort((a, b) => {
    // Level 1: the primary key (byTitle: the title key itself, no further level).
    const first = dir * cmp(a.primary as Key, b.primary as Key);
    if (first !== 0 || chain === 'none') return first;
    // Level 2: publication year, only when both books have one.
    if (chain === 'pubYearThenTitle') {
      const ay = a.book.publicationYear;
      const by = b.book.publicationYear;
      if (ay !== null && by !== null) {
        const second = dir * cmp(ay, by);
        if (second !== 0) return second;
      }
    }
    // Last level: title key. Equal titles return 0 and the stable sort keeps input order.
    return dir * cmp(a.title, b.title);
  });

  return [...withValue.map((e) => e.book), ...withoutValue];
}

function primaryKey(book: Book, sortType: SortType, titleKey: string): Key | null {
  switch (sortType) {
    case SortType.byTitle:
      return titleKey;
    case SortType.byAuthor:
      return lowerKey(book.author);
    case SortType.byRating:
      return book.rating; // 0 counts as rated
    case SortType.byPages:
      return book.pages;
    case SortType.byDateAdded:
      return book.dateAdded.epochMs;
    case SortType.byDateModified:
      return book.dateModified.epochMs;
    case SortType.byStartDate:
      return getLatestStartDate(book)?.epochMs ?? null;
    case SortType.byFinishDate:
      return getLatestFinishDate(book)?.epochMs ?? null;
    case SortType.byPublisher:
      return book.publisher === null ? null : lowerKey(book.publisher); // '' counts as a value
    case SortType.byPublicationYear:
      return book.publicationYear;
  }
}
