// Port of test/core/helpers/backup/csv_import_storygraph_test.dart (Openreads, GPL-2.0), 1:1,
// plus the file-level and per-row boundary tests of the TS port. Registered by
// csv-import-storygraph.test.ts (Node: fallback HTML cleaner) and
// csv-import-storygraph-dom.test.ts (jsdom: DOMParser path).
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { BookFormat, BookStatus } from '../../src/core/constants/enums/enums';
import { CsvImportError } from '../../src/core/helpers/backup/csv-import-common';
import {
  importStoryGraphCsv,
  parseStoryGraphCsv,
  parseStoryGraphCsvText,
} from '../../src/core/helpers/backup/csv-import-storygraph';
import type { Book } from '../../src/model/book';
import { DartDateTime } from '../../src/model/dart-date-time';
import { Repository } from '../../src/resources/repository';
import { memoryLibrary } from '../helpers/library';

function fixtureText(name: string): string {
  return readFileSync(join(import.meta.dirname, '../fixtures/csv', name), 'utf8');
}
function fixtureBytes(name: string): Uint8Array {
  return new Uint8Array(readFileSync(join(import.meta.dirname, '../fixtures/csv', name)));
}
const bytes = (s: string) => new TextEncoder().encode(s);

/** Dart `_parseFixture`: `parseBooks(csvString)!`. */
const parseFixture = (name: string): Book[] => parseStoryGraphCsvText(fixtureText(name)).books;
/** Dart `parseBooks`, returning the books. */
const parseBooks = (text: string, clock?: () => number): Book[] =>
  parseStoryGraphCsvText(text, { clock }).books;

/** Dart `DateTime(y, m, d)` as an ISO string, for comparing with `toIso8601String`. */
const day = (y: number, m: number, d: number) => DartDateTime.local(y, m, d).toIso8601String();
const iso = (d: DartDateTime | null) => d?.toIso8601String() ?? null;

const BOM = String.fromCharCode(0xfeff); // U+FEFF
const NOW = new Date(2026, 2, 4, 5, 6, 7, 89).getTime();

