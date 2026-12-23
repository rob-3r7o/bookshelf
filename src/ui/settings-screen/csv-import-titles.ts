// The four CSV imports with their names, for the backup page and the welcome screen.
import type { StringKey } from '../../core/i18n/en';
import type { CsvFormat } from './csv-read';

export const CSV_IMPORTS: readonly (readonly [CsvFormat, StringKey])[] = [
  ['openreads', 'import_csv'],
  ['goodreads', 'import_goodreads_csv'],
  ['bookwyrm', 'import_bookwyrm_csv'],
  ['storygraph', 'import_storygraph_csv'],
];
