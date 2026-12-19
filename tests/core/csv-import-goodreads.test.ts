import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { BookFormat, BookStatus } from '../../src/core/constants/enums/enums';
import { CsvImportError } from '../../src/core/helpers/backup/csv-import-common';
import {
  decodeGoodreadsCsv,
  defaultNotFinishedShelf,
  goodreadsNotFinishedShelfPropositions,
  importGoodreadsCsv,
  parseGoodreadsCsv,
} from '../../src/core/helpers/backup/csv-import-goodreads';
import type { Book } from '../../src/model/book';
import { Repository } from '../../src/resources/repository';
import { memoryLibrary } from '../helpers/library';

const fixture = new Uint8Array(
  readFileSync(new URL('../fixtures/csv/goodreads-synthetic.csv', import.meta.url)),
);
const bytes = (s: string) => new TextEncoder().encode(s);

const NOW = new Date(2026, 2, 4, 5, 6, 7, 89).getTime();
const NOW_ISO = '2026-03-04T05:06:07.089';
const clock = () => NOW;

const COLUMNS = [
  'Book Id',
  'Title',
  'Author',
  'Author l-f',
  'Additional Authors',
  'ISBN',
  'ISBN13',
  'My Rating',
  'Average Rating',
  'Publisher',
  'Binding',
  'Number of Pages',
  'Year Published',
  'Original Publication Year',
  'Date Read',
  'Date Added',
  'Bookshelves',
  'Bookshelves with positions',
  'Exclusive Shelf',
  'My Review',
  'Spoiler',
  'Private Notes',
  'Read Count',
  'Owned Copies',
];
const csvQuote = (f: string) => `"${f.replaceAll('"', '""')}"`;
/** A file with the given columns (default: all) and rows; unspecified cells are ''. */
function file(rows: Record<string, string>[], columns: string[] = COLUMNS): Uint8Array {
  const lines = [columns.map(csvQuote).join(',')];
  for (const r of rows) lines.push(columns.map((c) => csvQuote(r[c] ?? '')).join(','));
  return bytes(lines.join('\r\n') + '\r\n');
}
const base = { Title: 'T', Author: 'A', 'Exclusive Shelf': 'read' };
const only = (over: Record<string, string>, clk = clock) =>
  parseGoodreadsCsv(file([{ ...base, ...over }]), { clock: clk });

function plain(b: Book) {
  return {
    title: b.title,
    subtitle: b.subtitle,
    author: b.author,
    isbn: b.isbn,
    publisher: b.publisher,
    rating: b.rating,
    pages: b.pages,
    publicationYear: b.publicationYear,
    myReview: b.myReview,
    status: b.status,
    tags: b.tags,
    bookFormat: b.bookFormat,
    readings: b.readings.map((r) => [
      r.startDate?.toIso8601String() ?? null,
      r.finishDate?.toIso8601String() ?? null,
    ]),
    dateAdded: b.dateAdded.toIso8601String(),
    dateModified: b.dateModified.toIso8601String(),
    favourite: b.favourite,
    deleted: b.deleted,
    description: b.description,
    olid: b.olid,
    notes: b.notes,
  };
}

