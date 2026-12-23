// Port of lib/core/helpers/backup/csv_import_storygraph.dart
//
// `parseStoryGraphCsv` is the pure part (`_parseCSV` + `parseBooks`); `importStoryGraphCsv` adds
// `bookCubit.importAdditionalBooks` (one locked transaction, one event).
//
// Fatal (whole file refused, nothing written, `CsvImportError`), exactly where Dart fails:
// - invalid UTF-8 (`utf8.decode`);
// - the file is not a StoryGraph export: empty, or the header lacks `Title` or `Read Status`
//   (`parseBooks` returns null, csv_import_storygraph.dart:88);
// - a data row too short to contain the `Title` column: Dart reads the title (`_getTitle`, line
//   100) outside the per-row `try`, so the RangeError escapes `parseBooks`.
// Per row (`skipped`): any error while building the book (a row too short for another column, a
// rating of NaN/Infinity, a date out of Dart's range).
//
// Deviations (P5A-9): a row with an empty title (after HTML cleanup) is reported as
// `missing-value`, where Dart drops it silently (the decoder has already removed empty lines);
// an empty file says so; a file ending inside quotes is refused and a row with `@@@@@` is skipped
// (csv-import-common.ts).
//
// Columns missing from the header are not errors: `_getField` returns '' for them.
//
// Integers: date parts are read with `int.tryParse`; a part outside Number.MIN_SAFE_INTEGER..
// MAX_SAFE_INTEGER is unparseable (the date is ignored) instead of being rounded (see
// dartIntTryParse).
//
// Deviation: Dart shows a snackbar per skipped row; we collect `{ row, reason }` (`row` = index
// into the decoded rows, header = 0). Dates: Dart's `DateTime(y, m, d)` check is on month and day
// only (`parsedDate.month != month || parsedDate.day != day`); we do exactly that on
// `DartDateTime.local` rather than `localStrict`, which would also reject a local midnight that
// does not exist in the time zone (DST gap) and that Dart accepts.
import { BookFormat, BookStatus } from '../../constants/enums/enums';
import { Book } from '../../../model/book';
import { DartDateTime } from '../../../model/dart-date-time';
import { Reading } from '../../../model/reading';
import type { Repository } from '../../../resources/repository';
import { dartTrim } from '../dart-string';
import { dartDoubleTryParse, dartIntTryParse, dartRound } from '../csv/dart-number';
import { htmlFragmentText } from '../html-text';
import {
  CsvImportError,
  decodeCsvBytes,
  decodeCsvFile,
  CsvColumnError,
  skippedRow,
  storable,
  errorMessage,
  type CsvParseOptions,
  type CsvParseResult,
  type SkippedRow,
} from './csv-import-common';
import { runAtOnce } from '../in-slices';

const BOM = String.fromCharCode(0xfeff); // U+FEFF

export type StoryGraphCsvOptions = CsvParseOptions;

/** Dart `_parseCSV`: bytes in, books and skipped rows out. */
export function parseStoryGraphCsv(
  csvBytes: Uint8Array,
  options: StoryGraphCsvOptions = {},
): CsvParseResult {
  return runAtOnce(storyGraphCsvSteps(csvBytes, options));
}

/** `parseStoryGraphCsv`, yielding between rows (in-slices.ts). */
export function* storyGraphCsvSteps(
  csvBytes: Uint8Array,
  options: StoryGraphCsvOptions = {},
): Generator<void, CsvParseResult> {
  return yield* textSteps(decodeCsvBytes(csvBytes), options);
}

/** Dart `parseBooks(String)`; throws `CsvImportError` where Dart returns null or fails. */
export function parseStoryGraphCsvText(
  csvString: string,
  options: StoryGraphCsvOptions = {},
): CsvParseResult {
  return runAtOnce(textSteps(csvString, options));
}

function* textSteps(
  csvString: string,
  options: StoryGraphCsvOptions,
): Generator<void, CsvParseResult> {
  const clock = options.clock ?? Date.now;
  // Excel's "CSV UTF-8" adds a BOM, which would hide the 'Title' column.
  if (csvString.startsWith(BOM)) csvString = csvString.substring(1);

  const { rows: csv, numbers } = decodeCsvFile(csvString);
  const header = csv[0];
  if (header === undefined) throw new CsvImportError('empty', 'The file is empty.');
  if (!header.includes('Title') || !header.includes('Read Status')) {
    throw new CsvImportError('wrong-format', 'The file is not a StoryGraph export.');
  }

  const books: Book[] = [];
  const skipped: SkippedRow[] = [];
  for (let i = 1; i < csv.length; i++) {
    yield;
    // Outside the per-row try, like Dart: a row without a Title cell refuses the whole file.
    let title: string;
    try {
      title = getTitle(i, csv);
    } catch (e) {
      throw new CsvImportError(
        'short-row',
        `Row ${numbers[i]} is too short to hold a title: ${errorMessage(e)}`,
        [numbers[i]!],
      );
    }
    try {
      if (title === '') throw new CsvColumnError('missing-value', 'Title');
      books.push(storable(parseBook(i, csv, title, clock)));
    } catch (e) {
      skipped.push(skippedRow(numbers[i]!, e, title));
    }
  }
  return { books, skipped };
}

/** Parse, then `importAdditionalBooks`. Returns the new ids and the skipped rows. */
export async function importStoryGraphCsv(
  repo: Pick<Repository, 'importAdditionalBooks'>,
  csvBytes: Uint8Array,
  options: StoryGraphCsvOptions = {},
): Promise<{ ids: number[]; skipped: SkippedRow[] }> {
  const { books, skipped } = parseStoryGraphCsv(csvBytes, options);
  const ids = await repo.importAdditionalBooks(books);
  return { ids, skipped };
}

