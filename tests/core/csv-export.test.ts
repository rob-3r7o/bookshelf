import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { BookFormat, BookStatus } from '../../src/core/constants/enums/enums';
import {
  CSV_EXPORT_HEADER,
  buildCsvExport,
  csvExportFileName,
  csvExportRows,
  exportCsv,
} from '../../src/core/helpers/backup/csv-export';
import { parseOpenreadsCsv } from '../../src/core/helpers/backup/csv-import-openreads';
import { decodeCsv } from '../../src/core/helpers/csv/csv';
import { Book, type BookInit } from '../../src/model/book';
import { DartDateTime } from '../../src/model/dart-date-time';
import { Reading } from '../../src/model/reading';
import { ReadingTime } from '../../src/model/reading-time';
import { Repository } from '../../src/resources/repository';
import { memoryLibrary } from '../helpers/library';

const golden = new Uint8Array(
  readFileSync(new URL('../fixtures/csv/openreads-export-golden.csv', import.meta.url)),
);
/** The export is Dart's file after the byte order mark. */
const marked = (bytes: Uint8Array) => new Uint8Array([0xef, 0xbb, 0xbf, ...bytes]);
const d = (s: string) => DartDateTime.parse(s);

function book(init: Partial<BookInit> & { title: string }): Book {
  return new Book({
    author: 'Author',
    status: BookStatus.read,
    readings: [],
    dateAdded: d('2025-01-01T00:00:00.000'),
    dateModified: d('2025-01-01T00:00:00.000'),
    ...init,
  });
}

/** The synthetic library behind openreads-export-golden.csv (plus one deleted book). */
const LIBRARY: Book[] = [
  book({
    title: 'Golden, One',
    author: 'A. Writer',
    description: 'He said "stop"\nthen left',
    status: BookStatus.inProgress,
    favourite: true,
    rating: 35,
    pages: 200,
    publisher: 'Acme',
    publicationYear: 2020,
    isbn: '0123456789',
    olid: 'OL1M',
    tags: 'x|||||y',
    notes: ' padded ',
    bookFormat: BookFormat.ebook,
    readings: [
      new Reading(d('2025-01-02T03:04:05.006'), null, null),
      new Reading(null, null, ReadingTime.fromMilliSeconds(3_600_000)),
    ],
    dateModified: d('2025-01-03T00:00:00.000'),
  }),
  book({ title: 'In the trash', deleted: true, rating: 20 }),
  book({
    title: 'Plain',
    author: 'B',
    rating: 50,
    dateAdded: d('2025-02-01T00:00:00.000'),
    dateModified: d('2025-02-01T00:00:00.000'),
  }),
  book({
    title: 'Naïve Café',
    subtitle: 'Un sous-titre',
    author: 'Zoë',
    status: BookStatus.unfinished,
    rating: 0,
    pages: 0,
    publicationYear: 1850,
    myReview: 'Skimmed',
    bookFormat: BookFormat.audiobook,
    dateAdded: d('2025-03-01T00:00:00.000'),
    dateModified: d('2025-03-02T00:00:00.000'),
  }),
  book({
    title: 'Half Star',
    author: 'C',
    status: BookStatus.forLater,
    rating: 5,
    pages: 12,
    publisher: 'Press, Inc.',
    isbn: '9780000000057',
    bookFormat: BookFormat.hardcover,
    readings: [new Reading(d('2025-04-01T00:00:00.000'), d('2025-04-02T00:00:00.000'), null)],
    dateAdded: d('2025-04-01T00:00:00.000'),
    dateModified: d('2025-04-02T00:00:00.000'),
  }),
];

