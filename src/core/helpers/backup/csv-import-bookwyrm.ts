// Port of lib/core/helpers/backup/csv_import_bookwyrm.dart
//
// `parseBookwyrmCsv` is the pure part of `_parseCSV`; `importBookwyrmCsv` adds
// `bookCubit.importAdditionalBooks` (one locked transaction, one event).
//
// Fatal (whole file refused, nothing written, `CsvImportError`): invalid UTF-8 (`utf8.decode`).
// That is the only file-level failure in the Dart code: there is no header check and no pre-scan
// (an empty file or a header-only file simply imports nothing). Everything else is per row,
// inside `_parseBook`'s `try`: the columns title, author_text, isbn_10, isbn_13, openlibrary_key,
// rating and review_content must exist in the header (and the row must reach them), otherwise
// every row is skipped; an unparseable timestamp (`DateTime.parse` throws) or a rating of
// NaN/Infinity skips that row.
//
// Optional columns (exports from BookWyrm 0.7.1 and older have no shelf and date columns): `shelf`,
// `start_date`, `finish_date`, `stopped_date`, `shelf_date`. Without `shelf` every book is "read";
// without the dates there are no readings and the date added is "now".
//
// Timestamps go through `DartDateTime.parse`, like `DateTime.parse`: BookWyrm writes offsets
// (`2024-01-20 00:00:00+00:00`), which give UTC values; no offset gives local values.
//
// Deviation: Dart shows a snackbar per skipped row; we collect `{ row, reason }`.
// Deviations (P5A-9): a file ending inside quotes is refused and a row with `@@@@@` is skipped
// (csv-import-common.ts).
import { BookStatus } from '../../constants/enums/enums';
import { Book } from '../../../model/book';
import { DartDateTime } from '../../../model/dart-date-time';
import { Reading } from '../../../model/reading';
import type { Repository } from '../../../resources/repository';
import { dartDoubleTryParse, dartRound } from '../csv/dart-number';
import {
  decodeCsvBytes,
  decodeCsvFile,
  CsvColumnError,
  readableCell,
  skippedRow,
  storable,
  type CsvParseOptions,
  type CsvParseResult,
  type SkippedRow,
} from './csv-import-common';
import { runAtOnce } from '../in-slices';

export type BookwyrmCsvOptions = CsvParseOptions;

/** Dart `_parseCSV` without the insert. Throws `CsvImportError` for invalid UTF-8. */
export function parseBookwyrmCsv(
  csvBytes: Uint8Array,
  options: BookwyrmCsvOptions = {},
): CsvParseResult {
  return runAtOnce(bookwyrmCsvSteps(csvBytes, options));
}

/** `parseBookwyrmCsv`, yielding between rows (in-slices.ts). */
export function* bookwyrmCsvSteps(
  csvBytes: Uint8Array,
  options: BookwyrmCsvOptions = {},
): Generator<void, CsvParseResult> {
  const clock = options.clock ?? Date.now;
  const { rows: csv, numbers } = decodeCsvFile(decodeCsvBytes(csvBytes));
  const books: Book[] = [];
  const skipped: SkippedRow[] = [];
  for (let i = 1; i < csv.length; i++) {
    yield;
    try {
      books.push(storable(parseBook(i, csv, clock)));
    } catch (e) {
      skipped.push(skippedRow(numbers[i]!, e, readableCell(csv, i, 'title')));
    }
  }
  return { books, skipped };
}

/** Parse, then `importAdditionalBooks`. Returns the new ids and the skipped rows. */
export async function importBookwyrmCsv(
  repo: Pick<Repository, 'importAdditionalBooks'>,
  csvBytes: Uint8Array,
  options: BookwyrmCsvOptions = {},
): Promise<{ ids: number[]; skipped: SkippedRow[] }> {
  const { books, skipped } = parseBookwyrmCsv(csvBytes, options);
  const ids = await repo.importAdditionalBooks(books);
  return { ids, skipped };
}

/** Value of a column that may be absent from the header (`null`); throws for a short row. */
function optionalCell(i: number, csv: string[][], name: string): string | null {
  const index = (csv[0] as string[]).indexOf(name);
  if (index === -1) return null;
  return cell(i, csv, name, index);
}

