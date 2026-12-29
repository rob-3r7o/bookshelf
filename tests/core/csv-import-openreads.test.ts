import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { BookFormat, BookStatus } from '../../src/core/constants/enums/enums';
import { CsvImportError, decodeCsvBytes } from '../../src/core/helpers/backup/csv-import-common';
import {
  importOpenreadsCsv,
  parseOpenreadsCsv,
} from '../../src/core/helpers/backup/csv-import-openreads';
import type { Book } from '../../src/model/book';
import { Repository } from '../../src/resources/repository';
import { memoryLibrary } from '../helpers/library';

function fixture(name: string): Uint8Array {
  return new Uint8Array(readFileSync(new URL(`../fixtures/csv/${name}`, import.meta.url)));
}
const bytes = (s: string) => new TextEncoder().encode(s);

// 2026-03-04 05:06:07.089 local time; each call to `now()` returns the next millisecond.
const NOW = new Date(2026, 2, 4, 5, 6, 7, 89).getTime();
const NOW_ISO = '2026-03-04T05:06:07.089';
const clock = () => NOW;

/** Everything the Dart `Book(...)` call sets, as plain values. */
function plain(b: Book) {
  return {
    title: b.title,
    subtitle: b.subtitle,
    author: b.author,
    description: b.description,
    status: b.status,
    favourite: b.favourite,
    deleted: b.deleted,
    rating: b.rating,
    pages: b.pages,
    publisher: b.publisher,
    publicationYear: b.publicationYear,
    isbn: b.isbn,
    olid: b.olid,
    tags: b.tags,
    myReview: b.myReview,
    notes: b.notes,
    bookFormat: b.bookFormat,
    readings: b.readings.map((r) => r.toString()),
    dateAdded: b.dateAdded.toIso8601String(),
    dateModified: b.dateModified.toIso8601String(),
    id: b.id,
    hasCover: b.hasCover,
  };
}

const HEADER =
  'title,subtitle,author,description,status,favourite,deleted,rating,pages,publisher,publication_year,isbn,olid,tags,my_review,notes,book_format,readings,date_added,date_modified';
/** One valid data row for HEADER, with `over` replacing columns by name. */
function row(over: Record<string, string> = {}): string {
  const base: Record<string, string> = {
    title: 'T',
    subtitle: '',
    author: 'A',
    description: '',
    status: 'finished',
    favourite: 'false',
    deleted: 'false',
    rating: '',
    pages: '',
    publisher: '',
    publication_year: '',
    isbn: '',
    olid: '',
    tags: '',
    my_review: '',
    notes: '',
    book_format: 'paperback',
    readings: '',
    date_added: '2020-01-01T00:00:00.000',
    date_modified: '2020-01-01T00:00:00.000',
  };
  return HEADER.split(',')
    .map((c) => over[c] ?? base[c])
    .join(',');
}
const csvOf = (...rows: string[]) => [HEADER, ...rows].join('\r\n');

