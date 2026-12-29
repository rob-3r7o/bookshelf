import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { BookFormat, BookStatus } from '../../src/core/constants/enums/enums';
import { CsvImportError } from '../../src/core/helpers/backup/csv-import-common';
import {
  importBookwyrmCsv,
  parseBookwyrmCsv,
} from '../../src/core/helpers/backup/csv-import-bookwyrm';
import type { Book } from '../../src/model/book';
import { Repository } from '../../src/resources/repository';
import { memoryLibrary } from '../helpers/library';

const fixtureBytes = (name: string) =>
  new Uint8Array(readFileSync(new URL(`../fixtures/csv/${name}`, import.meta.url)));
const bytes = (s: string) => new TextEncoder().encode(s);

const NOW = new Date(2026, 2, 4, 5, 6, 7, 89).getTime();
const NOW_ISO = '2026-03-04T05:06:07.089';
const clock = () => NOW;

const COLUMNS = [
  'title',
  'author_text',
  'remote_id',
  'openlibrary_key',
  'inventaire_id',
  'librarything_key',
  'goodreads_key',
  'bnf_id',
  'viaf',
  'wikidata',
  'asin',
  'aasin',
  'isfdb',
  'isbn_10',
  'isbn_13',
  'oclc_number',
  'start_date',
  'finish_date',
  'stopped_date',
  'rating',
  'review_name',
  'review_cw',
  'review_content',
  'review_published',
  'shelf',
  'shelf_name',
  'shelf_date',
];
const q = (f: string) => `"${f.replaceAll('"', '""')}"`;
function file(rows: Record<string, string>[], columns: string[] = COLUMNS): Uint8Array {
  const lines = [columns.join(',')];
  for (const r of rows) lines.push(columns.map((c) => q(r[c] ?? '')).join(','));
  return bytes(lines.join('\r\n') + '\r\n');
}
const only = (over: Record<string, string>, columns?: string[]) =>
  parseBookwyrmCsv(file([{ title: 'T', author_text: 'A', ...over }], columns), { clock });
const book = (over: Record<string, string>, columns?: string[]) => only(over, columns).books[0]!;

const readings = (b: Book) =>
  b.readings.map((r) => [
    r.startDate?.toIso8601String() ?? null,
    r.finishDate?.toIso8601String() ?? null,
  ]);

describe('parseBookwyrmCsv: synthetic export', () => {
  const { books, skipped } = parseBookwyrmCsv(fixtureBytes('bookwyrm-synthetic.csv'), { clock });

  it('imports every row', () => {
    expect(skipped).toEqual([]);
    expect(books.map((b) => b.title)).toEqual([
      'The Glass Cartographer',
      'Winter Ledger, Vol. 2',
      'Tidal Notes',
      'The Unfinished Hour',
      'Shelved Elsewhere',
    ]);
  });

  it('read: ISBN13 over ISBN10, olid, rating 4.5, review, readings and date added in UTC', () => {
    const b = books[0]!;
    expect({
      author: b.author,
      isbn: b.isbn,
      olid: b.olid,
      rating: b.rating,
      myReview: b.myReview,
      status: b.status,
      readings: readings(b),
      dateAdded: b.dateAdded.toIso8601String(),
      dateModified: b.dateModified.toIso8601String(),
      bookFormat: b.bookFormat,
      tags: b.tags,
      pages: b.pages,
    }).toEqual({
      author: 'Odalys Brennan',
      isbn: '9781848872271',
      olid: 'OL32367826M',
      rating: 45,
      myReview: 'A map of a map.\nTwice.',
      status: BookStatus.read,
      readings: [['2024-01-02T00:00:00.000Z', '2024-01-20T00:00:00.000Z']],
      dateAdded: '2023-12-30T10:11:12.345678Z',
      dateModified: NOW_ISO,
      bookFormat: BookFormat.paperback,
      tags: null,
      pages: null,
    });
  });

  it('reading: an offset is applied, empty fields give nulls', () => {
    const b = books[1]!;
    expect(b.author).toBe('Ines Faulkner, Ola Berg');
    expect(b.status).toBe(BookStatus.inProgress);
    expect(b.isbn).toBeNull();
    expect(b.olid).toBeNull();
    expect(b.rating).toBeNull();
    expect(b.myReview).toBeNull();
    expect(readings(b)).toEqual([['2024-02-01T07:00:00.000Z', null]]);
    expect(b.dateAdded.toIso8601String()).toBe('2024-02-01T06:00:00.000Z');
  });

  it('to-read: only ISBN10, rating 0 is null, no readings', () => {
    const b = books[2]!;
    expect(b).toMatchObject({ status: BookStatus.forLater, isbn: '067088040X', rating: null });
    expect(b.readings).toEqual([]);
  });

  it('stopped-reading: unfinished, the stopped date is the finish date, 2.25 stars -> 23', () => {
    const b = books[3]!;
    expect(b).toMatchObject({ status: BookStatus.unfinished, rating: 23, isbn: '9780000000132' });
    expect(readings(b)).toEqual([['2024-02-10T00:00:00.000Z', '2024-03-01T00:00:00.000Z']]);
  });

  it('an unknown shelf infers "read" from the finish date', () => {
    const b = books[4]!;
    expect(b).toMatchObject({
      status: BookStatus.read,
      rating: 30,
      olid: 'OL1M',
      isbn: '0000000001',
    });
    expect(readings(b)).toEqual([[null, '2022-06-15T00:00:00.000Z']]);
  });
});