export function registerStoryGraphTests(): void {
  describe('StoryGraph export from 2026', () => {
    const books = parseFixture('storygraph_2026.csv');
    const book = (title: string): Book => {
      const b = books.find((e) => e.title === title);
      if (!b) throw new Error(`no book ${title}`);
      return b;
    };

    it('parses every row', () => {
      expect(books.length).toBe(9);
    });

    it('keeps titles with commas and non-ASCII characters', () => {
      expect(book('Guns, Germs, and Steel').author).toBe('Jared Diamond');
      expect(book('Cien años de soledad').author).toBe('Gabriel García Márquez');
    });

    it('keeps all authors', () => {
      expect(book('Good Omens').author).toBe('Terry Pratchett, Neil Gaiman');
    });

    it('maps statuses', () => {
      expect(book('Dune').status).toBe(BookStatus.read);
      expect(book('Cien años de soledad').status).toBe(BookStatus.inProgress);
      expect(book('Ulysses').status).toBe(BookStatus.unfinished);
      expect(book('Project Hail Mary').status).toBe(BookStatus.forLater);
    });

    it('maps formats', () => {
      expect(book('Dune').bookFormat).toBe(BookFormat.hardcover);
      expect(book('Good Omens').bookFormat).toBe(BookFormat.paperback);
      expect(book('Cien años de soledad').bookFormat).toBe(BookFormat.ebook);
      expect(book('Ulysses').bookFormat).toBe(BookFormat.audiobook);
      expect(book('Advanced Dungeons & Dragons').bookFormat).toBe(BookFormat.paperback);
    });

    it('accepts only ISBNs', () => {
      expect(book('Dune').isbn).toBe('9780450000898');
      expect(book('Good Omens').isbn).toBe('0060853980');
      expect(book('Project Hail Mary').isbn).toBeNull();
      expect(book('The Name of the Wind').isbn).toBeNull();
      expect(book('Advanced Dungeons & Dragons').isbn).toBeNull();
    });

    it('rounds ratings to half stars', () => {
      expect(book('Dune').rating).toBe(45);
      expect(book('Good Omens').rating).toBe(50);
      expect(book('The Name of the Wind').rating).toBe(45);
      expect(book('Pride and Prejudice').rating).toBe(40);
      expect(book('Project Hail Mary').rating).toBeNull();
    });

    it('parses all readings', () => {
      const readings = book('Dune').readings;
      expect(readings.length).toBe(2);
      expect(iso(readings[0]!.startDate)).toBe(day(2025, 1, 10));
      expect(iso(readings[0]!.finishDate)).toBe(day(2025, 2, 10));
      expect(iso(readings[1]!.startDate)).toBe(day(2019, 6, 1));
      expect(iso(readings[1]!.finishDate)).toBe(day(2019, 7, 15));
    });

    it('parses a single date as the finish date', () => {
      const readings = book('Good Omens').readings;
      expect(readings.length).toBe(1);
      expect(readings[0]!.startDate).toBeNull();
      expect(iso(readings[0]!.finishDate)).toBe(day(2024, 3, 20));
    });

    it('parses a reading without a finish date', () => {
      const readings = book('Cien años de soledad').readings;
      expect(readings.length).toBe(1);
      expect(iso(readings[0]!.startDate)).toBe(day(2026, 10, 2));
      expect(readings[0]!.finishDate).toBeNull();
    });

    it('parses a not finished reading', () => {
      const readings = book('Ulysses').readings;
      expect(readings.length).toBe(1);
      expect(iso(readings[0]!.startDate)).toBe(day(2023, 5, 2));
      expect(iso(readings[0]!.finishDate)).toBe(day(2023, 6, 15));
    });

    it('adds no readings without dates', () => {
      expect(book('Advanced Dungeons & Dragons').readings).toEqual([]);
      expect(book('Project Hail Mary').readings).toEqual([]);
    });

    it('parses the date added', () => {
      expect(iso(book('Dune').dateAdded)).toBe(day(2025, 1, 5));
    });

    it('cleans HTML from the review', () => {
      expect(book('Dune').myReview).toBe('Spice & sand.');
      expect(book('Pride and Prejudice').myReview).toBe('Loved it');
      expect(book('Good Omens').myReview).toBeNull();
    });

    it('splits tags', () => {
      expect(book('Dune').tags).toBe('sci-fi|||||classics');
      expect(book('Ulysses').tags).toBe('classics');
      expect(book('Good Omens').tags).toBeNull();
    });
  });

  describe('StoryGraph export from 2024', () => {
    const books = parseFixture('storygraph_2024.csv');
    const book = (title: string): Book => {
      const b = books.find((e) => e.title === title);
      if (!b) throw new Error(`no book ${title}`);
      return b;
    };

    it('parses every row', () => {
      expect(books.length).toBe(2);
    });

    it('parses day first dates', () => {
      expect(iso(book('The Hobbit').dateAdded)).toBe(day(2023, 8, 27));
      expect(iso(book('Project Hail Mary').dateAdded)).toBe(day(2023, 9, 10));
    });

    it('parses the reading', () => {
      const readings = book('The Hobbit').readings;
      expect(readings.length).toBe(1);
      expect(iso(readings[0]!.startDate)).toBe(day(2023, 8, 27));
      expect(iso(readings[0]!.finishDate)).toBe(day(2023, 9, 14));
    });

    it('converts ratings without decimals', () => {
      expect(book('The Hobbit').rating).toBe(50);
      expect(book('Project Hail Mary').rating).toBe(25);
    });

    it('cleans HTML from the review', () => {
      expect(book('The Hobbit').myReview).toBe('Wonderful book.');
    });
  });

  describe('StoryGraph edge cases', () => {
    const header =
      'Title,Authors,Contributors,ISBN/UID,Format,Read Status,' +
      'Date Added,Last Date Read,Dates Read,Read Count,Moods,Pace,' +
      'Character- or Plot-Driven?,Strong Character Development?,' +
      'Loveable Characters?,Diverse Characters?,Flawed Characters?,' +
      'Star Rating,Review,Content Warnings,Content Warning Description,' +
      'Tags,Owned?';

    it('rejects a CSV that is not a StoryGraph export', () => {
      const goodreads =
        'Book Id,Title,Author,My Rating,Exclusive Shelf\n1,Dune,Frank Herbert,5,read';
      // Dart returns null here.
      expect(() => parseBooks(goodreads)).toThrow(CsvImportError);
      expect(() => parseBooks('')).toThrow(CsvImportError);
    });

    it('ignores a BOM added by Excel', () => {
      const books = parseBooks(
        `${BOM}${header}\n` + 'Dune,Frank Herbert,,,,read,2025/01/05,,,1,,,,,,,,,,,,,No',
      );
      expect(books[0]!.title).toBe('Dune');
      expect(books).toHaveLength(1);
    });

    it('skips rows without a title', () => {
      const books = parseBooks(
        `${header}\n` +
          ',,,,,read,2025/01/05,,,1,,,,,,,,,,,,,No\n' +
          'Dune,Frank Herbert,,,,read,2025/01/05,,,1,,,,,,,,,,,,,No\n',
      );
      expect(books).toHaveLength(1);
      expect(books[0]!.title).toBe('Dune');
    });

    it('keeps line breaks in the review', () => {
      const books = parseBooks(
        `${header}\n` +
          'Dune,Frank Herbert,,,,read,2025/01/05,,,1,,,,,,,,,' +
          '"<p>Great start.</p><p>Weak ending.</p>Line one<br>Line two",' +
          ',,,No',
      );
      expect(books[0]!.myReview).toBe('Great start.\nWeak ending.\nLine one\nLine two');
    });

    it('rejects impossible dates instead of rolling them over', () => {
      const books = parseBooks(
        `${header}\n` + 'Dune,Frank Herbert,,,,read,08/27/2023,,2023/02/30,1,' + ',,,,,,,,,,,,No',
        () => NOW,
      );
      expect(books).toHaveLength(1);
      // Dart: dateAdded.year isNot(2025) -- it is "now" (here the injected clock), not a rollover.
      expect(books[0]!.dateAdded.year).not.toBe(2025);
      expect(books[0]!.dateAdded.toIso8601String()).toBe('2026-03-04T05:06:07.089');
      expect(books[0]!.readings).toEqual([]);
    });

    it('uses Last Date Read when Dates Read is empty', () => {
      const books = parseBooks(
        `${header}\n` + 'Dune,Frank Herbert,,,,read,14/09/2023,14/09/2023,,1,' + ',,,,,,,,,,,,No',
      );
      const reading = books[0]!.readings[0]!;
      expect(books[0]!.readings).toHaveLength(1);
      expect(reading.startDate).toBeNull();
      expect(iso(reading.finishDate)).toBe(day(2023, 9, 14));
    });

    // --- additions of the TS port: fatal vs per-row boundaries, clock, HTML ---

    const row = (over: Record<string, string> = {}) =>
      header
        .split(',')
        .map((c) => over[c] ?? '')
        .join(',');

    it('FATAL: header without Title, without Read Status, empty, header-less', () => {
      const noTitle = header.replace('Title,', '');
      const noStatus = header.replace('Read Status,', '');
      for (const text of [
        noTitle,
        noStatus,
        '',
        '\n\n',
        'just,some,text\n1,2,3',
        `${noTitle}\n${row()}`,
      ]) {
        expect(() => parseStoryGraphCsv(bytes(text))).toThrow(CsvImportError);
      }
      // Header names are matched exactly.
      expect(() => parseStoryGraphCsv(bytes(header.replace('Title', 'title')))).toThrow(
        CsvImportError,
      );
    });

    it('header only (no rows) is a valid, empty import', () => {
      expect(parseStoryGraphCsv(bytes(header))).toEqual({ books: [], skipped: [] });
    });

    it('FATAL: invalid UTF-8', () => {
      const bad = new Uint8Array([...bytes(`${header}\n${row({ Title: 'X' })}`), 0xff]);
      expect(() => parseStoryGraphCsv(bad)).toThrow(CsvImportError);
      expect(() => parseStoryGraphCsv(bad)).toThrow(/UTF-8/);
    });

    it('FATAL: a data row too short for the Title column (title is read outside the row try)', () => {
      // Title is not the first column here, so a one-cell row has no Title cell.
      const reordered = 'Authors,Title,Read Status';
      const ok = 'A,Good,read';
      const short = 'only-one-cell';
      expect(parseStoryGraphCsv(bytes(`${reordered}\n${ok}`)).books).toHaveLength(1);
      expect(() => parseStoryGraphCsv(bytes(`${reordered}\n${ok}\n${short}`))).toThrow(
        CsvImportError,
      );
      expect(() => parseStoryGraphCsv(bytes(`${reordered}\n${short}\n${ok}`))).toThrow(/Row 2/);
    });

    it('PER ROW: a row too short for another column is skipped, the rest import', () => {
      // Title and Read Status exist but Authors (index 0 here is Title) -> a later column is missing.
      const h = 'Title,Read Status,Authors';
      const r = parseStoryGraphCsv(bytes(`${h}\nA,read,Someone\nB,read\nC,read,Other`));
      expect(r.books.map((b) => b.title)).toEqual(['A', 'C']);
      expect(r.skipped).toEqual([
        {
          row: 3,
          code: 'missing-value',
          column: 'Authors',
          title: 'B',
          reason: 'Row 3 has no value for "Authors"',
        },
      ]);
    });

    it('PER ROW: NaN / Infinity ratings make Dart round() throw: row skipped', () => {
      for (const rating of ['NaN', 'Infinity', '-Infinity']) {
        const r = parseStoryGraphCsv(
          bytes(`${header}\n${row({ Title: 'X', 'Star Rating': rating })}`),
        );
        expect(r.books).toEqual([]);
        expect(r.skipped).toHaveLength(1);
      }
    });

    it('PER ROW: an out-of-range year throws inside the row (DateTime range): row skipped', () => {
      const r = parseStoryGraphCsv(
        bytes(`${header}\n${row({ Title: 'X', 'Date Added': '99999999999/01/01' })}`),
      );
      expect(r.books).toEqual([]);
      expect(r.skipped).toHaveLength(1);
    });

    it('rows with an empty title (also after HTML cleanup) are reported, unlike Dart', () => {
      const r = parseStoryGraphCsv(
        bytes(
          `${header}\n${row({ Title: '   ' })}\n${row({ Title: '<br><p></p>' })}\n${row({ Title: 'Kept' })}`,
        ),
      );
      expect(r.books.map((b) => b.title)).toEqual(['Kept']);
      expect(r.skipped).toEqual(
        [2, 3].map((n) => ({
          row: n,
          code: 'missing-value',
          column: 'Title',
          reason: `Row ${n} has no value for "Title"`,
        })),
      );
    });

    it('missing optional columns are not errors: everything but title/status is defaulted', () => {
      const r = parseStoryGraphCsv(bytes('Title,Read Status\nOnly,to-read\n'), {
        clock: () => NOW,
      });
      expect(r.skipped).toEqual([]);
      const b = r.books[0]!;
      expect(b).toMatchObject({
        title: 'Only',
        author: '',
        isbn: null,
        rating: null,
        myReview: null,
        status: BookStatus.forLater,
        tags: null,
        bookFormat: BookFormat.paperback,
        readings: [],
        subtitle: null,
        description: null,
        favourite: false,
        deleted: false,
      });
      expect(b.dateAdded.toIso8601String()).toBe('2026-03-04T05:06:07.089');
      expect(b.dateModified.toIso8601String()).toBe('2026-03-04T05:06:07.089');
    });

    it('dateModified is always "now" (injected clock), dateAdded only as a fallback', () => {
      const b = parseStoryGraphCsv(
        bytes(`${header}\n${row({ Title: 'X', 'Date Added': '2020/05/06' })}`),
        { clock: () => NOW },
      ).books[0]!;
      expect(iso(b.dateAdded)).toBe(day(2020, 5, 6));
      expect(iso(b.dateModified)).toBe('2026-03-04T05:06:07.089');
    });

    it('ratings: 0 and empty are null, others round half away from zero to multiples of 5', () => {
      const rating = (v: string) =>
        parseStoryGraphCsv(bytes(`${header}\n${row({ Title: 'X', 'Star Rating': v })}`)).books[0]!
          .rating;
      expect(rating('0')).toBeNull();
      expect(rating('0.0')).toBeNull();
      expect(rating('')).toBeNull();
      expect(rating('abc')).toBeNull();
      expect(rating('3.75')).toBe(40); // 7.5 -> 8
      expect(rating('3.74')).toBe(35); // 7.48 -> 7
      expect(rating('0.25')).toBe(5);
      expect(rating('0.2')).toBe(0);
      expect(rating(' 4 ')).toBe(40);
      expect(rating('-1')).toBe(-10);
    });

    it('ISBN: 10 digits (last may be X) or 13 digits only', () => {
      const isbn = (v: string) =>
        parseStoryGraphCsv(bytes(`${header}\n${row({ Title: 'X', 'ISBN/UID': v })}`)).books[0]!
          .isbn;
      expect(isbn('080442957X')).toBe('080442957X');
      expect(isbn('0804429570')).toBe('0804429570');
      expect(isbn('9780450000898')).toBe('9780450000898');
      expect(isbn('080442957x')).toBeNull();
      expect(isbn('X804429570')).toBeNull();
      expect(isbn('B08FHBV4ZX')).toBeNull();
      expect(isbn('123456789012')).toBeNull();
      expect(isbn('97804500008980')).toBeNull();
      expect(isbn('978-0-450-00089-8')).toBeNull();
    });

    it('dates: year first or day first, impossible values give null, whitespace is trimmed', () => {
      const added = (v: string) =>
        iso(
          parseStoryGraphCsv(bytes(`${header}\n${row({ Title: 'X', 'Date Added': v })}`), {
            clock: () => NOW,
          }).books[0]!.dateAdded,
        );
      const fallback = '2026-03-04T05:06:07.089';
      expect(added('2025/01/05')).toBe(day(2025, 1, 5));
      expect(added('05/01/2025')).toBe(day(2025, 1, 5));
      expect(added(' 2025/01/05 ')).toBe(day(2025, 1, 5));
      expect(added('2024/02/29')).toBe(day(2024, 2, 29));
      expect(added('2023/02/29')).toBe(fallback); // not a leap year
      expect(added('2025/13/01')).toBe(fallback);
      expect(added('2025/00/10')).toBe(fallback);
      expect(added('2025/01/00')).toBe(fallback);
      expect(added('2025/04/31')).toBe(fallback);
      expect(added('08/27/2023')).toBe(fallback); // US date: month 27
      expect(added('2025-01-05')).toBe(fallback);
      expect(added('2025/01')).toBe(fallback);
      expect(added('a/b/c')).toBe(fallback);
      expect(added('2025/ 1/05')).toBe(fallback); // int.tryParse does not trim
      expect(added('25/01/05')).toBe('0005-01-25T00:00:00.000'); // first part not 4 long: day 25, year 5
    });

    it('date parts beyond 2^53 - 1 are unparseable: the date is ignored (fallback to the clock)', () => {
      const added = (v: string) =>
        iso(
          parseStoryGraphCsv(bytes(`${header}\n${row({ Title: 'X', 'Date Added': v })}`), {
            clock: () => NOW,
          }).books[0]!.dateAdded,
        );
      expect(added('2025/01/9007199254740993')).toBe('2026-03-04T05:06:07.089');
      expect(added('2025/9007199254740992/01')).toBe('2026-03-04T05:06:07.089');
    });

    it('readings: several ranges, open ranges, unparseable parts, extra dashes', () => {
      const readings = (v: string, last = '') =>
        parseStoryGraphCsv(
          bytes(
            `${header}\n${row({ Title: 'X', 'Dates Read': `"${v}"`, 'Last Date Read': last })}`,
          ),
        ).books[0]!.readings.map((r) => [iso(r.startDate), iso(r.finishDate)]);
      expect(readings('2025/01/10-2025/02/10, 2019/06/01-2019/07/15')).toEqual([
        [day(2025, 1, 10), day(2025, 2, 10)],
        [day(2019, 6, 1), day(2019, 7, 15)],
      ]);
      expect(readings('2026/10/02-')).toEqual([[day(2026, 10, 2), null]]);
      expect(readings('-2026/10/02')).toEqual([[null, day(2026, 10, 2)]]);
      expect(readings('2024/03/20')).toEqual([[null, day(2024, 3, 20)]]);
      expect(readings('garbage, 2024/03/20')).toEqual([[null, day(2024, 3, 20)]]);
      expect(readings('2024/03/20-2024/03/30-2024/04/02')).toEqual([
        [day(2024, 3, 20), day(2024, 4, 2)],
      ]);
      expect(readings('-')).toEqual([]);
      // Last Date Read is used only when Dates Read is empty.
      expect(readings('', '2020/01/02')).toEqual([[null, day(2020, 1, 2)]]);
      expect(readings('garbage', '2020/01/02')).toEqual([]);
    });

    it('tags: trimmed, empties dropped, joined with |||||', () => {
      const tags = (v: string) =>
        parseStoryGraphCsv(bytes(`${header}\n${row({ Title: 'X', Tags: `"${v}"` })}`)).books[0]!
          .tags;
      expect(tags(' a ,, b ,c')).toBe('a|||||b|||||c');
      expect(tags(' , ')).toBeNull();
      expect(tags('')).toBeNull();
    });

    it('status and format map exactly; anything else is read / paperback', () => {
      const one = (over: Record<string, string>) =>
        parseStoryGraphCsv(bytes(`${header}\n${row({ Title: 'X', ...over })}`)).books[0]!;
      expect(one({ 'Read Status': 'read' }).status).toBe(BookStatus.read);
      expect(one({ 'Read Status': 'Read' }).status).toBe(BookStatus.read);
      expect(one({ 'Read Status': 'paused' }).status).toBe(BookStatus.read);
      expect(one({ Format: 'hardcover' }).bookFormat).toBe(BookFormat.hardcover);
      expect(one({ Format: 'Digital' }).bookFormat).toBe(BookFormat.paperback);
      expect(one({ Format: 'audio' }).bookFormat).toBe(BookFormat.audiobook);
    });

    it('HTML in title, authors and review: tags removed, entities decoded, blocks become lines', () => {
      const b = parseStoryGraphCsv(
        bytes(
          `${header}\n` +
            row({
              Title: '"Tom &amp; Jerry &lt;3"',
              Authors: '"<b>Ann</b> &amp; Bob"',
              Review: '"<div>One</div><div>Two<br/>Three</div><!-- note -->&#33;&#x21;&copy;"',
            }),
        ),
      ).books[0]!;
      expect(b.title).toBe('Tom & Jerry <3');
      expect(b.author).toBe('Ann & Bob');
      expect(b.myReview).toBe('One\nTwo\nThree\n!!©'.trim());
    });

    it('imports into the library through the repository', async () => {
      const lib = await memoryLibrary();
      const repo = new Repository(lib);
      const events: string[] = [];
      lib.events.subscribe((e) => events.push(e.kind));
      const { ids, skipped } = await importStoryGraphCsv(
        repo,
        fixtureBytes('storygraph_2026.csv'),
        {
          clock: () => NOW,
        },
      );
      expect(skipped).toEqual([]);
      expect(ids).toHaveLength(9);
      expect(events).toEqual(['books']);
      const stored = await repo.getAllBooks();
      expect(stored.map((b) => b.title)).toContain('Guns, Germs, and Steel');
      expect(stored.find((b) => b.title === 'Dune')).toMatchObject({
        rating: 45,
        tags: 'sci-fi|||||classics',
        myReview: 'Spice & sand.',
      });
    });

    it('a refused file writes nothing and emits no event', async () => {
      const lib = await memoryLibrary();
      const repo = new Repository(lib);
      const events: string[] = [];
      lib.events.subscribe((e) => events.push(e.kind));
      await expect(importStoryGraphCsv(repo, bytes('a,b\n1,2'))).rejects.toThrow(CsvImportError);
      expect(await repo.getAllBooks()).toEqual([]);
      expect(events).toEqual([]);
    });

    it('the Dart fixtures contain exactly what the port reads (no skipped rows)', () => {
      for (const name of ['storygraph_2024.csv', 'storygraph_2026.csv']) {
        expect(parseStoryGraphCsv(fixtureBytes(name)).skipped).toEqual([]);
      }
    });
  });
}