describe('parseOpenreadsCsv: current export layout', () => {
  const { books, skipped } = parseOpenreadsCsv(fixture('openreads-full.csv'), { clock });

  it('imports every row, skipping none', () => {
    expect(skipped).toEqual([]);
    expect(books.map((b) => b.title)).toEqual([
      "The Lantern Keeper's Almanac",
      'Maps of Nowhere',
      'Salt and Signal',
      'Half a Garden',
      'Third Row',
      ' Spaced Title ',
    ]);
  });

  it('1: quoting, embedded newline and quotes, rating 4.5, two readings', () => {
    expect(plain(books[0]!)).toEqual({
      title: "The Lantern Keeper's Almanac",
      subtitle: '', // Dart `_getField` gives '' (not null) for empty text columns
      author: 'Marguerite Okonkwo-Hale',
      description: 'A quiet novel, in three seasons',
      status: BookStatus.read,
      favourite: true,
      deleted: false,
      rating: 45,
      pages: 312,
      publisher: 'Harbour Lane Press',
      publicationYear: 2019,
      isbn: '0306406152', // leading zero kept: fields are strings
      olid: 'OL1234567M',
      tags: 'fiction|||||lighthouse',
      myReview: 'Loved the "winter" chapter.',
      notes: 'Re-read in 2024\nsecond line of notes',
      bookFormat: BookFormat.hardcover,
      readings: ['2024-01-05T00:00:00.000|2024-02-01T21:30:00.000|', '||5400000'],
      dateAdded: '2021-12-24T10:15:30.123',
      dateModified: '2024-02-02T08:00:00.000',
      id: null,
      hasCover: false,
    });
  });

  it('2: rating 3.3 is kept, empty optional columns become null', () => {
    expect(plain(books[1]!)).toMatchObject({
      subtitle: 'An Atlas',
      description: '',
      status: BookStatus.inProgress,
      favourite: false,
      rating: 33,
      pages: 288,
      publisher: null,
      publicationYear: null,
      isbn: '9780000000019',
      olid: null,
      tags: null,
      myReview: '',
      notes: '',
      bookFormat: BookFormat.ebook,
      readings: ['2025-06-01T09:00:00.000||'],
      dateAdded: '2025-05-30T12:00:00.000',
      dateModified: '2025-06-01T09:05:00.000',
    });
  });

  it('3: planned, no rating, a non-numeric page count, missing and invalid dates use the clock', () => {
    expect(plain(books[2]!)).toMatchObject({
      status: BookStatus.forLater,
      rating: null,
      pages: null,
      publisher: 'Tidewater',
      publicationYear: 1999,
      isbn: null,
      tags: 'radio',
      bookFormat: BookFormat.audiobook,
      readings: [],
      dateAdded: NOW_ISO,
      dateModified: NOW_ISO,
    });
  });

  it('4: abandoned, true is case-insensitive, rating 0 stays 0 (not null)', () => {
    expect(plain(books[3]!)).toMatchObject({
      status: BookStatus.unfinished,
      favourite: true,
      deleted: true,
      rating: 0,
      pages: 101,
      olid: 'OL7M',
      tags: null,
      myReview: 'Gave up at chapter 4',
      notes: '',
      bookFormat: BookFormat.paperback,
      readings: ['2020-01-01T00:00:00.000|2020-01-09T00:00:00.000|'],
      dateAdded: '2019-12-31T23:59:59.999',
    });
  });

  it('5 and 6: ratings round half up to tenths, unknown status/format fall back', () => {
    expect(books[4]!.rating).toBe(23); // 2.25 -> 2.3
    expect(books[4]!.bookFormat).toBe(BookFormat.paperback); // "magazine"
    expect(books[5]!.rating).toBe(3); // 0.25 -> 0.3
    expect(books[5]!.status).toBe(BookStatus.read); // "weird"
  });

  it('6: padded text is not trimmed, ISBN keeps leading zeros, tags are kept verbatim', () => {
    expect(plain(books[5]!)).toMatchObject({
      title: ' Spaced Title ',
      author: '  Lena Brandt',
      description: '  ',
      pages: 1,
      isbn: '0001234567',
      tags: 'a,b|||||c;d',
      bookFormat: BookFormat.hardcover,
    });
  });
});

describe('parseOpenreadsCsv: older and re-saved files', () => {
  it('a file without publisher and readings columns imports (LF endings)', () => {
    const { books, skipped } = parseOpenreadsCsv(
      fixture('openreads-legacy-no-publisher-readings.csv'),
      { clock },
    );
    expect(skipped).toEqual([]);
    expect(books.map((b) => plain(b))).toMatchObject([
      {
        title: 'Orchard Year',
        description: 'Twelve months in an orchard.',
        status: BookStatus.read,
        rating: 40,
        pages: 240,
        publisher: null,
        publicationYear: 2016,
        isbn: '9780000000033',
        olid: 'OL99M',
        tags: 'garden',
        myReview: 'Slow and kind.',
        readings: [],
        dateAdded: '2018-04-01T10:00:00.000',
      },
      {
        title: 'Quarry, a Novel',
        status: BookStatus.forLater,
        favourite: true,
        rating: null,
        pages: null,
        publicationYear: null,
        isbn: null,
        bookFormat: BookFormat.hardcover,
        readings: [],
      },
    ]);
  });

  it('BOM + semicolon delimiter + LF (spreadsheet re-save)', () => {
    const { books, skipped } = parseOpenreadsCsv(fixture('openreads-semicolon-bom.csv'), {
      clock,
    });
    expect(skipped).toEqual([]);
    expect(books.map((b) => plain(b))).toMatchObject([
      {
        title: 'Fieldnotes; Volume 1',
        description: 'Marginalia; mostly.',
        rating: 50,
        pages: 410,
        publisher: 'Bluebird',
        publicationYear: 2011,
        bookFormat: BookFormat.ebook,
        readings: ['2012-03-04T00:00:00.000|2012-03-30T00:00:00.000|'],
      },
      {
        title: 'Ünïcödé Tïtle – 日本',
        author: 'Zoë Müller',
        status: BookStatus.inProgress,
        rating: 45, // "4,5": read with `;` as delimiter, unlike Dart (csv-import-openreads.ts)
      },
    ]);
  });

  it('uses ";" only when the header has ";" and no ","', () => {
    const both = `title;a,b\nx;y`;
    expect(parseOpenreadsCsv(bytes(both)).skipped).toHaveLength(1); // comma delimiter: 1 column wide
    const semi = HEADER.replaceAll(',', ';') + '\n' + row().replaceAll(',', ';');
    expect(parseOpenreadsCsv(bytes(semi)).books).toHaveLength(1);
  });
});