describe('older exports without shelf and date columns', () => {
  const { books, skipped } = parseBookwyrmCsv(fixtureBytes('bookwyrm-old-export.csv'), { clock });

  it('every book is read, no readings, date added is "now"', () => {
    expect(skipped).toEqual([]);
    expect(books).toHaveLength(2);
    for (const b of books) {
      expect(b.status).toBe(BookStatus.read);
      expect(b.readings).toEqual([]);
      expect(b.dateAdded.toIso8601String()).toBe(NOW_ISO);
      expect(b.dateModified.toIso8601String()).toBe(NOW_ISO);
    }
    expect(books[0]).toMatchObject({
      title: 'Old Export Novel',
      author: 'Greta Lindholm',
      olid: 'OL55M',
      isbn: '0000000002',
      rating: 50,
      myReview: 'Still good.',
    });
    expect(books[1]).toMatchObject({
      isbn: '9780000000149',
      olid: null,
      rating: null,
      myReview: null,
    });
  });

  it('only the shelf/date columns may be missing: dropping start_date alone also works', () => {
    const columns = COLUMNS.filter((c) => c !== 'start_date');
    const b = book({ shelf: 'reading', finish_date: '2020-01-01' }, columns);
    expect(b.status).toBe(BookStatus.inProgress);
    expect(readings(b)).toEqual([[null, '2020-01-01T00:00:00.000']]);
  });
});

describe('status', () => {
  const status = (over: Record<string, string>) => book(over).status;

  it('known shelves map directly, whatever the dates say', () => {
    expect(status({ shelf: 'read' })).toBe(BookStatus.read);
    expect(status({ shelf: 'reading', finish_date: '2020-01-01' })).toBe(BookStatus.inProgress);
    expect(status({ shelf: 'to-read', finish_date: '2020-01-01' })).toBe(BookStatus.forLater);
    expect(status({ shelf: 'stopped-reading', finish_date: '2020-01-01' })).toBe(
      BookStatus.unfinished,
    );
  });

  it('an unknown or empty shelf infers the status from the dates', () => {
    for (const shelf of ['', 'custom', 'Read']) {
      expect(status({ shelf, finish_date: '2020-01-02', start_date: '2020-01-01' })).toBe(
        BookStatus.read,
      );
      expect(status({ shelf, stopped_date: '2020-01-02', start_date: '2020-01-01' })).toBe(
        BookStatus.unfinished,
      );
      expect(status({ shelf, start_date: '2020-01-01' })).toBe(BookStatus.inProgress);
      expect(status({ shelf })).toBe(BookStatus.forLater);
    }
    // finish beats stopped
    expect(status({ shelf: '', finish_date: '2020-01-02', stopped_date: '2020-01-03' })).toBe(
      BookStatus.read,
    );
  });

  it('an empty shelf with no shelf column at all is read', () => {
    const columns = COLUMNS.filter((c) => c !== 'shelf');
    expect(book({ finish_date: '' }, columns).status).toBe(BookStatus.read);
  });
});