/** `csv[i][csv[0].indexOf(name)].toString()`; throws like Dart's RangeError when it can't. */
function requiredCell(i: number, csv: string[][], name: string): string {
  const index = (csv[0] as string[]).indexOf(name);
  if (index === -1) throw new CsvColumnError('missing-column', name);
  return cell(i, csv, name, index);
}

function cell(i: number, csv: string[][], name: string, index: number): string {
  const row = csv[i] as string[];
  if (index >= row.length) throw new CsvColumnError('missing-value', name);
  return row[index] as string;
}

function parseBook(i: number, csv: string[][], clock: () => number): Book {
  // Same order as the arguments of the Dart `Book(...)` call.
  const title = requiredCell(i, csv, 'title');
  const author = requiredCell(i, csv, 'author_text');
  const isbn = getISBN(i, csv);
  const olid = nonEmptyOrNull(requiredCell(i, csv, 'openlibrary_key'));
  const rating = getRating(i, csv);
  const myReview = nonEmptyOrNull(requiredCell(i, csv, 'review_content'));
  const status = getStatus(i, csv);
  const readings = getReadings(i, csv);
  const dateAdded = getDateAdded(i, csv, clock);
  return new Book({
    title,
    author,
    isbn,
    olid,
    rating,
    myReview,
    status,
    readings,
    dateAdded,
    dateModified: DartDateTime.now(clock),
  });
}

function nonEmptyOrNull(s: string): string | null {
  return s !== '' ? s : null;
}

function getISBN(i: number, csv: string[][]): string | null {
  // isbn_10: 1848872275, 067088040X; isbn_13: 9780670880409
  const isbn10 = requiredCell(i, csv, 'isbn_10');
  const isbn13 = requiredCell(i, csv, 'isbn_13');
  if (isbn13 !== '') return isbn13;
  if (isbn10 !== '') return isbn10;
  return null;
}

function getRating(i: number, csv: string[][]): number | null {
  // 4.00, 4.50. NaN/Infinity make round() throw (row skipped).
  const rating = dartDoubleTryParse(requiredCell(i, csv, 'rating'));
  return rating !== null && rating !== 0 ? dartRound(rating * 2) * 5 : null;
}

function getStatus(i: number, csv: string[][]): BookStatus {
  // Shelf values in BookWyrm exports: read, reading, to-read, stopped-reading.
  const shelf = optionalCell(i, csv, 'shelf');
  // Exports from BookWyrm 0.7.1 and older have no shelf and date columns.
  if (shelf === null) return BookStatus.read;

  switch (shelf) {
    case 'read':
      return BookStatus.read;
    case 'reading':
      return BookStatus.inProgress;
    case 'to-read':
      return BookStatus.forLater;
    case 'stopped-reading':
      return BookStatus.unfinished;
    default: {
      // Unknown or empty shelf: infer the status from the dates. A BookWyrm export has either a
      // finish date or a stopped date. All three cells are read first (a short row throws).
      const start = optionalCell(i, csv, 'start_date');
      const finish = optionalCell(i, csv, 'finish_date');
      const stopped = optionalCell(i, csv, 'stopped_date');
      const hasStartDate = start !== null && start !== '';
      const hasFinishDate = finish !== null && finish !== '';
      const hasStoppedDate = stopped !== null && stopped !== '';
      if (hasFinishDate) return BookStatus.read;
      if (hasStoppedDate) return BookStatus.unfinished;
      if (hasStartDate) return BookStatus.inProgress;
      return BookStatus.forLater;
    }
  }
}

/** `DateTime.parse` of an optional, possibly empty, cell. */
function optionalDate(i: number, csv: string[][], name: string): DartDateTime | null {
  const value = optionalCell(i, csv, name);
  return value !== null && value !== '' ? DartDateTime.parse(value) : null;
}

function getReadings(i: number, csv: string[][]): Reading[] {
  const startDate = optionalDate(i, csv, 'start_date');
  const finishDate = optionalDate(i, csv, 'finish_date');
  const stoppedDate = optionalDate(i, csv, 'stopped_date');
  if (startDate !== null || finishDate !== null || stoppedDate !== null) {
    return [new Reading(startDate, finishDate ?? stoppedDate)];
  }
  return [];
}

function getDateAdded(i: number, csv: string[][], clock: () => number): DartDateTime {
  return optionalDate(i, csv, 'shelf_date') ?? DartDateTime.now(clock);
}