function parseBook(i: number, csv: string[][], title: string, clock: () => number): Book {
  // Same order as the arguments of the Dart `Book(...)` call.
  const author = getAuthor(i, csv);
  const isbn = getISBN(i, csv);
  const rating = getRating(i, csv);
  const myReview = getMyReview(i, csv);
  const status = getStatus(i, csv);
  const tags = getTags(i, csv);
  const readings = getReadings(i, csv);
  const bookFormat = getBookFormat(i, csv);
  const dateAdded = parseDate(getField(i, csv, 'Date Added')) ?? DartDateTime.now(clock);
  return new Book({
    title,
    author,
    isbn,
    rating,
    myReview,
    status,
    tags,
    readings,
    bookFormat,
    dateAdded,
    dateModified: DartDateTime.now(clock),
  });
}

/** `csv[i][index].toString().trim()`, or '' when the header has no such column. */
function getField(i: number, csv: string[][], header: string): string {
  const index = (csv[0] as string[]).indexOf(header);
  if (index === -1) return '';
  const row = csv[i] as string[];
  if (index >= row.length) {
    throw new CsvColumnError('missing-value', header);
  }
  return dartTrim(row[index] as string);
}

/**
 * Removes HTML tags and decodes entities; line breaks and paragraphs become new lines
 * (Dart `_cleanHtml`).
 */
function cleanHtml(text: string): string {
  const withNewLines = text.replace(/<br\s*\/?>/gi, '\n').replace(/<\/(p|div)>/gi, '\n');
  return dartTrim(htmlFragmentText(withNewLines));
}

function getTitle(i: number, csv: string[][]): string {
  return cleanHtml(getField(i, csv, 'Title'));
}

function getAuthor(i: number, csv: string[][]): string {
  // Frank Herbert / Terry Pratchett, Neil Gaiman
  return cleanHtml(getField(i, csv, 'Authors'));
}

function getISBN(i: number, csv: string[][]): string | null {
  // 9780450000898, 0060853980, B08FHBV4ZX (ASIN) and 38549081 (StoryGraph's own ID) occur.
  const isbn = getField(i, csv, 'ISBN/UID');
  return /^(\d{9}[\dX]|\d{13})$/.test(isbn) ? isbn : null;
}

function getRating(i: number, csv: string[][]): number | null {
  // 5, 4.0, 3.75: the app supports only half stars. NaN/Infinity make round() throw (row skipped).
  const rating = dartDoubleTryParse(getField(i, csv, 'Star Rating'));
  return rating !== null && rating !== 0 ? dartRound(rating * 2) * 5 : null;
}

function getMyReview(i: number, csv: string[][]): string | null {
  const myReview = cleanHtml(getField(i, csv, 'Review'));
  return myReview !== '' ? myReview : null;
}

function getStatus(i: number, csv: string[][]): BookStatus {
  switch (getField(i, csv, 'Read Status')) {
    case 'currently-reading':
      return BookStatus.inProgress;
    case 'to-read':
      return BookStatus.forLater;
    case 'did-not-finish':
      return BookStatus.unfinished;
    default:
      return BookStatus.read;
  }
}

function getTags(i: number, csv: string[][]): string | null {
  const tags = getField(i, csv, 'Tags')
    .split(',')
    .map((e) => dartTrim(e))
    .filter((e) => e !== '');
  return tags.length > 0 ? tags.join('|||||') : null;
}

function getReadings(i: number, csv: string[][]): Reading[] {
  // 2024/03/20 | 2026/10/02- | 2025/01/10-2025/02/10, 2019/06/01-2019/07/15
  const readings: Reading[] = [];

  const datesRead = getField(i, csv, 'Dates Read');
  if (datesRead === '') {
    const lastDateRead = parseDate(getField(i, csv, 'Last Date Read'));
    if (lastDateRead !== null) readings.push(new Reading(null, lastDateRead));
    return readings;
  }

  for (const dates of datesRead.split(',')) {
    const parts = dartTrim(dates).split('-');
    // a single date is the finish date
    const startDate = parts.length > 1 ? parseDate(parts[0] as string) : null;
    const finishDate = parseDate(parts[parts.length - 1] as string);
    if (startDate !== null || finishDate !== null) {
      readings.push(new Reading(startDate, finishDate));
    }
  }
  return readings;
}

/**
 * Newer exports use 2026/09/21, older ones 21/09/2026. `DateTime(y, m, d)` rolls invalid values
 * over (e.g. a US date 08/27/2023); those give null.
 */
function parseDate(date: string): DartDateTime | null {
  const parts = dartTrim(date).split('/');
  if (parts.length !== 3) return null;

  const numbers = parts.map(dartIntTryParse);
  if (numbers.includes(null)) return null;
  const [a, month, c] = numbers as [number, number, number];

  const isYearFirst = (parts[0] as string).length === 4;
  const year = isYearFirst ? a : c;
  const day = isYearFirst ? c : a;

  const parsed = DartDateTime.local(year, month, day);
  if (parsed.month !== month || parsed.day !== day) return null;
  return parsed;
}

function getBookFormat(i: number, csv: string[][]): BookFormat {
  // hardcover, paperback, digital, audio
  switch (getField(i, csv, 'Format')) {
    case 'hardcover':
      return BookFormat.hardcover;
    case 'digital':
      return BookFormat.ebook;
    case 'audio':
      return BookFormat.audiobook;
    default:
      return BookFormat.paperback;
  }
}
