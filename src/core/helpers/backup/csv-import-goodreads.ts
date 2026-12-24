// Port of lib/core/helpers/backup/csv_import_goodreads.dart
//
// `parseGoodreadsCsv` is the pure part of `_parseCSV`; `importGoodreadsCsv` adds
// `bookCubit.importAdditionalBooks` (one locked transaction, one event).
//
// The "not finished" dialog becomes the option `notFinishedShelf`. Dart (`_parseCSV`):
// 1. collects the Exclusive Shelf values that are not read / currently-reading / to-read
//    (`goodreadsNotFinishedShelfPropositions`);
// 2. if there is exactly one and it is `abandoned` or `did-not-finish`, uses it
//    (`defaultNotFinishedShelf`) without asking;
// 3. else, if there are propositions, asks the user to pick one (the dialog can be dismissed,
//    which gives null: nothing becomes "unfinished").
// A UI follows the same steps: `decodeGoodreadsCsv`, the two functions above, then
// `parseGoodreadsCsv(bytes, { notFinishedShelf })` with the user's pick. The option is used only
// in case 3, and only if it is one of the propositions (the dialog offers nothing else); in
// case 2 the default always wins, as in Dart.
//
// Fatal (whole file refused, nothing written, `CsvImportError`), exactly where Dart fails:
// - invalid UTF-8 (`utf8.decode`);
// - an empty file (`csv[0]` on an empty list);
// - the pre-scan of 'Exclusive Shelf' runs outside the per-row `try` (csv_import_goodreads.dart:122):
//   if there is at least one data row, a header without 'Exclusive Shelf' or a data row too short
//   to hold that cell refuses the file. A header-only file imports nothing.
// Per row (`skipped`): everything inside `_parseBook`: any other missing column or short row
// (every lookup is `csv[i][headers.indexOf(name)]`), an invalid integer in Number of Pages, Year
// Published or in a date part (`int.parse` throws), a rating of NaN/Infinity, a date out of range.
//
// Dates (`Date Read`, `Date Added`): `y/m/d` through `DateTime(y, m, d)`, which ROLLS invalid
// values over (2022/13/40 becomes 2023-02-09), unlike the StoryGraph import. A value that does not
// split into 3 parts is ignored (Date Added then falls back to the clock).
//
// Deviation: Dart shows a snackbar per skipped row; we collect `{ row, reason }`.
// Deviations (P5A-9): a file ending inside quotes is refused and a row with `@@@@@` is skipped
// (csv-import-common.ts).
//
// Integers: Dart's `int` is 64-bit; ours is exact only up to 2^53 - 1. A value outside
// Number.MIN_SAFE_INTEGER..MAX_SAFE_INTEGER in Number of Pages, Year Published or a date part is
// treated as invalid: `int.parse` throws, so the row is skipped instead of storing a rounded value
// (see dartIntTryParse).
import { BookFormat, BookStatus } from '../../constants/enums/enums';
import { Book, normalizeSeries, seriesNumberOrNull } from '../../../model/book';
import { DartDateTime } from '../../../model/dart-date-time';
import { Reading } from '../../../model/reading';
import type { Repository } from '../../../resources/repository';
import { dartTrim } from '../dart-string';
import type { CsvRecords } from '../csv/csv';
import { dartDoubleTryParse, dartIntTryParse, dartRound } from '../csv/dart-number';
import {
  CsvImportError,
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

export interface GoodreadsCsvOptions extends CsvParseOptions {
  /**
   * The Exclusive Shelf whose books become "unfinished" (the dialog's answer). Only consulted
   * when `goodreadsNotFinishedShelfPropositions` is non-empty and `defaultNotFinishedShelf` is
   * null. Null or absent: no shelf.
   */
  notFinishedShelf?: string | null;
}

export interface GoodreadsParseResult extends CsvParseResult {
  /** The shelves the user could have been asked about. */
  propositions: string[];
  /** The shelf actually used for "unfinished" (default, or the valid option, or null). */
  notFinishedShelf: string | null;
}

/** `utf8.decode` + `Csv(autoDetect: false).decode`. Throws `CsvImportError` for an empty file. */
export function decodeGoodreadsCsv(csvBytes: Uint8Array): string[][] {
  return decodeRecords(csvBytes).rows;
}

function decodeRecords(csvBytes: Uint8Array): CsvRecords {
  const records = decodeCsvFile(decodeCsvBytes(csvBytes));
  if (records.rows.length === 0) throw new CsvImportError('empty', 'The file is empty.');
  return records;
}

/** Dart `_getNotFinishedShelfPropositions`. Throws `CsvImportError` where Dart's pre-scan throws. */
export function goodreadsNotFinishedShelfPropositions(
  csv: string[][],
  /** `CsvRecords.numbers`, to name a short row. */
  numbers?: readonly number[],
): string[] {
  const headers = csv[0];
  if (headers === undefined) throw new CsvImportError('empty', 'The file is empty.');
  const propositions: string[] = [];
  const index = headers.indexOf('Exclusive Shelf');
  for (let i = 1; i < csv.length; i++) {
    const row = csv[i] as string[];
    if (index < 0 || index >= row.length) {
      const number = numbers?.[i] ?? i + 1;
      const title = readableCell(csv, i, 'Title');
      throw new CsvImportError(
        index < 0 ? 'wrong-format' : 'short-row',
        index < 0
          ? 'The file has no "Exclusive Shelf" column.'
          : `Row ${number} has no "Exclusive Shelf" value.`,
        index < 0 ? [] : title === '' ? [number] : [number, title],
      );
    }
    const exclusiveShelf = row[index] as string;
    // If the exclusive shelf is one of the default ones, then skip.
    if (
      exclusiveShelf === 'read' ||
      exclusiveShelf === 'currently-reading' ||
      exclusiveShelf === 'to-read'
    ) {
      continue;
    }
    if (!propositions.includes(exclusiveShelf)) propositions.push(exclusiveShelf);
  }
  return propositions;
}

/**
 * Dart `_getDefaultNotFinishedShelf`: the only proposition, when it is one of the popular names
 * `abandoned` / `did-not-finish`; null otherwise (then the user is asked).
 */
export function defaultNotFinishedShelf(propositions: readonly string[]): string | null {
  if (propositions.length === 1) {
    if (propositions[0] === 'abandoned') return 'abandoned';
    if (propositions[0] === 'did-not-finish') return 'did-not-finish';
  }
  return null;
}

/** Dart `_parseCSV` without the dialog and the insert. */
export function parseGoodreadsCsv(
  csvBytes: Uint8Array,
  options: GoodreadsCsvOptions = {},
): GoodreadsParseResult {
  return runAtOnce(goodreadsCsvSteps(csvBytes, options));
}

/** `parseGoodreadsCsv`, yielding between rows (in-slices.ts). */
export function* goodreadsCsvSteps(
  csvBytes: Uint8Array,
  options: GoodreadsCsvOptions = {},
): Generator<void, GoodreadsParseResult> {
  const clock = options.clock ?? Date.now;
  const { rows: csv, numbers } = decodeRecords(csvBytes);
  const headers = csv[0] as string[];
  yield;

  const propositions = goodreadsNotFinishedShelfPropositions(csv, numbers);
  let notFinishedShelf = defaultNotFinishedShelf(propositions);
  if (notFinishedShelf === null && propositions.length > 0) {
    const chosen = options.notFinishedShelf ?? null;
    notFinishedShelf = chosen !== null && propositions.includes(chosen) ? chosen : null;
  }

  const books: Book[] = [];
  const skipped: SkippedRow[] = [];
  for (let i = 1; i < csv.length; i++) {
    yield;
    try {
      books.push(storable(parseBook(i, csv, headers, notFinishedShelf, clock)));
    } catch (e) {
      skipped.push(skippedRow(numbers[i]!, e, readableCell(csv, i, 'Title')));
    }
  }
  return { books, skipped, propositions, notFinishedShelf };
}

/** Parse, then `importAdditionalBooks`. Returns the new ids and the skipped rows. */
export async function importGoodreadsCsv(
  repo: Pick<Repository, 'importAdditionalBooks'>,
  csvBytes: Uint8Array,
  options: GoodreadsCsvOptions = {},
): Promise<{ ids: number[]; skipped: SkippedRow[]; notFinishedShelf: string | null }> {
  const { books, skipped, notFinishedShelf } = parseGoodreadsCsv(csvBytes, options);
  const ids = await repo.importAdditionalBooks(books);
  return { ids, skipped, notFinishedShelf };
}

/** `csv[i][headers.indexOf(name)].toString()`; throws like Dart's RangeError when it can't. */
function cell(i: number, csv: string[][], headers: string[], name: string): string {
  const index = headers.indexOf(name);
  const row = csv[i] as string[];
  if (index < 0 || index >= row.length) {
    throw new CsvColumnError(index < 0 ? 'missing-column' : 'missing-value', name);
  }
  return row[index] as string;
}

function parseBook(
  i: number,
  csv: string[][],
  h: string[],
  notFinishedShelf: string | null,
  clock: () => number,
): Book {
  // Same order as the arguments of the Dart `Book(...)` call.
  const title = cell(i, csv, h, 'Title');
  const author = getAuthor(i, csv, h);
  const isbn = getISBN(i, csv, h);
  const publisher = nonEmptyOrNull(cell(i, csv, h, 'Publisher'));
  const rating = getRating(i, csv, h);
  const pages = getInt(i, csv, h, 'Number of Pages');
  const publicationYear = getInt(i, csv, h, 'Year Published');
  const myReview = nonEmptyOrNull(cell(i, csv, h, 'My Review'));
  const status = getStatus(i, csv, h, notFinishedShelf);
  const tags = getTags(i, csv, h, notFinishedShelf);
  const readings = getReadingDates(i, csv, h);
  const bookFormat = getBookFormat(i, csv, h);
  const dateAdded = getDateAdded(i, csv, h, clock);
  return new Book({
    title,
    ...seriesOf(title),
    author,
    isbn,
    publisher,
    rating,
    pages,
    publicationYear,
    myReview,
    status,
    tags,
    readings,
    bookFormat,
    dateAdded,
    dateModified: DartDateTime.now(clock),
  });
}

/**
 * Goodreads has the series in the title: "The Final Empire (Mistborn, #1)". The title stays as it is,
 * as in Openreads; the series is filled in too (not in Dart). Of two series, the first.
 */
export function seriesOf(title: string): { series?: string | null; seriesNumber?: number | null } {
  const match = /\(([^()]+?),?\s+#(\d+(?:\.\d+)?)(?:;[^()]*)?\)\s*$/.exec(title);
  if (!match) return {};
  return { series: normalizeSeries(match[1]!), seriesNumber: seriesNumberOrNull(Number(match[2])) };
}

function nonEmptyOrNull(s: string): string | null {
  return s !== '' ? s : null;
}

/** Dart `int.parse`: like `int.tryParse` but throws a FormatException. */
function dartIntParse(s: string): number {
  const n = dartIntTryParse(s);
  if (n === null) throw new SyntaxError(`FormatException: Invalid radix-10 number: ${s}`);
  return n;
}

function getISBN(i: number, csv: string[][], h: string[]): string | null {
  // ISBN fields look like ="0300259360" or =""; ISBN13 like ="9780300259360".
  const clean = (s: string) => s.replaceAll('"', '').replaceAll('=', '');
  const isbn10 = clean(cell(i, csv, h, 'ISBN'));
  const isbn13 = clean(cell(i, csv, h, 'ISBN13'));
  if (isbn13 !== '') return isbn13;
  if (isbn10 !== '') return isbn10;
  return null;
}

function getAuthor(i: number, csv: string[][], h: string[]): string {
  let author = cell(i, csv, h, 'Author');
  const additional = cell(i, csv, h, 'Additional Authors');
  if (additional !== '') author += `, ${additional}`;
  return author;
}

function getRating(i: number, csv: string[][], h: string[]): number | null {
  // 0, 5, 3.75: the app supports only half stars. NaN/Infinity make round() throw (row skipped).
  const rating = dartDoubleTryParse(cell(i, csv, h, 'My Rating'));
  return rating !== null && rating !== 0 ? dartRound(rating * 2) * 5 : null;
}

function getInt(i: number, csv: string[][], h: string[], name: string): number | null {
  const field = cell(i, csv, h, name);
  return field !== '' ? dartIntParse(field) : null;
}

function getStatus(
  i: number,
  csv: string[][],
  h: string[],
  notFinishedShelf: string | null,
): BookStatus {
  const shelf = cell(i, csv, h, 'Exclusive Shelf');
  if (shelf === 'currently-reading') return BookStatus.inProgress;
  if (shelf === 'to-read') return BookStatus.forLater;
  if (notFinishedShelf !== null && shelf === notFinishedShelf) return BookStatus.unfinished;
  return BookStatus.read;
}

function getTags(
  i: number,
  csv: string[][],
  h: string[],
  notFinishedShelf: string | null,
): string | null {
  const field = cell(i, csv, h, 'Bookshelves');
  if (field === '') return null;
  const bookshelves = field.split(',').map((e) => dartTrim(e));
  // Dart `List.remove` takes out the first occurrence only.
  const removeFirst = (name: string) => {
    const at = bookshelves.indexOf(name);
    if (at !== -1) bookshelves.splice(at, 1);
  };
  removeFirst('read');
  removeFirst('currently-reading');
  removeFirst('to-read');
  if (notFinishedShelf !== null) removeFirst(notFinishedShelf);
  return bookshelves.length > 0 ? bookshelves.join('|||||') : null;
}

/** `2021/04/06` -> `DateTime(2021, 4, 6)` (rolling over); null unless it has 3 parts. */
function parseSlashDate(field: string): DartDateTime | null {
  if (field === '') return null;
  const parts = field.split('/');
  if (parts.length !== 3) return null;
  const [year, month, day] = parts.map(dartIntParse) as [number, number, number];
  return DartDateTime.local(year, month, day);
}

function getReadingDates(i: number, csv: string[][], h: string[]): Reading[] {
  const dateRead = parseSlashDate(cell(i, csv, h, 'Date Read'));
  return dateRead !== null ? [new Reading(null, dateRead)] : [];
}

function getDateAdded(i: number, csv: string[][], h: string[], clock: () => number): DartDateTime {
  return parseSlashDate(cell(i, csv, h, 'Date Added')) ?? DartDateTime.now(clock);
}

function getBookFormat(i: number, csv: string[][], h: string[]): BookFormat {
  // Audible Audio, Audio Cassette, Audio CD, Audiobook, Board Book, Chapbook, ebook, Hardcover,
  // Kindle Edition, Mass Market Paperback, Nook, Paperback
  switch (cell(i, csv, h, 'Binding')) {
    case 'Audible Audio':
    case 'Audio Cassette':
    case 'Audio CD':
    case 'Audiobook':
      return BookFormat.audiobook;
    case 'Kindle Edition':
    case 'Nook':
    case 'ebook':
      return BookFormat.ebook;
    case 'Hardcover':
    case 'Board Book':
      return BookFormat.hardcover;
    default:
      return BookFormat.paperback; // Mass Market Paperback, Paperback, Chapbook, anything else
  }
}
