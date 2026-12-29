// Shared by the CSV importers (not a Dart file): what each Dart `csv_import_*.dart` does inline.
import type { Book } from '../../../model/book';
import { dartRound } from '../csv/dart-number';
import { decodeCsvRecords, type CsvDecodeOptions, type CsvRecords } from '../csv/csv';
import { BOOK_SEPARATOR } from './backup-general';

/** Larger files are not read: the whole text and every book are held in memory. */
export const MAX_CSV_MB = 100;
export const MAX_CSV_BYTES = MAX_CSV_MB * 1024 * 1024;

/** A file-level failure: Dart shows a snackbar and imports nothing. Thrown before any write. */
export class CsvImportError extends Error {
  override readonly name = 'CsvImportError';
  constructor(
    /** For a translated message; `message` is English, for logs. */
    readonly code:
      'not-text' | 'empty' | 'wrong-format' | 'short-row' | 'unclosed-quote' | 'too-large',
    message: string,
    /** Values for the translated message (the row number, then the title if it is known). */
    readonly params: readonly (string | number)[] = [],
  ) {
    super(message);
  }
}

/** A row Dart's per-row `try`/`catch` (or an explicit `return null`) leaves out. */
export interface SkippedRow {
  /** As a spreadsheet numbers it: the header is row 1, blank rows count (`CsvRecords`). */
  row: number;
  /** For a translated message; `reason` is English, for logs. */
  code: 'missing-column' | 'missing-value' | 'unreadable' | 'separator';
  reason: string;
  /** The column of `missing-column` and `missing-value`. */
  column?: string;
  /** When the row has one that can be read. */
  title?: string;
}

/** A row without the column `column`, or too short to have a value for it. */
export class CsvColumnError extends RangeError {
  constructor(
    readonly code: 'missing-column' | 'missing-value',
    readonly column: string,
  ) {
    super(code === 'missing-column' ? `Missing column "${column}"` : `No value for "${column}"`);
  }
}

/** A book a backup could not store: see `storable`. */
export class CsvSeparatorError extends Error {}

/**
 * Backups split books at `@@@@@`, so the database refuses it in any text (web-migrations.ts),
 * which would end the whole import: the row is left out instead. Not in Dart.
 */
export function storable(book: Book): Book {
  const values: unknown[] = Object.values(book.toJSON());
  if (values.some((v) => typeof v === 'string' && v.includes(BOOK_SEPARATOR)))
    throw new CsvSeparatorError(`Text contains "${BOOK_SEPARATOR}"`);
  return book;
}

/** The cell of `column` in `row`, trimmed; '' when there is none. To name a row by its title. */
export function readableCell(csv: string[][], row: number, column: string): string {
  return csv[row]?.[csv[0]?.indexOf(column) ?? -1]?.trim() ?? '';
}

/**
 * A rating in stars as stored: tenths, half up (4.25 -> 43). Dart rounds to half stars, but a rating
 * here can be 3.7. Outside 0 to 5 it is no rating of ours. NaN and Infinity throw like Dart's
 * `round()`, which skips the row.
 */
export function ratingTenths(stars: number): number | null {
  // 4.35 * 10 is 43.49999999999999: the digits as written decide, not the binary fraction.
  const tenths = dartRound(Number((stars * 10).toPrecision(12)));
  return stars < 0 || tenths > 50 ? null : tenths;
}

export function skippedRow(row: number, e: unknown, title = ''): SkippedRow {
  const named = title === '' ? {} : { title };
  if (e instanceof CsvColumnError) {
    const reason =
      e.code === 'missing-column' ? e.message : `Row ${row} has no value for "${e.column}"`;
    return { row, code: e.code, reason, column: e.column, ...named };
  }
  const code = e instanceof CsvSeparatorError ? 'separator' : 'unreadable';
  return { row, code, reason: errorMessage(e), ...named };
}

/** Decodes a whole file; refuses one whose last quote swallowed the rest of it. */
export function decodeCsvFile(text: string, options: CsvDecodeOptions = {}): CsvRecords {
  const records = decodeCsvRecords(text, options);
  if (records.openQuote !== null)
    throw new CsvImportError(
      'unclosed-quote',
      `The quote opened in row ${records.openQuote} is never closed.`,
      [records.openQuote],
    );
  return records;
}

export interface CsvParseResult {
  books: Book[];
  skipped: SkippedRow[];
}

export interface CsvParseOptions {
  /** Replaces `DateTime.now()` (fallback dates); default `Date.now`. */
  clock?: () => number;
}

/**
 * Dart `utf8.decode(bytes)`: invalid UTF-8 throws (refusing the whole file). A leading BOM is
 * kept in the string, as in Dart; importers strip it themselves where Dart does.
 */
export function decodeCsvBytes(bytes: Uint8Array): string {
  try {
    return new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes);
  } catch {
    throw new CsvImportError('not-text', 'The file is not valid UTF-8 text.');
  }
}

export function errorMessage(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}
