// Shared by the CSV importers (not a Dart file): what each Dart `csv_import_*.dart` does inline.
import type { Book } from '../../../model/book';

/** A file-level failure: Dart shows a snackbar and imports nothing. Thrown before any write. */
export class CsvImportError extends Error {
  override readonly name = 'CsvImportError';
  constructor(
    /** For a translated message; `message` is English, for logs. */
    readonly code: 'not-text' | 'empty' | 'wrong-format' | 'short-row',
    message: string,
    /** Values for the translated message (the row number of `short-row`). */
    readonly params: readonly (string | number)[] = [],
  ) {
    super(message);
  }
}

/** A row Dart's per-row `try`/`catch` (or an explicit `return null`) leaves out. */
export interface SkippedRow {
  /** 1-based index of the data row; the header is row 0 (the Dart loop variable `i`). */
  row: number;
  /** For a translated message; `reason` is English, for logs. */
  code: 'missing-column' | 'missing-value' | 'unreadable';
  reason: string;
  /** The column of `missing-column` and `missing-value`. */
  column?: string;
}

/** A row without the column `column`, or too short to have a value for it. */
export class CsvColumnError extends RangeError {
  constructor(
    readonly code: 'missing-column' | 'missing-value',
    readonly column: string,
    row: number,
  ) {
    super(
      code === 'missing-column'
        ? `Missing column "${column}"`
        : `Row ${row} has no value for "${column}"`,
    );
  }
}

export function skippedRow(row: number, e: unknown): SkippedRow {
  return e instanceof CsvColumnError
    ? { row, code: e.code, reason: e.message, column: e.column }
    : { row, code: 'unreadable', reason: errorMessage(e) };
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
