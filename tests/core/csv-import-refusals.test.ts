// P5A-9 review: what a CSV import leaves out or refuses, which Dart does not: text a backup cannot
// store, a quote that is never closed, a file without books; and how rows are numbered.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { parseBookwyrmCsv } from '../../src/core/helpers/backup/csv-import-bookwyrm';
import type { CsvParseResult } from '../../src/core/helpers/backup/csv-import-common';
import { parseGoodreadsCsv } from '../../src/core/helpers/backup/csv-import-goodreads';
import { parseOpenreadsCsv } from '../../src/core/helpers/backup/csv-import-openreads';
import { parseStoryGraphCsv } from '../../src/core/helpers/backup/csv-import-storygraph';
import { decodeCsv, decodeCsvRecords, encodeCsv } from '../../src/core/helpers/csv/csv';
import { Repository } from '../../src/resources/repository';
import { memoryLibrary } from '../helpers/library';

const bytes = (text: string) => new TextEncoder().encode(text);
const fixtureRows = (name: string) =>
  decodeCsv(readFileSync(join('tests', 'fixtures', 'csv', name), 'utf8'));

interface Format {
  parse: (file: Uint8Array) => CsvParseResult;
  fixture: string;
  title: string;
  /** Columns whose text goes into a book: a row with `@@@@@` there is left out. */
  refused: readonly string[];
}

const FORMATS: Record<string, Format> = {
  openreads: {
    parse: parseOpenreadsCsv,
    fixture: 'openreads-full.csv',
    title: 'title',
    refused: [
      'title',
      'subtitle',
      'author',
      'description',
      'publisher',
      'isbn',
      'olid',
      'tags',
      'my_review',
      'notes',
    ],
  },
  goodreads: {
    parse: parseGoodreadsCsv,
    fixture: 'goodreads-synthetic.csv',
    title: 'Title',
    refused: ['Title', 'Author', 'Additional Authors', 'Publisher', 'Bookshelves', 'My Review'],
  },
  bookwyrm: {
    parse: parseBookwyrmCsv,
    fixture: 'bookwyrm-synthetic.csv',
    title: 'title',
    refused: ['title', 'author_text', 'openlibrary_key', 'review_content'],
  },
  storygraph: {
    parse: parseStoryGraphCsv,
    fixture: 'storygraph_2026.csv',
    title: 'Title',
    refused: ['Title', 'Authors', 'Review', 'Tags'],
  },
};

describe.each(Object.entries(FORMATS))('%s', (_name, { parse, fixture, title, refused }) => {
  const [header, first, second] = fixtureRows(fixture) as [string[], string[], string[]];

  it('leaves out a row with "@@@@@" wherever it would be stored, and imports the others', async () => {
    const repo = new Repository(await memoryLibrary());
    const found: string[] = [];
    for (const [column, name] of header.entries()) {
      const row = first.map((cell, i) => (i === column ? `${cell}@@@@@` : cell));
      const { books, skipped } = parse(bytes(encodeCsv([header, row, second])));
      // The write would abort on a text the triggers refuse (database/web-migrations.ts).
      await repo.importBooksNotPresent(books);
      if (skipped.some((s) => s.code === 'separator')) {
        found.push(name);
        expect(skipped).toMatchObject([{ row: 2, code: 'separator' }]);
        expect(books.map((b) => b.title)).toEqual([second[header.indexOf(title)]!.trim()]);
      }
    }
    expect(found).toEqual(expect.arrayContaining([...refused]));
  });

  it('refuses a file whose quote is never closed, naming the row where it opened', () => {
    // Header, an empty row and a book; then a quote that swallows the two rows after it.
    const text = `${encodeCsv([header])}\r\n\r\n${encodeCsv([first])}\r\n"never closed\r\nx\r\ny`;
    expect(() => parse(bytes(text))).toThrow(
      expect.objectContaining({ code: 'unclosed-quote', params: [4] }) as Error,
    );
  });

  it('numbers a skipped row as a spreadsheet does, and names it by its title', () => {
    const bad = first.map((cell, i) => (i === header.indexOf(title) ? 'Marked @@@@@' : cell));
    // Header, two empty rows, a quoted newline in the first book, then the row to skip.
    const multiline = second.map((cell, i) => (i === header.indexOf(title) ? 'Two\nlines' : cell));
    const empty = header.map(() => '');
    const text = encodeCsv([header, empty, empty, multiline, bad]);
    expect(parse(bytes(text)).skipped).toMatchObject([{ row: 5, title: 'Marked @@@@@' }]);
  });
});

describe('decodeCsvRecords', () => {
  it.each([
    ['"', 1],
    ['"abc', 1],
    ['a,"', 1],
    ['a,b\n"c\nd\ne,f', 2],
    ['a\n\n"x\r', 3],
    ['"a""', 1],
    ['a,b\r\n', null],
    ['a"', null],
    ['"a"', null],
    ['"a"""', null],
    ['"a",\n', null],
    ['a,""', null],
    ['"a\n"', null],
  ])('%j: the record of a quote that is never closed', (input, open) => {
    expect(decodeCsvRecords(input).openQuote).toBe(open);
  });

  it('numbers the records it keeps, counting the empty ones', () => {
    const { rows, numbers } = decodeCsvRecords('h\r\n\r\n,\r\n"x\ny"\r\nz');
    expect(rows).toEqual([['h'], ['x\ny'], ['z']]);
    expect(numbers).toEqual([1, 4, 5]);
  });
});

describe('Openreads rating with a decimal comma', () => {
  const columns = fixtureRows('openreads-full.csv')[0]!;
  const rating = (delimiter: ',' | ';', value: string) => {
    const cells = columns.map((c) => ({ title: 'T', rating: value })[c] ?? '');
    const quote = (s: string) => (s.includes(delimiter) ? `"${s}"` : s);
    const text = [columns, cells].map((r) => r.map(quote).join(delimiter)).join('\n');
    return parseOpenreadsCsv(bytes(text)).books[0]!.rating;
  };

  it('is read in a ";" file only', () => {
    expect(rating(';', '4,5')).toBe(45);
    expect(rating(';', '4.5')).toBe(45);
    expect(rating(';', '1,234,5')).toBeNull();
    expect(rating(',', '4,5')).toBeNull();
  });
});
