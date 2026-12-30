// Port of lib/core/helpers/backup/csv_import_openreads.dart
//
// `parseOpenreadsCsv` is the pure part of `_parseCSV` (bytes in, books and skipped rows out);
// `importOpenreadsCsv` adds `bookCubit.importAdditionalBooks` (one locked transaction, one event).
//
// Fatal (whole file refused, nothing written): invalid UTF-8 (`utf8.decode`). That is the only
// file-level failure in the Dart code. Everything else is per row: Dart builds each book inside
// `try { ... } catch { return null }`, and every field lookup is `csv[i][csv[0].indexOf(name)]`,
// so a header without a required column (`indexOf` = -1) or a row shorter than the header (index
// out of range) throws and skips that row, not the file. Only `publisher` and `readings` may be
// missing from the header (older exports). Rows whose fields are all empty never reach the
// importer: the CSV decoder drops them.
//
// Deviation: Dart's catch shows a snackbar per skipped row; we collect `{ row, reason }`.
// Deviations (P5A-9): a file ending inside quotes is refused and a row with `@@@@@` is skipped
// (csv-import-common.ts). With `;` as delimiter, a `rating` of `4,5` is 4.5 (a spreadsheet
// re-save in a locale with a decimal comma); Dart reads no rating there.
//
// Integers: Dart's `int` is 64-bit; ours is exact only up to 2^53 - 1. A pages or publication_year
// value outside Number.MIN_SAFE_INTEGER..MAX_SAFE_INTEGER is treated as unparseable (null), like
// any other invalid number here, instead of being stored rounded (see dartIntTryParse).
import { BookFormat, BookStatus } from '../../constants/enums/enums';
import { Book, normalizeSeries, seriesNumberOrNull } from '../../../model/book';
import { genreFromText } from '../../../logic/genre-lookup';
import { genresFromCell } from '../../../model/book-genre';
import { parseProgress } from '../../../model/progress-entry';
import { parseQuotes } from '../../../model/quote';
import { DartDateTime } from '../../../model/dart-date-time';
import { Reading } from '../../../model/reading';
import type { Repository } from '../../../resources/repository';
import type { CsvRecords } from '../csv/csv';
import { dartDoubleTryParse, dartIntTryParse } from '../csv/dart-number';
import { runAtOnce } from '../in-slices';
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
  ratingTenths,
} from './csv-import-common';

const BOM = String.fromCharCode(0xfeff); // U+FEFF

export type OpenreadsCsvOptions = CsvParseOptions;

/** Dart `_convertCSV`: BOM stripped, `;` used when the header has `;` and no `,`. */
export function convertOpenreadsCsv(csvString: string): CsvRecords & { delimiter: ',' | ';' } {
  // Excel's "CSV UTF-8" adds a BOM, which would hide the 'title' column.
  if (csvString.startsWith(BOM)) csvString = csvString.substring(1);
  const headerEnd = csvString.indexOf('\n');
  const header = headerEnd !== -1 ? csvString.substring(0, headerEnd) : csvString;
  const delimiter = header.includes(';') && !header.includes(',') ? ';' : ',';
  return { ...decodeCsvFile(csvString, { fieldDelimiter: delimiter }), delimiter };
}

/** Dart `_parseCSV` without the insert. Throws `CsvImportError` for invalid UTF-8. */
export function parseOpenreadsCsv(
  csvBytes: Uint8Array,
  options: OpenreadsCsvOptions = {},
): CsvParseResult {
  return runAtOnce(openreadsCsvSteps(csvBytes, options));
}

/** `parseOpenreadsCsv`, yielding between rows (in-slices.ts). */
export function* openreadsCsvSteps(
  csvBytes: Uint8Array,
  options: OpenreadsCsvOptions = {},
): Generator<void, CsvParseResult> {
  const clock = options.clock ?? Date.now;
  const { rows: csv, numbers, delimiter } = convertOpenreadsCsv(decodeCsvBytes(csvBytes));
  const books: Book[] = [];
  const skipped: SkippedRow[] = [];
  for (let i = 1; i < csv.length; i++) {
    yield;
    try {
      books.push(storable(parseBook(i, csv, delimiter === ';', clock)));
    } catch (e) {
      skipped.push(skippedRow(numbers[i]!, e, readableCell(csv, i, 'title')));
    }
  }
  return { books, skipped };
}

/** Parse, then `importAdditionalBooks`. Returns the new ids and the skipped rows. */
export async function importOpenreadsCsv(
  repo: Pick<Repository, 'importAdditionalBooks'>,
  csvBytes: Uint8Array,
  options: OpenreadsCsvOptions = {},
): Promise<{ ids: number[]; skipped: SkippedRow[] }> {
  const { books, skipped } = parseOpenreadsCsv(csvBytes, options);
  const ids = await repo.importAdditionalBooks(books);
  return { ids, skipped };
}

/** `csv[i][csv[0].indexOf(field)].toString()`; throws like Dart's RangeError when it can't. */
function cell(i: number, csv: string[][], field: string): string {
  const index = (csv[0] as string[]).indexOf(field);
  const row = csv[i] as string[];
  if (index < 0 || index >= row.length) {
    throw new CsvColumnError(index < 0 ? 'missing-column' : 'missing-value', field);
  }
  return row[index] as string;
}

