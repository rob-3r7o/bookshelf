// Port of the sort-attribute part of lib/ui/books_screen/widgets/book_card_list.dart:42-111 (`_buildSortAttributeContent`):
// the extra value a list card shows for the list's current sort type. Structured data only; the
// labels ("Started on", "Pages", ...) and date formatting come from the i18n layer.
import { BookStatus } from '../../core/constants/enums/book-status';
import { SortType } from '../../core/constants/enums/sort-type';
import { getLatestFinishDate, getLatestStartDate } from '../../core/helpers/helpers';
import type { Book } from '../../model/book';
import type { DartDateTime } from '../../model/dart-date-time';
import type { SortState } from './sort-state';

export type SortAttribute =
  /** "N pages". */
  | { kind: 'pages'; value: number }
  /** Latest start date of the readings; show the date only. */
  | { kind: 'startDate'; value: DartDateTime }
  /** Latest finish date of the readings; show the date only. */
  | { kind: 'finishDate'; value: DartDateTime }
  /** Show the date and the time (see `formatHourMinute`). */
  | { kind: 'dateAdded'; value: DartDateTime }
  | { kind: 'dateModified'; value: DartDateTime }
  | { kind: 'publicationYear'; value: number };

/**
 * What to show for `book` when its list is sorted by `sortType`; null = nothing (byTitle,
 * byAuthor, byRating, byPublisher, or the book lacks the value).
 */
export function sortAttribute(book: Book, sortType: SortType): SortAttribute | null {
  switch (sortType) {
    case SortType.byPages:
      return book.pages !== null ? { kind: 'pages', value: book.pages } : null;
    // Without the one date the book is sorted by the other, and that is the one shown.
    case SortType.byStartDate:
      return started(book) ?? finished(book);
    case SortType.byFinishDate:
      return finished(book) ?? started(book);
    case SortType.byDateAdded:
      return { kind: 'dateAdded', value: book.dateAdded };
    case SortType.byDateModified:
      return { kind: 'dateModified', value: book.dateModified };
    case SortType.byPublicationYear:
      return book.publicationYear !== null
        ? { kind: 'publicationYear', value: book.publicationYear }
        : null;
    default:
      return null;
  }
}

function started(book: Book): SortAttribute | null {
  const value = getLatestStartDate(book);
  return value && { kind: 'startDate', value };
}
function finished(book: Book): SortAttribute | null {
  const value = getLatestFinishDate(book);
  return value && { kind: 'finishDate', value };
}

/** The card's own list decides: a book's status picks the sort state of its list (`:42-67`). */
export function sortAttributeForBook(
  book: Book,
  sortStates: Readonly<Record<BookStatus, Pick<SortState, 'sortType'>>>,
): SortAttribute | null {
  return sortAttribute(book, sortStates[book.status].sortType);
}

/** Dart `'${date.hour}:${date.minute.toString().padLeft(2, '0')}'`: hour not padded, 24 h. */
export function formatHourMinute(date: DartDateTime): string {
  return `${date.hour}:${String(date.minute).padStart(2, '0')}`;
}
