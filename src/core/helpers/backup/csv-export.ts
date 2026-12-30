// Port of lib/core/helpers/backup/csv_export.dart
//
// Same columns, order and values as Dart's `_prepareCSVExport`, encoded with `Csv().encode` and
// `utf8.encode`, after a byte order mark (deviation: without it Excel shows accents as
// wrong letters; Openreads and every importer here drop it). Like Dart it exports `getAllNotDeletedBooks`: books in the trash are NOT
// exported, although the `deleted` column exists (it is always `false`). Ratings are written as
// `rating / 10` (a Dart double: `4.5`, `5.0`), null text fields as empty strings, and the readings
// as `reading.toString()` joined with `;`.
//
// Decided (P5A-9), as in Dart: text starting with `=`, `+`, `-` or `@` is written as it is, though
// a spreadsheet may read such a cell as a formula.
//
// Series, progress, quotes and genres, which Openreads does not have, are columns at the end, and
// only when some book has one of them (genres: only when some book has a genre) (plans/phase-9.md contract 3): it finds columns by name.
//
// File name: Dart uses `Openreads-<y>_<m>_<d>-<h>_<m>_<s>.csv` (local time, no zero padding);
// ours uses the `Bookshelf-` prefix like backupFileName in backup-general.ts.
import { BookFormat, BookStatus } from '../../constants/enums/enums';
import type { Book } from '../../../model/book';
import { genresToString } from '../../../model/book-genre';
import { progressToString } from '../../../model/progress-entry';
import { quotesToString } from '../../../model/quote';
import type { Repository } from '../../../resources/repository';
import { encodeCsv, utf8Bytes } from '../csv/csv';
import { dartDoubleToString } from '../csv/dart-number';

export const CSV_EXPORT_HEADER = [
  'title',
  'subtitle',
  'author',
  'description',
  'status',
  'favourite',
  'deleted',
  'rating',
  'pages',
  'publisher',
  'publication_year',
  'isbn',
  'olid',
  'tags',
  'my_review',
  'notes',
  'book_format',
  'readings',
  'date_added',
  'date_modified',
] as const;
/** Bookshelf only; `progress`, `quotes` and `genres` as they are stored. */
export const CSV_EXTRA_HEADER = ['series', 'series_number', 'progress', 'quotes'] as const;

function extraCells(book: Book): string[] {
  return [
    book.series ?? '',
    book.seriesNumber !== null ? String(book.seriesNumber) : '',
    progressToString(book.progress) ?? '',
    quotesToString(book.quotes) ?? '',
  ];
}

/** Dart `_prepareCSVExportFileName`, with our prefix. */
export function csvExportFileName(now: Date): string {
  const d = now;
  return `Bookshelf-${d.getFullYear()}_${d.getMonth() + 1}_${d.getDate()}-${d.getHours()}_${d.getMinutes()}_${d.getSeconds()}.csv`;
}

function statusName(status: BookStatus): string {
  switch (status) {
    case BookStatus.read:
      return 'finished';
    case BookStatus.inProgress:
      return 'in_progress';
    case BookStatus.forLater:
      return 'planned';
    case BookStatus.unfinished:
      return 'abandoned';
    default:
      return 'unknown';
  }
}

function formatName(format: BookFormat): string {
  switch (format) {
    case BookFormat.paperback:
      return 'paperback';
    case BookFormat.hardcover:
      return 'hardcover';
    case BookFormat.ebook:
      return 'ebook';
    case BookFormat.audiobook:
      return 'audiobook';
    default:
      return '';
  }
}

/** The header row and one row per given book (the caller decides which books). */
export function csvExportRows(books: readonly Book[]): string[][] {
  const extras = books.map(extraCells);
  const genres = books.map((book) => genresToString(book.genres) ?? '');
  const withGenres = genres.some((cell) => cell !== '');
  const withExtras = withGenres || extras.some((cells) => cells.some((cell) => cell !== ''));
  const rows: string[][] = [
    [
      ...CSV_EXPORT_HEADER,
      ...(withExtras ? CSV_EXTRA_HEADER : []),
      ...(withGenres ? ['genres'] : []),
    ],
  ];
  for (const [i, book] of books.entries()) {
    rows.push([
      book.title,
      book.subtitle ?? '',
      book.author,
      book.description ?? '',
      statusName(book.status),
      String(book.favourite),
      String(book.deleted),
      book.rating !== null ? dartDoubleToString(book.rating / 10) : '',
      book.pages !== null ? String(book.pages) : '',
      book.publisher ?? '',
      book.publicationYear !== null ? String(book.publicationYear) : '',
      book.isbn ?? '',
      book.olid ?? '',
      book.tags ?? '',
      book.myReview ?? '',
      book.notes ?? '',
      formatName(book.bookFormat),
      book.readings.length > 0 ? book.readings.map((r) => r.toString()).join(';') : '',
      book.dateAdded.toIso8601String(),
      book.dateModified.toIso8601String(),
      ...(withExtras ? extras[i]! : []),
      ...(withGenres ? [genres[i]!] : []),
    ]);
  }
  return rows;
}

const BOM = String.fromCharCode(0xfeff); // U+FEFF

/** The mark, then `Csv().encode(rows)`, as UTF-8. */
export function buildCsvExport(books: readonly Book[]): Uint8Array {
  return utf8Bytes(BOM + encodeCsv(csvExportRows(books)));
}

export interface CsvExportOptions {
  /** Replaces `DateTime.now()` in the file name; default `Date.now`. */
  clock?: () => number;
}

/** Dart `exportCSV` without the platform I/O: the bytes and the name the file should get. */
export async function exportCsv(
  repo: Pick<Repository, 'getAllNotDeletedBooks'>,
  options: CsvExportOptions = {},
): Promise<{ name: string; bytes: Uint8Array }> {
  const books = await repo.getAllNotDeletedBooks();
  return {
    name: csvExportFileName(new Date((options.clock ?? Date.now)())),
    bytes: buildCsvExport(books),
  };
}
