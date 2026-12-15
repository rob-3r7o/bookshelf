// Port of lib/model/book_from_backup_v3.dart and Book.fromBookFromBackupV3 (lib/model/book.dart).
// Rows of the `Book` table inside an Openreads 1.x (v3) backup's books.sql.
import { BookFormat } from '../core/constants/enums/book-format';
import { BookStatus } from '../core/constants/enums/book-status';
import { dartDoubleToString, dartIntTryParse } from '../core/helpers/csv/dart-number';
import { Book } from './book';
import { DartDateTime } from './dart-date-time';
import { Reading } from './reading';

export interface BookFromBackupV3 {
  id: number | null;
  bookTitle: string | null;
  bookAuthor: string | null;
  bookStatus: string | null;
  bookRating: number | null;
  bookIsFav: number | null;
  bookIsDeleted: number | null;
  bookStartDate: string | null;
  bookFinishDate: string | null;
  bookNumberOfPages: number | null;
  bookPublisher: string | null;
  bookPublishYear: number | null;
  bookISBN13: string | null;
  bookISBN10: string | null;
  bookOLID: string | null;
  bookTags: string | null;
  bookNotes: string | null;
  bookCoverImg: Uint8Array | null;
}

// Dart's `as T?` casts: null passes, a wrong type throws.
function cast<T>(value: unknown, field: string, ok: (v: unknown) => v is T): T | null {
  if (value === null || value === undefined) return null;
  if (!ok(value)) throw new Error(`BookFromBackupV3: field "${field}" has the wrong type`);
  return value;
}
const isString = (v: unknown): v is string => typeof v === 'string';
const isInt = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v);
const isNumber = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const isBytes = (v: unknown): v is Uint8Array => v instanceof Uint8Array;

/** `BookFromBackupV3.fromJson`. */
export function bookFromBackupV3FromJson(json: Record<string, unknown>): BookFromBackupV3 {
  return {
    id: cast(json.id, 'id', isInt),
    bookTitle: cast(json.item_bookTitle, 'item_bookTitle', isString),
    bookAuthor: cast(json.item_bookAuthor, 'item_bookAuthor', isString),
    bookStatus: cast(json.item_bookStatus, 'item_bookStatus', isString),
    // SQLite REAL; JS can't tell 4.0 from 4, so integers are accepted (Dart would get a double).
    bookRating: cast(json.item_bookRating, 'item_bookRating', isNumber),
    bookIsFav: cast(json.item_bookIsFav, 'item_bookIsFav', isInt),
    bookIsDeleted: cast(json.item_bookIsDeleted, 'item_bookIsDeleted', isInt),
    bookStartDate: cast(json.item_bookStartDate, 'item_bookStartDate', isString),
    bookFinishDate: cast(json.item_bookFinishDate, 'item_bookFinishDate', isString),
    bookNumberOfPages: cast(json.item_bookNumberOfPages, 'item_bookNumberOfPages', isInt),
    bookPublisher: cast(json.item_bookPublisher, 'item_bookPublisher', isString),
    bookPublishYear: cast(json.item_bookPublishYear, 'item_bookPublishYear', isInt),
    bookISBN13: cast(json.item_bookISBN13, 'item_bookISBN13', isString),
    bookISBN10: cast(json.item_bookISBN10, 'item_bookISBN10', isString),
    bookOLID: cast(json.item_bookOLID, 'item_bookOLID', isString),
    bookTags: cast(json.item_bookTags, 'item_bookTags', isString),
    bookNotes: cast(json.item_bookNotes, 'item_bookNotes', isString),
    bookCoverImg: cast(json.item_bookCoverImg, 'item_bookCoverImg', isBytes),
  };
}

/** Dart `int.parse`: throws instead of returning null. */
function intParse(s: string, field: string): number {
  const n = dartIntTryParse(s);
  if (n === null) throw new Error(`BookFromBackupV3: ${field} "${s}" is not an integer`);
  return n;
}

const noDate = (s: string | null) => s === null || s === 'null' || s === 'none';

/**
 * Dart `toString()` of a jsonDecode value. Deviation: JSON.parse can't tell 1.0 from 1, so a
 * double with an integral value prints as "1" where Dart prints "1.0".
 */
function dartToString(v: unknown): string {
  if (v === null) return 'null';
  if (typeof v === 'string') return v;
  if (typeof v === 'boolean') return v ? 'true' : 'false';
  if (typeof v === 'number') return Number.isInteger(v) ? String(v) : dartDoubleToString(v);
  if (Array.isArray(v)) return `[${v.map(dartToString).join(', ')}]`;
  if (typeof v === 'object') {
    return `{${Object.entries(v as Record<string, unknown>)
      .map(([k, x]) => `${k}: ${dartToString(x)}`)
      .join(', ')}}`;
  }
  return 'null'; // unreachable: JSON values are covered above
}

/**
 * `Book.fromBookFromBackupV3(oldBook, blurHash)`. The original id is dropped (Dart inserts the
 * book as new). `hasCover` is decided by the caller from `bookCoverImg`; Dart sets it when the
 * bytes are non-null, we when they are non-empty (an empty file is no cover, as for v4/v5).
 */
export function bookFromBookFromBackupV3(
  old: BookFromBackupV3,
  blurHash: string | null,
  clock: () => number = Date.now,
): Book {
  let tags: string | null = null;
  if (old.bookTags !== null && old.bookTags !== 'null') {
    const decoded: unknown = JSON.parse(old.bookTags);
    if (!Array.isArray(decoded)) throw new Error('BookFromBackupV3: tags are not a list');
    // Dart: jsonDecode(tags).join('|||||') — join() calls toString() on every element.
    tags = decoded.map(dartToString).join('|||||');
  }
  const readings =
    noDate(old.bookStartDate) && noDate(old.bookFinishDate)
      ? []
      : [
          new Reading(
            noDate(old.bookStartDate)
              ? null
              : DartDateTime.fromEpochMs(intParse(old.bookStartDate, 'start date')),
            noDate(old.bookFinishDate)
              ? null
              : DartDateTime.fromEpochMs(intParse(old.bookFinishDate, 'finish date')),
            null,
          ),
        ];
  const status =
    old.bookStatus === 'not_finished'
      ? BookStatus.unfinished
      : old.bookStatus === 'to_read'
        ? BookStatus.forLater
        : old.bookStatus === 'in_progress'
          ? BookStatus.inProgress
          : BookStatus.read;
  return new Book({
    title: old.bookTitle ?? '',
    author: old.bookAuthor ?? '',
    status,
    // Dart `(rating * 10).toInt()`: truncation toward zero.
    rating: old.bookRating !== null ? Math.trunc(old.bookRating * 10) : null,
    favourite: old.bookIsFav === 1,
    deleted: old.bookIsDeleted === 1,
    pages: old.bookNumberOfPages,
    publisher: old.bookPublisher,
    publicationYear: old.bookPublishYear,
    isbn: old.bookISBN13 ?? old.bookISBN10,
    olid: old.bookOLID,
    tags,
    notes: old.bookNotes,
    blurHash,
    bookFormat: BookFormat.paperback,
    hasCover: false,
    readings,
    dateAdded: DartDateTime.now(clock),
    dateModified: DartDateTime.now(clock),
  });
}