describe('parseOpenreadsCsv: field rules', () => {
  const one = (over: Record<string, string>) => {
    const r = parseOpenreadsCsv(bytes(csvOf(row(over))), { clock });
    return { book: r.books[0], skipped: r.skipped };
  };

  it('rating = double.tryParse(x) in tenths, half up (Dart: in halves)', () => {
    const rating = (x: string) => one({ rating: x }).book?.rating;
    expect(rating('4')).toBe(40);
    expect(rating('4.5')).toBe(45);
    expect(rating('4.74')).toBe(47);
    expect(rating('4.75')).toBe(48);
    expect(rating('4.35')).toBe(44);
    expect(rating('4.349999999999')).toBe(43);
    expect(rating('4.8')).toBe(48);
    expect(rating('0.2')).toBe(2);
    expect(rating('0')).toBe(0);
    expect(rating('0.25')).toBe(3);
    expect(rating('-0.25')).toBeNull(); // Dart: -5
    expect(rating(' 3 ')).toBe(30); // double.tryParse ignores surrounding whitespace
    expect(rating('.5')).toBe(5);
    expect(rating('1e0')).toBe(10);
    expect(rating('7')).toBeNull(); // more than five stars; Dart: 70
    for (const x of ['5.01', '-0.01', '2e307']) expect(rating(x), x).toBeNull();
    expect(rating('')).toBeNull();
    expect(rating('abc')).toBeNull();
    expect(rating('"4,5"')).toBeNull(); // decimal comma, quoted field
  });

  it('a rating of NaN or Infinity throws in Dart (round()) and skips the row', () => {
    for (const x of ['NaN', 'Infinity', '-Infinity', '1e999']) {
      const r = one({ rating: x });
      expect(r.book).toBeUndefined();
      expect(r.skipped).toHaveLength(1);
    }
  });

  it('pages and publication_year use int.tryParse (no whitespace, hex allowed, else null)', () => {
    expect(one({ pages: '300' }).book?.pages).toBe(300);
    expect(one({ pages: '0x10' }).book?.pages).toBe(16);
    expect(one({ pages: '+5' }).book?.pages).toBe(5);
    expect(one({ pages: '-5' }).book?.pages).toBe(-5);
    expect(one({ pages: ' 12' }).book?.pages).toBeNull();
    expect(one({ pages: '12.0' }).book?.pages).toBeNull();
    expect(one({ pages: '' }).book?.pages).toBeNull();
    expect(one({ publication_year: '1999' }).book?.publicationYear).toBe(1999);
    expect(one({ publication_year: 'MCMXCIX' }).book?.publicationYear).toBeNull();
  });

  it('integers beyond 2^53 - 1 are unparseable (null), never rounded', () => {
    const pages = (x: string) => one({ pages: x }).book?.pages;
    expect(pages('9007199254740991')).toBe(9007199254740991);
    expect(pages('9007199254740992')).toBeNull();
    expect(pages('9007199254740993')).toBeNull();
    expect(pages('-9007199254740991')).toBe(-9007199254740991);
    expect(pages('-9007199254740992')).toBeNull();
    expect(one({ publication_year: '9007199254740993' }).book?.publicationYear).toBeNull();
    expect(one({ pages: '9007199254740993' }).skipped).toEqual([]); // tryParse: not a skip
  });

  it('status and format strings: exact match, anything else falls back', () => {
    const status = (x: string) => one({ status: x }).book?.status;
    expect(status('finished')).toBe(BookStatus.read);
    expect(status('in_progress')).toBe(BookStatus.inProgress);
    expect(status('planned')).toBe(BookStatus.forLater);
    expect(status('abandoned')).toBe(BookStatus.unfinished);
    expect(status('Planned')).toBe(BookStatus.read);
    expect(status('')).toBe(BookStatus.read);
    const format = (x: string) => one({ book_format: x }).book?.bookFormat;
    expect(format('hardcover')).toBe(BookFormat.hardcover);
    expect(format('ebook')).toBe(BookFormat.ebook);
    expect(format('audiobook')).toBe(BookFormat.audiobook);
    expect(format('paperback')).toBe(BookFormat.paperback);
    expect(format('Hardcover')).toBe(BookFormat.paperback);
    expect(format('')).toBe(BookFormat.paperback);
  });

  it('favourite and deleted are true only for "true" in any case', () => {
    expect(one({ favourite: 'TRUE' }).book?.favourite).toBe(true);
    expect(one({ favourite: 'tRuE' }).book?.favourite).toBe(true);
    for (const x of ['1', 'yes', 'false', '', ' true']) {
      expect(one({ favourite: x }).book?.favourite).toBe(false);
    }
  });

  it('empty isbn, olid, tags, publisher become null; empty text stays empty', () => {
    const b = one({}).book!;
    expect([b.isbn, b.olid, b.tags, b.publisher]).toEqual([null, null, null, null]);
    expect([b.subtitle, b.description, b.myReview, b.notes]).toEqual(['', '', '', '']);
  });

  it('readings: empty entries are dropped, invalid ones skip the row', () => {
    const r1 = '2024-01-01T00:00:00.000|2024-01-02T00:00:00.000|';
    expect(one({ readings: `;${r1};;` }).book?.readings.map((r) => r.toString())).toEqual([r1]);
    expect(one({ readings: '|' + '|' }).book?.readings).toEqual([]);
    expect(one({ readings: 'garbage' }).book?.readings).toEqual([]); // not 3 parts
    expect(one({ readings: 'x|y|z' }).skipped).toHaveLength(1); // invalid date: Dart throws
    expect(one({ readings: '||abc' }).skipped).toHaveLength(1); // invalid ms: int.parse throws
  });

  it('readings keep the order of the file (no sorting on import)', () => {
    const a = '2020-01-01T00:00:00.000|2020-01-02T00:00:00.000|';
    const b = '2024-01-01T00:00:00.000|2024-01-02T00:00:00.000|';
    expect(one({ readings: `${a};${b}` }).book?.readings.map((r) => r.toString())).toEqual([a, b]);
  });

  it('dates: invalid or empty fall back to the injected clock, one clock read each', () => {
    const ticks: number[] = [];
    const ticking = () => {
      ticks.push(ticks.length);
      return NOW + ticks.length;
    };
    const { books } = parseOpenreadsCsv(bytes(csvOf(row({ date_added: '', date_modified: 'x' }))), {
      clock: ticking,
    });
    expect(books[0]!.dateAdded.toIso8601String()).toBe('2026-03-04T05:06:07.090');
    expect(books[0]!.dateModified.toIso8601String()).toBe('2026-03-04T05:06:07.091');
    // a valid date does not read the clock
    ticks.length = 0;
    parseOpenreadsCsv(bytes(csvOf(row())), { clock: ticking });
    expect(ticks).toHaveLength(0);
  });

  it('the default clock is Date.now', () => {
    const before = Date.now();
    const b = parseOpenreadsCsv(bytes(csvOf(row({ date_added: '' })))).books[0]!;
    expect(b.dateAdded.epochMs).toBeGreaterThanOrEqual(before);
    expect(b.dateAdded.epochMs).toBeLessThanOrEqual(Date.now());
  });
});

