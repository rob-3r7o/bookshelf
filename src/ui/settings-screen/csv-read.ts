// Reads a chosen CSV file for the import summary: what the four Dart `_parseCSV`
// (lib/core/helpers/backup/csv_import_*.dart) do before they insert. Nothing is written here
// (plans/phase-5a.md contract 8). Long files are read in slices (core/helpers/in-slices.ts).
import { splitByPresence, type PresenceKey } from '../../core/helpers/backup/already-present';
import { bookwyrmCsvSteps } from '../../core/helpers/backup/csv-import-bookwyrm';
import {
  CsvImportError,
  decodeCsvBytes,
  type CsvParseResult,
  type SkippedRow,
} from '../../core/helpers/backup/csv-import-common';
import { goodreadsCsvSteps } from '../../core/helpers/backup/csv-import-goodreads';
import {
  convertOpenreadsCsv,
  openreadsCsvSteps,
} from '../../core/helpers/backup/csv-import-openreads';
import { storyGraphCsvSteps } from '../../core/helpers/backup/csv-import-storygraph';
import { decodeCsv } from '../../core/helpers/csv/csv';
import { runAtOnce } from '../../core/helpers/in-slices';
import type { Book } from '../../model/book';

export type CsvFormat = 'openreads' | 'goodreads' | 'bookwyrm' | 'storygraph';

export interface CsvRead extends CsvParseResult {
  /** Goodreads: shelves to ask about, one of which may hold the unfinished books. Else empty. */
  shelves: string[];
  /** Goodreads: the shelf whose books are "unfinished"; null for none. */
  notFinishedShelf: string | null;
}

/** A file of which no row can be imported: most likely it is not of the chosen kind. */
export class NothingToImportError extends CsvImportError {
  constructor(readonly skipped: readonly SkippedRow[]) {
    super('wrong-format', 'No row of the file can be imported.');
  }
}

/** What a file of each kind has at least, to tell one without books from one of another kind. */
const COLUMNS: Readonly<Record<CsvFormat, readonly string[]>> = {
  openreads: [
    'title',
    'subtitle',
    'author',
    'description',
    'status',
    'favourite',
    'deleted',
    'rating',
    'pages',
    'publication_year',
    'isbn',
    'olid',
    'tags',
    'my_review',
    'notes',
    'book_format',
    'date_added',
    'date_modified',
  ],
  goodreads: [
    'Title',
    'Author',
    'Additional Authors',
    'ISBN',
    'ISBN13',
    'My Rating',
    'Publisher',
    'Binding',
    'Number of Pages',
    'Year Published',
    'Date Read',
    'Date Added',
    'Bookshelves',
    'Exclusive Shelf',
    'My Review',
  ],
  bookwyrm: [
    'title',
    'author_text',
    'isbn_10',
    'isbn_13',
    'openlibrary_key',
    'rating',
    'review_content',
  ],
  storygraph: ['Title', 'Read Status'],
};

const PARSERS = {
  openreads: openreadsCsvSteps,
  bookwyrm: bookwyrmCsvSteps,
  storygraph: storyGraphCsvSteps,
} as const;

function* parse(
  format: CsvFormat,
  bytes: Uint8Array,
  shelf: string | null,
): Generator<void, CsvRead> {
  if (format !== 'goodreads')
    return { ...(yield* PARSERS[format](bytes)), shelves: [], notFinishedShelf: null };
  const result = yield* goodreadsCsvSteps(bytes, { notFinishedShelf: shelf });
  const { books, skipped, propositions, notFinishedShelf } = result;
  // A shelf without a name could not be offered.
  const shelves = notFinishedShelf === null ? propositions.filter((s) => s.trim() !== '') : [];
  return { books, skipped, shelves, notFinishedShelf };
}

/** For a file without any data row. */
function emptyFileError(format: CsvFormat, bytes: Uint8Array): CsvImportError {
  const text = decodeCsvBytes(bytes);
  const [header] = format === 'openreads' ? convertOpenreadsCsv(text).rows : decodeCsv(text);
  return !header || COLUMNS[format].every((column) => header.includes(column))
    ? new CsvImportError('empty', 'The file holds no books.')
    : new NothingToImportError([]);
}

/** Throws `CsvImportError`; a `NothingToImportError` when no row is a book. */
export function* readCsvSteps(
  format: CsvFormat,
  bytes: Uint8Array,
  notFinishedShelf: string | null = null,
): Generator<void, CsvRead> {
  const read = yield* parse(format, bytes, notFinishedShelf);
  if (read.books.length === 0) {
    if (read.skipped.length === 0) throw emptyFileError(format, bytes);
    throw new NothingToImportError(read.skipped);
  }
  return read;
}

export function readCsv(
  format: CsvFormat,
  bytes: Uint8Array,
  notFinishedShelf: string | null = null,
): CsvRead {
  return runAtOnce(readCsvSteps(format, bytes, notFinishedShelf));
}

/** Everything the summary shows: the file's books, and those `library` has already. */
export function* importSteps(
  format: CsvFormat,
  bytes: Uint8Array,
  notFinishedShelf: string | null,
  library: readonly PresenceKey[],
): Generator<void, CsvRead & { present: Book[] }> {
  const read = yield* readCsvSteps(format, bytes, notFinishedShelf);
  const { present } = yield* splitByPresence(library, read.books);
  return { ...read, present };
}
