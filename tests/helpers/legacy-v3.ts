// Builds Openreads 1.x (v3) backups: a zip with SQLite files books.sql (table Book) and,
// optionally, years.sql (table Year). Column names come from the Dart reader
// (book_from_backup_v3.dart, year_from_backup_v3.dart); types are SQLite's natural ones.
import { zipSync, type Zippable } from 'fflate';
import { sqlite3Module } from './sqlite';

export const V3_BOOK_TABLE =
  'CREATE TABLE Book (id INTEGER PRIMARY KEY, item_bookTitle TEXT, item_bookAuthor TEXT, ' +
  'item_bookStatus TEXT, item_bookRating REAL, item_bookIsFav INTEGER, item_bookIsDeleted INTEGER, ' +
  'item_bookStartDate TEXT, item_bookFinishDate TEXT, item_bookNumberOfPages INTEGER, ' +
  'item_bookPublisher TEXT, item_bookPublishYear INTEGER, item_bookISBN13 TEXT, ' +
  'item_bookISBN10 TEXT, item_bookOLID TEXT, item_bookTags TEXT, item_bookNotes TEXT, ' +
  'item_bookCoverImg BLOB)';
export const V3_YEAR_TABLE =
  'CREATE TABLE Year (id INTEGER PRIMARY KEY, item_year TEXT, item_challenge_books INTEGER, ' +
  'item_challenge_pages INTEGER)';

export type V3Row = Record<string, string | number | Uint8Array | null>;

async function sqliteFile(create: string, table: string, rows: V3Row[]): Promise<Uint8Array> {
  const sqlite3 = await sqlite3Module();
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
    return sqlite3.capi.sqlite3_js_db_export(db.pointer!);
  } finally {
    db.close();
  }
}

export async function makeV3(opts: {
  books: V3Row[];
  /** Rows of years.sql; omit for a backup without years.sql. */
  years?: V3Row[];
  booksSqlBytes?: Uint8Array;
}): Promise<Uint8Array> {
  const files: Zippable = {
    'books.sql': opts.booksSqlBytes ?? (await sqliteFile(V3_BOOK_TABLE, 'Book', opts.books)),
  };
  if (opts.years) files['years.sql'] = await sqliteFile(V3_YEAR_TABLE, 'Year', opts.years);
  return zipSync(files);
}