describe('CSV export (csv_export.dart)', () => {
  it('golden: bytes for the synthetic library, deleted book left out', async () => {
    const lib = await memoryLibrary();
    const repo = new Repository(lib);
    await repo.insertBooks(LIBRARY);
    const out = await exportCsv(repo, { clock: () => new Date(2026, 0, 2, 3, 4, 5).getTime() });
    expect(out.bytes).toEqual(marked(golden));
    expect(new TextDecoder().decode(out.bytes)).not.toContain('In the trash');
  });

  it('starts with the mark Excel needs, which our own import drops', () => {
    const bytes = buildCsvExport([book({ title: 'Perché', status: BookStatus.read })]);
    expect([...bytes.slice(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
    expect(decodeCsv(new TextDecoder('utf-8', { ignoreBOM: true }).decode(bytes))[0]![0]).toBe(
      'title',
    );
  });

  it('buildCsvExport on the live books equals the golden bytes too', () => {
    expect(buildCsvExport(LIBRARY.filter((b) => !b.deleted))).toEqual(marked(golden));
  });

  it('golden file shape (from Dart, so without our mark): CRLF rows, no BOM, no trailing line break, UTF-8', () => {
    const text = new TextDecoder().decode(golden);
    expect(golden.slice(0, 3)).not.toEqual(new Uint8Array([0xef, 0xbb, 0xbf]));
    expect(text.endsWith('\r\n')).toBe(false);
    expect(text.split('\r\n')[0]).toBe(CSV_EXPORT_HEADER.join(','));
    expect(text).toContain('Naïve Café');
  });

  it('header columns in Dart order', () => {
    expect([...CSV_EXPORT_HEADER]).toEqual([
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
    ]);
  });

  it('status and format names, and null text as empty strings', () => {
    const rows = csvExportRows([
      book({ title: 'a', status: BookStatus.read }),
      book({ title: 'b', status: BookStatus.inProgress }),
      book({ title: 'c', status: BookStatus.forLater }),
      book({ title: 'd', status: BookStatus.unfinished }),
    ]);
    expect(rows.slice(1).map((r) => r[4])).toEqual([
      'finished',
      'in_progress',
      'planned',
      'abandoned',
    ]);
    expect(rows[1]).toEqual([
      'a',
      '',
      'Author',
      '',
      'finished',
      'false',
      'false',
      '',
      '',
      '',
      '',
      '',
      '',
      '',
      '',
      '',
      'paperback',
      '',
      '2025-01-01T00:00:00.000',
      '2025-01-01T00:00:00.000',
    ]);
  });

  it('ratings are rating / 10 written like a Dart double', () => {
    const rating = (r: number | null) => csvExportRows([book({ title: 'x', rating: r })])[1]![7];
    expect(rating(null)).toBe('');
    expect(rating(0)).toBe('0.0');
    expect(rating(5)).toBe('0.5');
    expect(rating(35)).toBe('3.5');
    expect(rating(50)).toBe('5.0');
    expect(rating(7)).toBe('0.7'); // not a multiple of 5: possible for imported data
    expect(rating(23)).toBe('2.3');
  });

  it('file name: Bookshelf-y_m_d-h_m_s.csv in local time, no zero padding', () => {
    expect(csvExportFileName(new Date(2026, 0, 2, 3, 4, 5))).toBe('Bookshelf-2026_1_2-3_4_5.csv');
    expect(csvExportFileName(new Date(2026, 11, 15, 13, 40, 59))).toBe(
      'Bookshelf-2026_12_15-13_40_59.csv',
    );
  });

  it('exportCsv returns the name from the injected clock', async () => {
    const lib = await memoryLibrary();
    const out = await exportCsv(new Repository(lib), {
      clock: () => new Date(2026, 0, 2, 3, 4, 5).getTime(),
    });
    expect(out.name).toBe('Bookshelf-2026_1_2-3_4_5.csv');
    // An empty library still exports the header row.
    expect(new TextDecoder().decode(out.bytes)).toBe(CSV_EXPORT_HEADER.join(','));
  });
});

describe('export then import (loss projection, not equality)', () => {
  it('keeps the fields the CSV carries; drops deleted books, ids, covers and uuids', () => {
    const { books, skipped } = parseOpenreadsCsv(golden);
    expect(skipped).toEqual([]);
    const live = LIBRARY.filter((b) => !b.deleted);
    expect(books.map((b) => b.title)).toEqual(live.map((b) => b.title));
    for (const [i, b] of books.entries()) {
      const o = live[i]!;
      expect(b.rating).toBe(o.rating);
      expect(b.pages).toBe(o.pages);
      expect(b.status).toBe(o.status);
      expect(b.bookFormat).toBe(o.bookFormat);
      expect(b.isbn).toBe(o.isbn);
      expect(b.readings.map(String)).toEqual(o.readings.map(String));
      expect(b.dateAdded.toIso8601String()).toBe(o.dateAdded.toIso8601String());
    }
    // null text fields come back as '' (Dart exports '' and imports it as '')
    expect(books[0]!.subtitle).toBe('');
    expect(books[0]!.myReview).toBe('');
    // ...except isbn/olid/tags/publisher, which become null again
    expect(books[1]!.isbn).toBeNull();
    expect(books[1]!.publisher).toBeNull();
  });

  it('every rating, in tenths of a star, and none come back as they were', () => {
    const ratings = [null, ...Array.from({ length: 51 }, (_, tenths) => tenths)];
    const bytes = buildCsvExport(ratings.map((rating, i) => book({ title: `B${i}`, rating })));
    expect(parseOpenreadsCsv(bytes).books.map((b) => b.rating)).toEqual(ratings);
  });

  it('survives CSV-hostile text: commas, quotes, CR/LF, edge spaces', () => {
    const tricky = book({
      title: ' "Quoted", title ',
      description: 'line1\r\nline2\nline3',
      notes: '"',
      myReview: 'ends with space ',
    });
    const parsed = parseOpenreadsCsv(buildCsvExport([tricky])).books[0]!;
    expect(parsed.title).toBe(tricky.title);
    expect(parsed.description).toBe(tricky.description);
    expect(parsed.notes).toBe('"');
    expect(parsed.myReview).toBe('ends with space ');
  });
});

it('has a column for genres only when a book has one, and reads it back', () => {
  const plain = Book.empty(BookStatus.read).copyWith({ title: 'A', author: 'B' });
  expect(csvExportRows([plain])[0]).not.toContain('genres');
  const genres = ['c:Sci-fi, "hard"', 'g:scifi'] as const;
  const bytes = buildCsvExport([plain, plain.copyWith({ genres })]);
  const { books, skipped } = parseOpenreadsCsv(bytes);
  expect(skipped).toEqual([]);
  expect(books.map((book) => book.genres)).toEqual([[], genres]);
});