describe('parseGoodreadsCsv: synthetic export', () => {
  const result = parseGoodreadsCsv(fixture, { clock });

  it('imports every row; "abandoned" is the single custom shelf and is used automatically', () => {
    expect(result.skipped).toEqual([]);
    expect(result.books.map((b) => b.title)).toEqual([
      'The Salt Orchard',
      'Kites Over Quarry Hill',
      'A Field Guide to Small Hours',
      'The Long Quiet',
      'Odd, Unquoted "Binding" Tales',
    ]);
    expect(result.propositions).toEqual(['abandoned']);
    expect(result.notFinishedShelf).toBe('abandoned');
  });

  it('1: authors joined, ISBN13 preferred and cleaned, review kept raw, shelves minus read', () => {
    expect(plain(result.books[0]!)).toEqual({
      title: 'The Salt Orchard',
      subtitle: null,
      author: 'Imogen Farrow, Teodor Brandt',
      isbn: '9780300259360',
      publisher: 'Harbour Lane Press',
      rating: 40,
      pages: 336,
      publicationYear: 2021,
      myReview: 'Lovely, slow,<br/>kept as written & unclean.',
      status: BookStatus.read,
      tags: 'favourites|||||sea',
      bookFormat: BookFormat.hardcover,
      readings: [[null, '2021-04-06T00:00:00.000']],
      dateAdded: '2021-01-15T00:00:00.000',
      dateModified: NOW_ISO,
      favourite: false,
      deleted: false,
      description: null,
      olid: null,
      notes: null,
    });
  });

  it('2: currently-reading, empty ISBNs, rating 0, rolled-over date added, no tags', () => {
    expect(plain(result.books[1]!)).toMatchObject({
      author: 'Nadia Okafor-Smythe',
      isbn: null,
      publisher: null,
      rating: null,
      pages: null,
      publicationYear: null,
      myReview: null,
      status: BookStatus.inProgress,
      tags: null,
      bookFormat: BookFormat.ebook,
      readings: [],
      dateAdded: '2023-02-09T00:00:00.000', // DateTime(2022, 13, 40) rolls over
    });
  });

  it('3: to-read, only the 10-digit ISBN, 3.75 stars, audiobook', () => {
    expect(plain(result.books[2]!)).toMatchObject({
      isbn: '0306406152',
      rating: 40,
      status: BookStatus.forLater,
      tags: null,
      bookFormat: BookFormat.audiobook,
      pages: 212,
      publicationYear: 1998,
      dateAdded: '2020-02-29T00:00:00.000',
    });
  });

  it('4: the not-finished shelf becomes unfinished and is removed from the tags', () => {
    expect(plain(result.books[3]!)).toMatchObject({
      isbn: '9780000000125',
      rating: 25,
      status: BookStatus.unfinished,
      tags: 'dnf-2023',
      bookFormat: BookFormat.paperback,
      readings: [[null, '2023-09-30T00:00:00.000']],
    });
  });

  it('5: only the first "read" is removed from the shelves; quotes in titles; unknown binding', () => {
    expect(plain(result.books[4]!)).toMatchObject({
      title: 'Odd, Unquoted "Binding" Tales',
      publisher: 'Press, Ltd.',
      rating: 45, // 4.4 * 2 = 8.8 -> 9
      status: BookStatus.read,
      tags: 'read|||||shelf-a|||||shelf-a', // List.remove drops one element per name
      bookFormat: BookFormat.paperback,
    });
  });
});

