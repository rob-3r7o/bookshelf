// Writes tests/fixtures/openreads-synthetic.backup: an invented library in the exact format of an
// Openreads 2.13 backup (v5). Every title, author and text below is made up.
//
// The JSON is spelled out here in Openreads' own key order (Book.toJSON in lib/model/book.dart),
// independently of Bookshelf's serializer, so the round-trip test compares our export against
// Openreads' format rather than against ourselves. Dart's jsonEncode and JSON.stringify produce
// the same text for these values (no lone surrogates, no U+2028/2029).
//
// Usage: node scripts/make-synthetic-backup.mjs   (deterministic: same bytes every run)
import { Buffer } from 'node:buffer';
import console from 'node:console';
import { writeFileSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { strToU8, zipSync } from 'fflate';

const OUT = resolve(
  dirname(fileURLToPath(import.meta.url)),
  '../tests/fixtures/openreads-synthetic.backup',
);

// 8x12 baseline JPEG; each cover gets a COM segment with its book id so covers differ.
const BASE_JPEG = Buffer.from(
  '/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAA0JCgsKCA0LCgsODg0PEyAVExISEyccHhcgLikxMC4pLSwzOko+MzZGNywtQFdBRkxOUlNSMj5aYVpQYEpRUk//2wBDAQ4ODhMREyYVFSZPNS01T09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT0//wAARCAAMAAgDASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9oADAMBAAIRAxEAPwCCiiiu45T/2Q==',
  'base64',
);
function cover(id) {
  const text = Buffer.from(`bookshelf synthetic cover ${id}`, 'latin1');
  const com = Buffer.alloc(4);
  com.writeUInt16BE(0xfffe, 0);
  com.writeUInt16BE(text.length + 2, 2);
  return new Uint8Array(
    Buffer.concat([BASE_JPEG.subarray(0, 2), com, text, BASE_JPEG.subarray(2)]),
  );
}

// Book.toJSON key order. `null` where Openreads writes null.
const book = (b) => ({
  id: b.id,
  title: b.title,
  subtitle: b.subtitle ?? null,
  author: b.author,
  description: b.description ?? null,
  status: b.status,
  rating: b.rating ?? null,
  favourite: b.favourite ? 1 : 0,
  deleted: b.deleted ? 1 : 0,
  pages: b.pages ?? null,
  publisher: b.publisher ?? null,
  publication_year: b.publication_year ?? null,
  isbn: b.isbn ?? null,
  olid: b.olid ?? null,
  tags: b.tags ?? null,
  my_review: b.my_review ?? null,
  notes: b.notes ?? null,
  blur_hash: b.blur_hash ?? null,
  has_cover: b.has_cover ? 1 : 0,
  book_type: b.book_type ?? 'paperback',
  readings: b.readings ?? '',
  date_added: b.date_added,
  date_modified: b.date_modified,
});

// status: 0 read, 1 in progress, 2 for later, 3 unfinished. rating: 0..50 (stars x 10).
// Readings: "start|finish|customReadingTimeMs" joined by ";". Dates: Dart toIso8601String
// (".mmm", or ".mmmuuu" when microseconds are non-zero).
const books = [
  book({
    id: 1,
    title: 'The Lighthouse at Quillan Bay',
    subtitle: 'A Novel',
    author: 'Maren Holloway',
    description: 'Two keepers, one storm.\nA "quiet" book about patience — and the sea.\\',
    status: 0,
    rating: 45,
    favourite: true,
    pages: 312,
    publisher: 'Harbor & Pine',
    publication_year: 2019,
    isbn: '9780000000019',
    olid: 'OL0000001M',
    tags: 'fiction|||||sea|||||favourites',
    my_review: 'Slow start, wonderful ending.',
    notes: 'Borrowed from a friend; return by spring.',
    blur_hash: 'LEHV6nWB2yk8pyo0adR*.7kCMdnj',
    has_cover: true,
    book_type: 'hardcover',
    readings: '2024-01-03T20:15:00.000|2024-01-21T22:40:12.345678|',
    date_added: '2024-01-03T20:14:31.123456',
    date_modified: '2024-01-21T22:41:00.000',
  }),
  book({
    id: 2,
    title: 'Grammatica dei sogni',
    author: 'Lucia Ferrandi',
    description: 'Racconti brevi. Perché no? Città, caffè, malinconia.',
    status: 1,
    pages: 188,
    isbn: '9790000000020',
    has_cover: true,
    book_type: 'ebook',
    readings: '2026-11-30T08:00:00.000||',
    date_added: '2026-11-29T19:02:44.500',
    date_modified: '2026-12-10T07:55:03.250001',
  }),
  book({
    id: 3,
    title: '星の図書館',
    subtitle: '第一巻',
    author: '水野 晴',
    status: 2,
    tags: '日本語|||||to read',
    has_cover: false,
    book_type: 'paperback',
    date_added: '2025-06-01T12:00:00.000',
    date_modified: '2025-06-01T12:00:00.000',
  }),
  book({
    id: 4,
    title: 'Notes from an Unfinished Garden',
    author: 'Tomas Reyes-Lind',
    status: 3,
    rating: 20,
    pages: 420,
    publication_year: 2008,
    isbn: '0000000043',
    has_cover: true,
    book_type: 'paperback',
    readings: '2023-05-10T00:00:00.000||',
    notes: 'Stopped at chapter 7 🌱',
    date_added: '2023-05-09T09:09:09.009',
    date_modified: '2023-06-02T18:30:00.000',
  }),
  book({
    id: 5,
    title: 'A Deleted Book',
    author: 'Nobody Inparticular',
    status: 0,
    deleted: true,
    has_cover: true,
    readings: '|2022-02-02T00:00:00.000|',
    date_added: '2022-01-01T00:00:00.000',
    date_modified: '2022-02-03T10:00:00.000',
  }),
  book({
    id: 6,
    title: 'The Re-reader’s Almanac',
    author: 'Ines Oyelaran',
    status: 0,
    rating: 35,
    favourite: true,
    pages: 256,
    publisher: 'Small Hours Press',
    publication_year: 2015,
    has_cover: true,
    book_type: 'hardcover',
    // Three readings: one with only a custom reading time (3 h 25 min), two dated. In the order
    // Openreads stores them (Book._sortReadings runs on every load, so exports are always
    // sorted): unfinished first, then newest finish first.
    readings:
      '||12300000;2021-07-04T21:00:00.000|2021-07-09T23:59:59.999|;2018-03-01T00:00:00.000|2018-03-15T00:00:00.000|',
    date_added: '2018-03-01T00:00:00.000',
    date_modified: '2021-07-10T08:00:00.000',
  }),
  book({
    id: 7,
    title: 'Sound of the Long Road',
    author: 'Dara Quint',
    status: 0,
    rating: 50,
    has_cover: false,
    book_type: 'audiobook',
    readings: '2025-09-01T07:30:00.000|2025-09-20T19:45:00.000|45000000',
    date_added: '2025-08-31T22:00:00.000',
    date_modified: '2025-09-20T19:46:10.000',
  }),
  book({
    id: 8,
    title: 'Minimal',
    author: 'A. N. Author',
    status: 2,
    has_cover: false,
    date_added: '2026-12-01T00:00:00.000',
    date_modified: '2026-12-01T00:00:00.000',
  }),
  book({
    id: 9,
    title: 'Five Stars, Zero Pages',
    author: 'Pip Marchetti',
    status: 0,
    rating: 0,
    pages: 0,
    publication_year: 1999,
    has_cover: true,
    readings: '2020-02-29T23:59:59.999999|2020-03-01T00:00:00.000001|',
    date_added: '2020-02-29T12:00:00.000',
    date_modified: '2020-03-01T00:00:01.000',
  }),
  // A gap in ids, as after deletions in Openreads.
  book({
    id: 42,
    title: 'Tabs\tand "quotes" and back\\slashes',
    author: 'Edge Case',
    description: 'Line one\r\nLine two\n\n— end —',
    status: 1,
    pages: 99,
    has_cover: true,
    book_type: 'ebook',
    readings: '2026-12-14T23:30:00.000||',
    date_added: '2026-12-14T23:29:59.999',
    date_modified: '2026-12-14T23:30:00.000',
  }),
  book({
    id: 1000,
    title: 'Large Id',
    author: 'Index Keeper',
    status: 0,
    rating: 30,
    has_cover: true,
    readings: '2019-11-11T11:11:11.111|2019-12-12T12:12:12.121|',
    date_added: '2019-11-11T11:11:11.111',
    date_modified: '2019-12-12T12:12:12.121',
  }),
];

// YearlyChallenge.toJSON, joined by "|||||" (ChallengeBloc).
const challenges = [
  { year: 2025, books: 24, pages: null },
  { year: 2026, books: 30, pages: 9000 },
  { year: 2024, books: null, pages: 5000 },
];

const files = {};
const mtime = new Date(
  2026,
  11,
  15,
  10,
  0,
  0,
); /* local: zip stores local DOS time, so this is TZ-independent */
const add = (name, data) => {
  files[name] = [data, { mtime }];
};
add('books.backup', strToU8(books.map((b) => JSON.stringify(b)).join('@@@@@')));
add('challenges.backup', strToU8(challenges.map((c) => JSON.stringify(c)).join('|||||')));
for (const b of books) if (b.has_cover) add(`${b.id}.jpg`, cover(b.id));
add('info.txt', strToU8('App version: 2.13.0\nBackup version: 5'));

mkdirSync(dirname(OUT), { recursive: true });
writeFileSync(OUT, zipSync(files));
console.log(`wrote ${OUT}: ${books.length} books, ${challenges.length} challenges`);
