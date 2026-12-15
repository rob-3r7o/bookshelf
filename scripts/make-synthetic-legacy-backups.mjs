// Writes synthetic Android legacy backups (invented data) read by backup_import.dart:
//   tests/fixtures/Openreads-4-synthetic.backup  (v4: covers embedded in books.backup)
//   tests/fixtures/openreads_3_synthetic.backup (v3: SQLite books.sql + years.sql)
// Deterministic output: same bytes every run.
// Usage: node scripts/make-synthetic-legacy-backups.mjs
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import console from 'node:console';
import { fileURLToPath } from 'node:url';
import sqlite3InitModule from '@sqlite.org/sqlite-wasm';
import { strToU8, zipSync } from 'fflate';

const FIXTURES = resolve(dirname(fileURLToPath(import.meta.url)), '../tests/fixtures');
const mtime = new Date(
  2026,
  11,
  15,
  10,
  0,
  0,
); /* local: zip stores local DOS time, so this is TZ-independent */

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

// v3: Openreads 1.x SQLite files. Column names from book_from_backup_v3.dart /
// year_from_backup_v3.dart; dates are epoch-millisecond strings, tags a JSON list, the cover a BLOB.
const sqlite3 = await sqlite3InitModule();
function sqliteFile(create, table, rows) {
  const db = new sqlite3.oo1.DB(':memory:', 'c');
  try {
    db.exec(create);
    for (const row of rows) {
      const cols = Object.keys(row);
      db.exec({
        sql: `INSERT INTO ${table} (${cols.join(', ')}) VALUES (${cols.map(() => '?').join(', ')})`,
        bind: Object.values(row),
      });
    }
    return sqlite3.capi.sqlite3_js_db_export(db.pointer);
  } finally {
    db.close();
  }
}
const v3Books = [
  {
    id: 1,
    item_bookTitle: 'A House of Small Lamps',
    item_bookAuthor: 'Rhea Oldcastle',
    item_bookStatus: 'finished',
    item_bookRating: 4.5,
    item_bookIsFav: 1,
    item_bookIsDeleted: 0,
    item_bookStartDate: String(Date.UTC(2020, 0, 3, 9)),
    item_bookFinishDate: String(Date.UTC(2020, 0, 19, 21)),
    item_bookNumberOfPages: 212,
    item_bookPublisher: 'Paper Moth',
    item_bookPublishYear: 2017,
    item_bookISBN13: '9780000000302',
    item_bookISBN10: null,
    item_bookOLID: null,
    item_bookTags: '["novel","winter"]',
    item_bookNotes: 'Lovely.',
    item_bookCoverImg: new Uint8Array(cover(3)),
  },
  {
    id: 2,
    item_bookTitle: 'Field Notes on Moss',
    item_bookAuthor: 'Ken Ashdown',
    item_bookStatus: 'in_progress',
    item_bookRating: null,
    item_bookIsFav: 0,
    item_bookIsDeleted: 0,
    item_bookStartDate: String(Date.UTC(2020, 5, 1, 8)),
    item_bookFinishDate: 'none',
    item_bookTags: 'null',
    item_bookISBN10: '0000000310',
    item_bookCoverImg: null,
  },
  {
    id: 3,
    item_bookTitle: 'The Unread Shelf',
    item_bookAuthor: 'Mia Tolvanen',
    item_bookStatus: 'to_read',
    item_bookStartDate: 'null',
    item_bookFinishDate: null,
  },
  {
    id: 4,
    item_bookTitle: 'Halfway There',
    item_bookAuthor: 'Ozan Keller',
    item_bookStatus: 'not_finished',
    item_bookRating: 2.25,
    item_bookIsDeleted: 1,
    item_bookCoverImg: new Uint8Array(cover(4)),
  },
];
const v3Years = [
  { id: 1, item_year: '2020', item_challenge_books: 24, item_challenge_pages: 6000 },
  { id: 2, item_year: '2021', item_challenge_books: 30, item_challenge_pages: null },
];
const BOOK_TABLE =
  'CREATE TABLE Book (id INTEGER PRIMARY KEY, item_bookTitle TEXT, item_bookAuthor TEXT, ' +
  'item_bookStatus TEXT, item_bookRating REAL, item_bookIsFav INTEGER, item_bookIsDeleted INTEGER, ' +
  'item_bookStartDate TEXT, item_bookFinishDate TEXT, item_bookNumberOfPages INTEGER, ' +
  'item_bookPublisher TEXT, item_bookPublishYear INTEGER, item_bookISBN13 TEXT, ' +
  'item_bookISBN10 TEXT, item_bookOLID TEXT, item_bookTags TEXT, item_bookNotes TEXT, ' +
  'item_bookCoverImg BLOB)';
const YEAR_TABLE =
  'CREATE TABLE Year (id INTEGER PRIMARY KEY, item_year TEXT, item_challenge_books INTEGER, ' +
  'item_challenge_pages INTEGER)';
const v3 = zipSync({
  'books.sql': [sqliteFile(BOOK_TABLE, 'Book', v3Books), { mtime }],
  'years.sql': [sqliteFile(YEAR_TABLE, 'Year', v3Years), { mtime }],
});
writeFileSync(resolve(FIXTURES, 'openreads_3_synthetic.backup'), v3);
console.log(`wrote openreads_3_synthetic.backup: ${v3Books.length} books`);