describe('parseOpenreadsCsv: per-row skips (Dart try/catch per book)', () => {
  it('a header without a required column skips every row, not the file', () => {
    const noIsbn = HEADER.replace(',isbn', '');
    const text = [noIsbn, row(), row()].join('\n');
    const r = parseOpenreadsCsv(bytes(text));
    expect(r.books).toEqual([]);
    expect(r.skipped.map((s) => s.row)).toEqual([2, 3]);
    expect(r.skipped[0]!.reason).toMatch(/isbn/);
  });

  it.each([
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
    'olid',
    'tags',
    'my_review',
    'notes',
    'book_format',
    'date_added',
    'date_modified',
  ])('missing required column %s skips the rows', (col) => {
    const cols = HEADER.split(',').filter((c) => c !== col);
    const cells = cols.map(() => 'x');
    const r = parseOpenreadsCsv(bytes([cols.join(','), cells.join(',')].join('\n')));
    expect(r.books).toEqual([]);
    expect(r.skipped).toHaveLength(1);
  });

  it('a row shorter than the header is skipped, others import', () => {
    const short = 'Short,row';
    const text = csvOf(row({ title: 'Before' }), short, row({ title: 'After' }));
    const r = parseOpenreadsCsv(bytes(text));
    expect(r.books.map((b) => b.title)).toEqual(['Before', 'After']);
    expect(r.skipped).toEqual([
      {
        row: 3,
        code: 'missing-value',
        column: expect.any(String) as string,
        title: 'Short',
        reason: expect.stringContaining('Row 3') as string,
      },
    ]);
  });

  it('a row longer than the header is fine: extra cells are ignored', () => {
    expect(parseOpenreadsCsv(bytes(csvOf(row() + ',extra,cells'))).books).toHaveLength(1);
  });

  it('row numbers are those of a spreadsheet: header 1, empty rows counted', () => {
    const text = csvOf(row(), '', ',,,,,', row({ readings: 'x|y|z' }));
    const r = parseOpenreadsCsv(bytes(text));
    expect(r.books).toHaveLength(1);
    expect(r.skipped.map((s) => s.row)).toEqual([5]);
  });

  it('a duplicated header name uses the first column (Dart indexOf)', () => {
    const text = HEADER + ',title\n' + row({ title: 'First' }) + ',Second';
    expect(parseOpenreadsCsv(bytes(text)).books[0]!.title).toBe('First');
  });

  it('header names are matched exactly (no trimming or case folding)', () => {
    const text = HEADER.replace('title', 'Title') + '\n' + row();
    expect(parseOpenreadsCsv(bytes(text)).books).toEqual([]);
  });
});