describe('not-finished shelf', () => {
  const shelves = (...s: string[]) =>
    file(
      s.map((shelf, i) => ({
        ...base,
        Title: `B${i}`,
        'Exclusive Shelf': shelf,
        Bookshelves: shelf,
      })),
    );
  const statuses = (r: { books: Book[] }) => r.books.map((b) => b.status);

  it('propositions: custom Exclusive Shelf values in first-seen order, defaults excluded', () => {
    const csv = decodeGoodreadsCsv(
      shelves('read', 'paused', 'to-read', 'abandoned', 'paused', 'currently-reading', 'Read'),
    );
    expect(goodreadsNotFinishedShelfPropositions(csv)).toEqual(['paused', 'abandoned', 'Read']);
    expect(goodreadsNotFinishedShelfPropositions(decodeGoodreadsCsv(shelves('read')))).toEqual([]);
  });

  it('default: only a single "abandoned" or "did-not-finish"', () => {
    expect(defaultNotFinishedShelf(['abandoned'])).toBe('abandoned');
    expect(defaultNotFinishedShelf(['did-not-finish'])).toBe('did-not-finish');
    expect(defaultNotFinishedShelf(['dnf'])).toBeNull();
    expect(defaultNotFinishedShelf(['abandoned', 'did-not-finish'])).toBeNull();
    expect(defaultNotFinishedShelf([])).toBeNull();
  });

  it('a single default proposition is used without asking; the option does not override it', () => {
    const input = shelves('read', 'did-not-finish');
    const auto = parseGoodreadsCsv(input);
    expect(auto.notFinishedShelf).toBe('did-not-finish');
    expect(statuses(auto)).toEqual([BookStatus.read, BookStatus.unfinished]);
    const overridden = parseGoodreadsCsv(input, { notFinishedShelf: 'read' });
    expect(overridden.notFinishedShelf).toBe('did-not-finish');
    expect(statuses(overridden)).toEqual([BookStatus.read, BookStatus.unfinished]);
  });

  it('several or unusual propositions need the option; without it nothing is unfinished', () => {
    const input = shelves('read', 'paused', 'dnf');
    const none = parseGoodreadsCsv(input);
    expect(none.propositions).toEqual(['paused', 'dnf']);
    expect(none.notFinishedShelf).toBeNull();
    expect(statuses(none)).toEqual([BookStatus.read, BookStatus.read, BookStatus.read]);

    const dnf = parseGoodreadsCsv(input, { notFinishedShelf: 'dnf' });
    expect(statuses(dnf)).toEqual([BookStatus.read, BookStatus.read, BookStatus.unfinished]);
    expect(dnf.books[2]!.tags).toBeNull(); // 'dnf' removed from the shelves
    expect(dnf.books[1]!.tags).toBe('paused');

    expect(parseGoodreadsCsv(input, { notFinishedShelf: null }).notFinishedShelf).toBeNull();
  });

  it('an option that is not one of the propositions is ignored (the dialog offers no other)', () => {
    const input = shelves('read', 'paused', 'dnf');
    for (const bogus of ['read', 'to-read', 'currently-reading', 'nonsense', '']) {
      const r = parseGoodreadsCsv(input, { notFinishedShelf: bogus });
      expect(r.notFinishedShelf).toBeNull();
      expect(statuses(r)).toEqual([BookStatus.read, BookStatus.read, BookStatus.read]);
    }
  });

  it('currently-reading and to-read win over the not-finished shelf', () => {
    const r = parseGoodreadsCsv(shelves('currently-reading', 'to-read', 'dnf', 'paused'), {
      notFinishedShelf: 'dnf',
    });
    expect(statuses(r)).toEqual([
      BookStatus.inProgress,
      BookStatus.forLater,
      BookStatus.unfinished,
      BookStatus.read,
    ]);
  });
});

