// Writes synthetic Android legacy backups (invented data) read by backup_import.dart:
//   tests/fixtures/Openreads-4-synthetic.backup  (v4: covers embedded in books.backup)
// v3 is added by P1-2b. Deterministic output: same bytes every run.
// Usage: node scripts/make-synthetic-legacy-backups.mjs
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import console from 'node:console';
import { fileURLToPath } from 'node:url';
import { strToU8, zipSync } from 'fflate';

const FIXTURES = resolve(dirname(fileURLToPath(import.meta.url)), '../tests/fixtures');
const mtime = new Date('2026-12-15T10:00:00Z');

// A JPEG-shaped byte list (SOI, COM with the id, EOI): v4 stored covers as JSON int lists.
const cover = (id) => [0xff, 0xd8, 0xff, 0xfe, 0x00, 0x04, id & 0xff, 0x2a, 0xff, 0xd9];

// Keys as in Openreads 2.x Book.toJSON plus `cover`; older rows use start_date/finish_date
// instead of readings (Book._parseReadingsFromJson handles both).
const books = [
  {
    id: 1,
    title: 'The Clockmaker of Vey',
    subtitle: null,
    author: 'Ilse Marrow',
    description: 'A quiet town, a broken tower clock.',
    status: 0,
    rating: 40,
    favourite: 1,
    deleted: 0,
    pages: 280,
    publisher: 'Lantern Row',
    publication_year: 2014,
    isbn: '9780000000101',
    olid: null,
    tags: 'fiction|||||clocks',
    my_review: null,
    notes: null,
    blur_hash: null,
    has_cover: 1,
    book_type: 'paperback',
    readings: '2022-03-01T00:00:00.000|2022-03-20T00:00:00.000|',
    date_added: '2022-03-01T09:00:00.000',
    date_modified: '2022-03-20T21:00:00.000',
    cover: cover(1),
  },
  {
    id: 2,
    title: 'Salt Roads',
    author: 'Tomasz Brenn',
    status: 1,
    favourite: 0,
    deleted: 0,
    has_cover: 0,
    book_type: 'ebook',
    start_date: '2023-01-05T00:00:00.000',
    finish_date: null,
    date_added: '2023-01-05T08:00:00.000',
    date_modified: '2023-01-05T08:00:00.000',
    cover: null,
  },
  {
    id: 5,
    title: 'Ninety Winters',
    author: 'Aud Kvale',
    status: 0,
    rating: 35,
    favourite: 0,
    deleted: 1,
    has_cover: 1,
    book_type: 'hardcover',
    start_date: '2019-11-01T00:00:00.000',
    finish_date: '2019-12-24T00:00:00.000',
    date_added: '2019-11-01T10:00:00.000',
    date_modified: '2020-01-02T10:00:00.000',
    cover: cover(5),
  },
  {
    // No id: Dart inserts it with the next autoincrement value.
    title: 'Untitled Notebook',
    author: 'Unknown',
    status: 2,
    favourite: 0,
    deleted: 0,
    has_cover: 0,
    book_type: 'paperback',
    readings: '',
    date_added: '2024-06-01T12:00:00.000',
    date_modified: '2024-06-01T12:00:00.000',
    cover: cover(99),
  },
];

const challenges = [{ year: 2022, books: 20, pages: null }];

mkdirSync(FIXTURES, { recursive: true });
const v4 = zipSync({
  'books.backup': [strToU8(books.map((b) => JSON.stringify(b)).join('@@@@@')), { mtime }],
  'challenges.backup': [strToU8(challenges.map((c) => JSON.stringify(c)).join('|||||')), { mtime }],
});
writeFileSync(resolve(FIXTURES, 'Openreads-4-synthetic.backup'), v4);
console.log(`wrote Openreads-4-synthetic.backup: ${books.length} books`);