function parseBook(i: number, csv: string[][], decimalComma: boolean, clock: () => number): Book {
  // Same order as the arguments of the Dart `Book(...)` call.
  const title = cell(i, csv, 'title');
  const subtitle = cell(i, csv, 'subtitle');
  const author = cell(i, csv, 'author');
  const description = cell(i, csv, 'description');
  const status = getStatus(i, csv);
  const favourite = boolField(i, csv, 'favourite');
  const deleted = boolField(i, csv, 'deleted');
  const rating = getRating(i, csv, decimalComma);
  const pages = getIntField(i, csv, 'pages');
  const publisher = getPublisher(i, csv);
  const publicationYear = getIntField(i, csv, 'publication_year');
  const isbn = nonEmptyOrNull(cell(i, csv, 'isbn'));
  const olid = nonEmptyOrNull(cell(i, csv, 'olid'));
  const tags = nonEmptyOrNull(cell(i, csv, 'tags'));
  const myReview = cell(i, csv, 'my_review');
  const notes = cell(i, csv, 'notes');
  const bookFormat = getBookFormat(i, csv);
  const readings = getReadingDates(i, csv);
  const dateAdded = getDate(i, csv, 'date_added') ?? DartDateTime.now(clock);
  const dateModified = getDate(i, csv, 'date_modified') ?? DartDateTime.now(clock);
  return new Book({
    title,
    subtitle,
    author,
    description,
    status,
    favourite,
    deleted,
    rating,
    pages,
    publisher,
    publicationYear,
    isbn,
    olid,
    tags,
    myReview,
    notes,
    bookFormat,
    readings,
    dateAdded,
    dateModified,
    series: normalizeSeries(extra(i, csv, 'series')),
    seriesNumber: seriesNumber(extra(i, csv, 'series_number'), decimalComma),
    progress: parseProgress(extra(i, csv, 'progress')),
    quotes: parseQuotes(extra(i, csv, 'quotes')),
    genres: genresFromCell(extra(i, csv, 'genres'), genreFromCsv),
  });
}

const genreFromCsv = (name: string) => genreFromText(name);

/** A column only Bookshelf writes (csv-export.ts), and not always; '' without it. */
function extra(i: number, csv: string[][], field: string): string {
  return csv[i]?.[csv[0]!.indexOf(field)] ?? '';
}

function seriesNumber(value: string, decimalComma: boolean): number | null {
  return seriesNumberOrNull(dartDoubleTryParse(decimalComma ? value.replace(',', '.') : value));
}

function nonEmptyOrNull(s: string): string | null {
  return s !== '' ? s : null;
}

function boolField(i: number, csv: string[][], field: string): boolean {
  return cell(i, csv, field).toLowerCase() === 'true';
}

/** Exports from versions before the publisher field have no publisher column. */
function getPublisher(i: number, csv: string[][]): string | null {
  if ((csv[0] as string[]).indexOf('publisher') === -1) return null;
  return nonEmptyOrNull(cell(i, csv, 'publisher'));
}

function getReadingDates(i: number, csv: string[][]): Reading[] {
  if ((csv[0] as string[]).indexOf('readings') === -1) return [];
  const readings: Reading[] = [];
  for (const s of cell(i, csv, 'readings').split(';')) {
    // `Reading.fromString` throws on invalid dates/numbers: the whole row is skipped, as in Dart.
    const reading = Reading.fromString(s);
    if (!reading.isEmpty()) readings.push(reading);
  }
  return readings;
}

/**
 * `double.tryParse`, then to tenths of a star: 4.5 -> 45, and 0 stays 0. NaN/Infinity make `round()`
 * throw, which skips the row.
 */
function getRating(i: number, csv: string[][], decimalComma: boolean): number | null {
  const value = cell(i, csv, 'rating');
  const rating = dartDoubleTryParse(decimalComma ? value.replace(',', '.') : value);
  if (rating === null) return null;
  return ratingTenths(rating);
}

function getIntField(i: number, csv: string[][], field: string): number | null {
  const value = cell(i, csv, field);
  return value !== '' ? dartIntTryParse(value) : null;
}

function getStatus(i: number, csv: string[][]): BookStatus {
  switch (cell(i, csv, 'status')) {
    case 'in_progress':
      return BookStatus.inProgress;
    case 'planned':
      return BookStatus.forLater;
    case 'abandoned':
      return BookStatus.unfinished;
    default:
      return BookStatus.read;
  }
}

/** Invalid dates give null (and then the fallback "now"), they never skip the row. */
function getDate(i: number, csv: string[][], field: string): DartDateTime | null {
  const value = cell(i, csv, field);
  return value !== '' ? DartDateTime.tryParse(value) : null;
}

function getBookFormat(i: number, csv: string[][]): BookFormat {
  switch (cell(i, csv, 'book_format')) {
    case 'hardcover':
      return BookFormat.hardcover;
    case 'ebook':
      return BookFormat.ebook;
    case 'audiobook':
      return BookFormat.audiobook;
    default:
      return BookFormat.paperback;
  }
}