describe('field rules', () => {
  it('ISBN: ISBN13 over ISBN, quotes and equals signs stripped everywhere', () => {
    const isbn = (a: string, b: string) => only({ ISBN: a, ISBN13: b }).books[0]!.isbn;
    expect(isbn('="0300259360"', '="9780300259360"')).toBe('9780300259360');
    expect(isbn('="0300259360"', '=""')).toBe('0300259360');
    expect(isbn('', '')).toBeNull();
    expect(isbn('=""', '=""')).toBeNull();
    expect(isbn('0300259360', '')).toBe('0300259360');
    expect(isbn('', '97803="0025"9360')).toBe('9780300259360');
    expect(isbn('="007"', '')).toBe('007'); // leading zeros survive: fields are strings
  });

  it('author: additional authors are appended with ", "', () => {
    expect(only({ Author: 'A', 'Additional Authors': '' }).books[0]!.author).toBe('A');
    expect(only({ Author: 'A', 'Additional Authors': 'B, C' }).books[0]!.author).toBe('A, B, C');
    expect(only({ Author: '', 'Additional Authors': 'B' }).books[0]!.author).toBe(', B');
  });

  it('rating: 0 and empty are null; others (x * 2).round() * 5', () => {
    const rating = (v: string) => only({ 'My Rating': v }).books[0]!.rating;
    expect(rating('0')).toBeNull();
    expect(rating('0.0')).toBeNull();
    expect(rating('')).toBeNull();
    expect(rating('x')).toBeNull();
    expect(rating('5')).toBe(50);
    expect(rating('3.75')).toBe(40);
    expect(rating('3.74')).toBe(35);
    expect(rating('0.25')).toBe(5);
    expect(rating('-0.25')).toBe(-5);
    expect(rating(' 4 ')).toBe(40);
  });

  it('pages and year use int.parse: invalid text skips the row, hex is accepted', () => {
    expect(only({ 'Number of Pages': '336' }).books[0]!.pages).toBe(336);
    expect(only({ 'Number of Pages': '0x10' }).books[0]!.pages).toBe(16);
    expect(only({ 'Number of Pages': '' }).books[0]!.pages).toBeNull();
    for (const col of ['Number of Pages', 'Year Published']) {
      for (const bad of ['3.5', 'abc', ' 12', '12 ', '1,000']) {
        const r = only({ [col]: bad });
        expect(r.books, `${col}=${bad}`).toEqual([]);
        expect(r.skipped).toHaveLength(1);
      }
    }
  });

  it('integers beyond 2^53 - 1 make int.parse fail: the row is skipped, nothing is rounded', () => {
    expect(only({ 'Number of Pages': '9007199254740991' }).books[0]!.pages).toBe(9007199254740991);
    for (const col of ['Number of Pages', 'Year Published']) {
      for (const v of ['9007199254740992', '9007199254740993', '-9007199254740992']) {
        const r = only({ [col]: v });
        expect(r.books, `${col}=${v}`).toEqual([]);
        expect(r.skipped).toHaveLength(1);
      }
    }
    expect(only({ 'Date Read': '9007199254740993/01/01' }).skipped).toHaveLength(1);
  });

  it('empty publisher and review are null, others kept as they are (no trimming, no HTML cleanup)', () => {
    const b = only({ Publisher: ' P ', 'My Review': '<b>x</b>\nline' }).books[0]!;
    expect(b.publisher).toBe(' P ');
    expect(b.myReview).toBe('<b>x</b>\nline');
    expect(only({}).books[0]!.publisher).toBeNull();
    expect(only({}).books[0]!.myReview).toBeNull();
  });

  it('binding mapping', () => {
    const format = (v: string) => only({ Binding: v }).books[0]!.bookFormat;
    for (const v of ['Audible Audio', 'Audio Cassette', 'Audio CD', 'Audiobook']) {
      expect(format(v)).toBe(BookFormat.audiobook);
    }
    for (const v of ['Kindle Edition', 'Nook', 'ebook']) expect(format(v)).toBe(BookFormat.ebook);
    for (const v of ['Hardcover', 'Board Book']) expect(format(v)).toBe(BookFormat.hardcover);
    for (const v of [
      'Mass Market Paperback',
      'Paperback',
      'Chapbook',
      '',
      'Spiral Bound',
      'hardcover',
      'Ebook',
    ]) {
      expect(format(v)).toBe(BookFormat.paperback);
    }
  });

  it('tags: trimmed shelves, one "read", "currently-reading" and "to-read" removed, rest kept', () => {
    const tags = (v: string) => only({ Bookshelves: v }).books[0]!.tags;
    expect(tags('')).toBeNull();
    expect(tags('read')).toBeNull();
    expect(tags('read, to-read, currently-reading')).toBeNull();
    expect(tags(' a ,b')).toBe('a|||||b');
    expect(tags('a,,b')).toBe('a|||||' + '|||||b'); // empty entries are kept, as in Dart
    expect(tags('read,read')).toBe('read');
    expect(tags('x, read, y, read')).toBe('x|||||y|||||read');
  });

  it('Date Read: one finish date, rolling over; other shapes are ignored', () => {
    const reading = (v: string) =>
      only({ 'Date Read': v }).books[0]!.readings.map((r) => [
        r.startDate,
        r.finishDate?.toIso8601String(),
      ]);
    expect(reading('2021/04/06')).toEqual([[null, '2021-04-06T00:00:00.000']]);
    expect(reading('2021/02/30')).toEqual([[null, '2021-03-02T00:00:00.000']]);
    expect(reading('2021/00/00')).toEqual([[null, '2020-11-30T00:00:00.000']]);
    expect(reading('')).toEqual([]);
    expect(reading('2021-04-06')).toEqual([]);
    expect(reading('2021/04')).toEqual([]);
    expect(reading('2021/04/06/07')).toEqual([]);
  });

  it('Date Read with non-integer parts skips the row (int.parse throws)', () => {
    for (const bad of ['a/b/c', '2021/04/x', '2021/ 4/06', '2021/4.5/06']) {
      const r = only({ 'Date Read': bad });
      expect(r.books, bad).toEqual([]);
      expect(r.skipped).toHaveLength(1);
    }
  });

  it('Date Added: slashes date, else the injected clock; dateModified is always the clock', () => {
    const added = (v: string) => plain(only({ 'Date Added': v }).books[0]!);
    expect(added('2021/01/15').dateAdded).toBe('2021-01-15T00:00:00.000');
    expect(added('2021/01/15').dateModified).toBe(NOW_ISO);
    expect(added('').dateAdded).toBe(NOW_ISO);
    expect(added('2021-01-15').dateAdded).toBe(NOW_ISO);
    expect(added('2022/13/40').dateAdded).toBe('2023-02-09T00:00:00.000');
    expect(only({ 'Date Added': 'x/y/z' }).skipped).toHaveLength(1);
  });

  it('unused fields stay at their defaults', () => {
    const b = plain(only({ 'Private Notes': 'secret', 'Read Count': '3' }).books[0]!);
    expect(b).toMatchObject({ notes: null, subtitle: null, description: null, olid: null });
  });
});