describe('readings and dates', () => {
  it('start only, finish only, stopped only, finish wins over stopped', () => {
    expect(readings(book({ start_date: '2020-01-01' }))).toEqual([
      ['2020-01-01T00:00:00.000', null],
    ]);
    expect(readings(book({ finish_date: '2020-01-02' }))).toEqual([
      [null, '2020-01-02T00:00:00.000'],
    ]);
    expect(readings(book({ stopped_date: '2020-01-03' }))).toEqual([
      [null, '2020-01-03T00:00:00.000'],
    ]);
    expect(readings(book({ finish_date: '2020-01-02', stopped_date: '2020-01-03' }))).toEqual([
      [null, '2020-01-02T00:00:00.000'],
    ]);
    expect(book({}).readings).toEqual([]);
  });

  it('timestamps: with offsets they become UTC, without they stay local', () => {
    const f = (v: string) => readings(book({ finish_date: v }))[0]![1];
    expect(f('2024-01-20 00:00:00+00:00')).toBe('2024-01-20T00:00:00.000Z');
    expect(f('2024-01-20T00:00:00Z')).toBe('2024-01-20T00:00:00.000Z');
    expect(f('2024-01-20 05:30:00+05:30')).toBe('2024-01-20T00:00:00.000Z');
    expect(f('2024-01-20 00:00:00-03:00')).toBe('2024-01-20T03:00:00.000Z');
    expect(f('2024-01-20 00:00:00.123456+00:00')).toBe('2024-01-20T00:00:00.123456Z');
    expect(f('2024-01-20')).toBe('2024-01-20T00:00:00.000');
    expect(f('20240120')).toBe('2024-01-20T00:00:00.000');
  });

  it('an unparseable timestamp skips the row (DateTime.parse throws)', () => {
    for (const col of ['start_date', 'finish_date', 'stopped_date', 'shelf_date']) {
      for (const bad of ['yesterday', '2024/01/20', '20-01-2024', 'x']) {
        const r = only({ [col]: bad });
        expect(r.books, `${col}=${bad}`).toEqual([]);
        expect(r.skipped).toHaveLength(1);
        expect(r.skipped[0]!.row).toBe(2);
      }
    }
  });

  it('shelf_date is the date added; empty or absent falls back to the clock', () => {
    expect(book({ shelf_date: '2021-05-06 07:08:09+00:00' }).dateAdded.toIso8601String()).toBe(
      '2021-05-06T07:08:09.000Z',
    );
    expect(book({ shelf_date: '' }).dateAdded.toIso8601String()).toBe(NOW_ISO);
  });

  it('dateModified is always the clock', () => {
    expect(book({ shelf_date: '2021-05-06' }).dateModified.toIso8601String()).toBe(NOW_ISO);
  });
});