describe('parseOpenreadsCsv: whole-file results', () => {
  it('empty file, header only, and blank lines import nothing without error', () => {
    for (const text of ['', HEADER, HEADER + '\r\n', '\r\n\r\n', '﻿']) {
      expect(parseOpenreadsCsv(bytes(text))).toEqual({ books: [], skipped: [] });
    }
  });

  it('a last line without a line break imports', () => {
    expect(parseOpenreadsCsv(bytes(HEADER + '\n' + row())).books).toHaveLength(1);
  });

  it('invalid UTF-8 refuses the whole file with a CsvImportError', () => {
    const bad = new Uint8Array([...bytes(csvOf(row())), 0xff, 0xfe]);
    expect(() => parseOpenreadsCsv(bad)).toThrow(CsvImportError);
    expect(() => parseOpenreadsCsv(new Uint8Array([0xc3, 0x28]))).toThrow(/UTF-8/);
    expect(() => decodeCsvBytes(new Uint8Array([0xe2, 0x82]))).toThrow(CsvImportError);
  });

  it('decodeCsvBytes keeps a BOM in the string, like utf8.decode', () => {
    expect(decodeCsvBytes(new Uint8Array([0xef, 0xbb, 0xbf, 0x61]))).toBe('\u{feff}a');
  });
});

describe('importOpenreadsCsv', () => {
  it('inserts every parsed book (deleted ones too) with one books event', async () => {
    const lib = await memoryLibrary();
    const repo = new Repository(lib);
    const events: string[] = [];
    lib.events.subscribe((e) => events.push(e.kind));

    const result = await importOpenreadsCsv(repo, fixture('openreads-full.csv'), { clock });
    expect(result.skipped).toEqual([]);
    expect(result.ids).toHaveLength(6);
    expect(events).toEqual(['books']);

    const stored = await repo.getAllBooks();
    const parsed = parseOpenreadsCsv(fixture('openreads-full.csv'), { clock }).books;
    // The database layer sorts readings on read (Book.fromJSON, like Dart), so compare them as sets.
    const norm = (b: Book) => {
      const p = plain(b);
      return { ...p, id: null, readings: [...p.readings].sort() };
    };
    expect(stored.map(norm)).toEqual(parsed.map(norm));
    expect(stored.map((b) => b.id)).toEqual(result.ids);
    expect((await repo.getDeletedBooks()).map((b) => b.title)).toEqual(['Half a Garden']);
  });

  it('an invalid file writes nothing and emits no event', async () => {
    const lib = await memoryLibrary();
    const repo = new Repository(lib);
    const events: string[] = [];
    lib.events.subscribe((e) => events.push(e.kind));
    await expect(importOpenreadsCsv(repo, new Uint8Array([0xff]))).rejects.toThrow(CsvImportError);
    expect(await repo.getAllBooks()).toEqual([]);
    expect(events).toEqual([]);
  });

  it('skipped rows are reported while the rest are inserted', async () => {
    const lib = await memoryLibrary();
    const repo = new Repository(lib);
    const text = csvOf(row({ title: 'Good' }), 'bad,row');
    const { ids, skipped } = await importOpenreadsCsv(repo, bytes(text), { clock });
    expect(ids).toHaveLength(1);
    expect(skipped).toHaveLength(1);
    expect((await repo.getAllBooks()).map((b) => b.title)).toEqual(['Good']);
  });
});
