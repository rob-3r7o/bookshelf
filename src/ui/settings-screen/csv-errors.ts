// Translated texts of what can go wrong in a CSV import, from the codes (plans/phase-5a.md
// contract 4). `message` and `reason` are English, for logs, and never shown. Dart shows the
// exception's own text (lib/core/helpers/backup/csv_import_*.dart).
import { CsvImportError, type SkippedRow } from '../../core/helpers/backup/csv-import-common';
import { t, type StringKey } from '../../core/i18n/en';

export const CSV_ERROR_TEXT: Readonly<Record<CsvImportError['code'], StringKey>> = {
  'not-text': 'bookshelf_csv_error_not_text',
  empty: 'bookshelf_csv_error_empty',
  'wrong-format': 'csv_not_valid',
  'short-row': 'bookshelf_csv_error_short_row',
  'unclosed-quote': 'bookshelf_csv_error_unclosed_quote',
  'too-large': 'bookshelf_csv_error_too_large',
};

const ROW_TEXT: Readonly<Record<SkippedRow['code'], StringKey>> = {
  'missing-column': 'bookshelf_csv_row_missing_column',
  'missing-value': 'bookshelf_csv_row_missing_value',
  unreadable: 'bookshelf_csv_row_unreadable',
  separator: 'bookshelf_csv_row_separator',
};

/** `text` with the row's title after it, when there is one. */
const titled = (text: string, title: string | number | undefined) =>
  title === undefined
    ? text
    : t('bookshelf_csv_row_titled', [text, String(title).replace(/\s+/g, ' ')]);

export function csvErrorText(error: unknown): string {
  if (!(error instanceof CsvImportError)) return t('bookshelf_error_generic');
  const text = t(CSV_ERROR_TEXT[error.code], error.params);
  return error.code === 'short-row' ? titled(text, error.params[1]) : text;
}

export function skippedRowText({ row, code, column, title }: SkippedRow): string {
  return titled(t(ROW_TEXT[code], [row, column ?? '']), title);
}