describe('field rules', () => {
  it('ISBN: isbn_13 over isbn_10, null when both empty; not cleaned', () => {
    const isbn = (a: string, b: string) => book({ isbn_10: a, isbn_13: b }).isbn;
    expect(isbn('1848872275', '9781848872271')).toBe('9781848872271');
    expect(isbn('067088040X', '')).toBe('067088040X');
    expect(isbn('', '')).toBeNull();
    expect(isbn('', ' 978 ')).toBe(' 978 ');
  });

  it('rating: 0 and empty are null; others in tenths, half up', () => {
    const rating = (v: string) => book({ rating: v }).rating;
    expect(rating('4.00')).toBe(40);
    expect(rating('4.50')).toBe(45);
    expect(rating('3.75')).toBe(38);
    expect(rating('0.00')).toBeNull();
    expect(rating('')).toBeNull();
    expect(rating('five')).toBeNull();
    expect(rating('-0.25')).toBeNull();
  });

  it('NaN and Infinity ratings skip the row', () => {
    for (const v of ['NaN', 'Infinity', '-Infinity']) {
      expect(only({ rating: v }).skipped).toHaveLength(1);
    }
  });

  it('text fields are kept raw; empty olid and review become null', () => {
    const b = book({
      title: ' Spaced ',
      author_text: '<b>X</b>',
      review_content: '<p>hi</p>',
      openlibrary_key: ' OL1M ',
    });
    expect(b.title).toBe(' Spaced ');
    expect(b.author).toBe('<b>X</b>');
    expect(b.myReview).toBe('<p>hi</p>');
    expect(b.olid).toBe(' OL1M ');
    expect(book({}).olid).toBeNull();
    expect(book({}).myReview).toBeNull();
  });

  it('fields BookWyrm does not provide stay at their defaults', () => {
    const b = book({});
    expect(b).toMatchObject({
      subtitle: null,
      description: null,
      pages: null,
      publisher: null,
      publicationYear: null,
      tags: null,
      notes: null,
      favourite: false,
      deleted: false,
      bookFormat: BookFormat.paperback,
    });
  });
});