describe('fatal vs per-row', () => {
  it('FATAL: invalid UTF-8', () => {
    const bad = new Uint8Array([...file([base]), 0xff]);
    expect(() => parseGoodreadsCsv(bad)).toThrow(CsvImportError);
    expect(() => parseGoodreadsCsv(bad)).toThrow(/UTF-8/);
  });

  it('FATAL: an empty file (Dart: csv[0] on an empty list)', () => {
    for (const text of ['', '\r\n', ',,,\n']) {
      expect(() => parseGoodreadsCsv(bytes(text)), JSON.stringify(text)).toThrow(CsvImportError);
    }
  });

  it('a header-only file imports nothing, even without an Exclusive Shelf column', () => {
    expect(parseGoodreadsCsv(file([])).books).toEqual([]);
    const noShelf = bytes('Title,Author\r\n');
    expect(parseGoodreadsCsv(noShelf)).toMatchObject({ books: [], skipped: [] });
  });

  it("FATAL: data rows but no 'Exclusive Shelf' header (the pre-scan is outside the row try)", () => {
    const columns = COLUMNS.filter((c) => c !== 'Exclusive Shelf');
    const input = file([{ Title: 'T', Author: 'A' }], columns);
    expect(() => parseGoodreadsCsv(input)).toThrow(CsvImportError);
    expect(() => parseGoodreadsCsv(input)).toThrow(/Exclusive Shelf/);
    expect(() => goodreadsNotFinishedShelfPropositions(decodeGoodreadsCsv(input))).toThrow(
      CsvImportError,
    );
  });

  it("FATAL: a data row too short for the 'Exclusive Shelf' cell, wherever it is in the file", () => {
    const ok = file([base]);
    const shortRow = 'Book,Title';
    const text = new TextDecoder().decode(ok);
    expect(() => parseGoodreadsCsv(bytes(`${text}${shortRow}\r\n`))).toThrow(/Row 2/);
    const [header, row1] = text.trim().split('\r\n') as [string, string];
    expect(() => parseGoodreadsCsv(bytes([header, shortRow, row1].join('\r\n')))).toThrow(
      CsvImportError,
    );
  });

  it('PER ROW: a row long enough for the shelf but short for another column is skipped', () => {
    // Exclusive Shelf is the 19th column; this row has 19 cells but misses 5 later ones.
    const header = COLUMNS.map(csvQuote).join(',');
    const cells = COLUMNS.map((c) => (c === 'Exclusive Shelf' ? 'read' : ''));
    const partial = cells.slice(0, 19).map(csvQuote).join(',');
    const complete = file([{ ...base, Title: 'Good' }]);
    const r = parseGoodreadsCsv(
      bytes(
        `${header}\r\n${partial}\r\n${new TextDecoder().decode(complete).split('\r\n')[1]}\r\n`,
      ),
    );
    expect(r.books.map((b) => b.title)).toEqual(['Good']);
    expect(r.skipped).toHaveLength(1);
    expect(r.skipped[0]!.row).toBe(1);
    expect(r.skipped[0]!.reason).toMatch(/My Review/);
  });

  it.each(COLUMNS.filter((c) => !['Exclusive Shelf'].includes(c)))(
    'a header without %s skips rows only if the parser reads that column',
    (missing) => {
      const columns = COLUMNS.filter((c) => c !== missing);
      const r = parseGoodreadsCsv(file([base], columns));
      const read = [
        'Title',
        'Author',
        'Additional Authors',
        'ISBN',
        'ISBN13',
        'Publisher',
        'My Rating',
        'Number of Pages',
        'Year Published',
        'My Review',
        'Bookshelves',
        'Date Read',
        'Date Added',
        'Binding',
      ];
      if (read.includes(missing)) {
        expect(r.books).toEqual([]);
        expect(r.skipped).toHaveLength(1);
        expect(r.skipped[0]!.reason).toContain(missing);
      } else {
        expect(r.books).toHaveLength(1);
        expect(r.skipped).toEqual([]);
      }
    },
  );

  it('PER ROW: NaN / Infinity ratings throw in Dart (round()): row skipped', () => {
    for (const v of ['NaN', 'Infinity', '-Infinity']) {
      expect(only({ 'My Rating': v }).skipped).toHaveLength(1);
    }
  });

  it('skipped rows keep their position; the others still import', () => {
    const r = parseGoodreadsCsv(
      file([
        { ...base, Title: 'one' },
        { ...base, Title: 'two', 'Number of Pages': 'many' },
        { ...base, Title: 'three' },
      ]),
    );
    expect(r.books.map((b) => b.title)).toEqual(['one', 'three']);
    expect(r.skipped.map((s) => s.row)).toEqual([2]);
  });

  it('a BOM at the start of the file is ignored', () => {
    const withBom = new Uint8Array([0xef, 0xbb, 0xbf, ...file([base])]);
    expect(parseGoodreadsCsv(withBom).books).toHaveLength(1);
  });
});

describe('importGoodreadsCsv', () => {
  it('inserts the books with one event and reports the shelf used', async () => {
    const lib = await memoryLibrary();
    const repo = new Repository(lib);
    const events: string[] = [];
    lib.events.subscribe((e) => events.push(e.kind));
    const result = await importGoodreadsCsv(repo, fixture, { clock });
    expect(result.ids).toHaveLength(5);
    expect(result.skipped).toEqual([]);
    expect(result.notFinishedShelf).toBe('abandoned');
    expect(events).toEqual(['books']);
    const stored = await repo.getAllBooks();
    expect(stored.map((b) => b.title)).toContain('The Long Quiet');
    expect(stored.find((b) => b.title === 'The Long Quiet')?.status).toBe(BookStatus.unfinished);
  });

  it('a refused file writes nothing and emits no event', async () => {
    const lib = await memoryLibrary();
    const repo = new Repository(lib);
    const events: string[] = [];
    lib.events.subscribe((e) => events.push(e.kind));
    await expect(importGoodreadsCsv(repo, bytes('Title\r\nx\r\n'))).rejects.toThrow(CsvImportError);
    expect(await repo.getAllBooks()).toEqual([]);
    expect(events).toEqual([]);
  });
});