describe('fatal vs per-row', () => {
  it('FATAL: invalid UTF-8', () => {
    const bad = new Uint8Array([...file([{ title: 'x' }]), 0xc3, 0x28]);
    expect(() => parseBookwyrmCsv(bad)).toThrow(CsvImportError);
    expect(() => parseBookwyrmCsv(bad)).toThrow(/UTF-8/);
  });

  it('an empty file, blank lines or a header-only file import nothing, without an error', () => {
    for (const text of ['', '\r\n\r\n', COLUMNS.join(',') + '\r\n', 'anything,at,all\r\n']) {
      expect(parseBookwyrmCsv(bytes(text))).toEqual({ books: [], skipped: [] });
    }
  });

  it('a file that is not a BookWyrm export skips every row instead of failing', () => {
    const r = parseBookwyrmCsv(bytes('Book Id,Title\r\n1,Dune\r\n2,Emma\r\n'));
    expect(r.books).toEqual([]);
    expect(r.skipped.map((s) => s.row)).toEqual([2, 3]);
    expect(r.skipped[0]!.reason).toContain('title');
  });

  it.each([
    'title',
    'author_text',
    'isbn_10',
    'isbn_13',
    'openlibrary_key',
    'rating',
    'review_content',
  ])('PER ROW: a header without %s skips every row', (missing) => {
    const columns = COLUMNS.filter((c) => c !== missing);
    const r = parseBookwyrmCsv(
      file(
        [
          { title: 'T', author_text: 'A' },
          { title: 'U', author_text: 'B' },
        ],
        columns,
      ),
    );
    expect(r.books).toEqual([]);
    expect(r.skipped).toHaveLength(2);
    expect(r.skipped[0]!.reason).toContain(missing);
  });

  it.each(['remote_id', 'shelf_name', 'review_name', 'oclc_number', 'goodreads_key'])(
    'unused column %s may be missing',
    (missing) => {
      const columns = COLUMNS.filter((c) => c !== missing);
      expect(
        parseBookwyrmCsv(file([{ title: 'T', author_text: 'A' }], columns)).books,
      ).toHaveLength(1);
    },
  );

  it('PER ROW: a row too short for a required column is skipped, others import', () => {
    const header = COLUMNS.join(',');
    const ok = new TextDecoder()
      .decode(file([{ title: 'Good', author_text: 'A' }]))
      .split('\r\n')[1]!;
    const r = parseBookwyrmCsv(bytes([header, 'Short,Row', ok].join('\r\n')));
    expect(r.books.map((b) => b.title)).toEqual(['Good']);
    expect(r.skipped).toHaveLength(1);
    expect(r.skipped[0]!.row).toBe(2);
  });

  it('PER ROW: a row cut after the required columns but before the shelf/date columns is skipped', () => {
    // isbn/olid/rating/review cells are there, but the optional columns that exist in the header
    // are read too, so a short row throws there as well.
    const header = COLUMNS.join(',');
    const idx = COLUMNS.indexOf('review_content');
    const cells = COLUMNS.slice(0, idx + 1).map(() => '');
    cells[0] = 'T';
    cells[1] = 'A';
    const r = parseBookwyrmCsv(bytes([header, cells.join(',')].join('\r\n')));
    expect(r.books).toEqual([]);
    expect(r.skipped).toHaveLength(1);
  });

  it('PER ROW: for an unknown shelf, all three date cells must exist (Dart evaluates all three)', () => {
    // Columns: required ones, then shelf, start_date, finish_date, stopped_date, and a row that
    // stops after finish_date.
    const columns = [
      'title',
      'author_text',
      'isbn_10',
      'isbn_13',
      'openlibrary_key',
      'rating',
      'review_content',
      'shelf',
      'start_date',
      'finish_date',
      'stopped_date',
    ];
    const full = 'T,A,,,,,,other,,2020-01-01,';
    const cut = 'T,A,,,,,,other,,2020-01-01';
    expect(parseBookwyrmCsv(bytes([columns.join(','), full].join('\n'))).books).toHaveLength(1);
    expect(parseBookwyrmCsv(bytes([columns.join(','), cut].join('\n'))).skipped).toHaveLength(1);
  });

  it('a BOM at the start of the file is ignored', () => {
    const withBom = new Uint8Array([0xef, 0xbb, 0xbf, ...file([{ title: 'T', author_text: 'A' }])]);
    expect(parseBookwyrmCsv(withBom).books).toHaveLength(1);
  });

  it('skipped rows keep their position', () => {
    const r = parseBookwyrmCsv(
      file([
        { title: 'one', author_text: 'A' },
        { title: 'two', author_text: 'A', finish_date: 'nope' },
        { title: 'three', author_text: 'A' },
      ]),
    );
    expect(r.books.map((b) => b.title)).toEqual(['one', 'three']);
    expect(r.skipped.map((s) => s.row)).toEqual([3]);
  });
});

describe('importBookwyrmCsv', () => {
  it('inserts the books with one event', async () => {
    const lib = await memoryLibrary();
    const repo = new Repository(lib);
    const events: string[] = [];
    lib.events.subscribe((e) => events.push(e.kind));
    const { ids, skipped } = await importBookwyrmCsv(repo, fixtureBytes('bookwyrm-synthetic.csv'), {
      clock,
    });
    expect(ids).toHaveLength(5);
    expect(skipped).toEqual([]);
    expect(events).toEqual(['books']);
    const stored = await repo.getAllBooks();
    expect(stored.find((b) => b.title === 'The Unfinished Hour')).toMatchObject({
      status: BookStatus.unfinished,
      rating: 23,
    });
    // UTC timestamps survive the database round trip.
    expect(stored[0]!.dateAdded.toIso8601String()).toBe('2023-12-30T10:11:12.345678Z');
  });

  it('a refused file writes nothing and emits no event', async () => {
    const lib = await memoryLibrary();
    const repo = new Repository(lib);
    const events: string[] = [];
    lib.events.subscribe((e) => events.push(e.kind));
    await expect(importBookwyrmCsv(repo, new Uint8Array([0xff, 0xfe]))).rejects.toThrow(
      CsvImportError,
    );
    expect(await repo.getAllBooks()).toEqual([]);
    expect(events).toEqual([]);
  });
});
