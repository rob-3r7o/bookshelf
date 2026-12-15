// Port of lib/database/database_provider.dart: schema v9, onCreate and onUpgrade (v1..v8 -> v9).
// SQL strings are copied verbatim from Dart so future upstream migrations port one to one.
import type { SqlDb } from './sql-db';
import { NewerDatabaseError } from './errors';
import { applyWebMigrations } from './web-migrations';

export { NewerDatabaseError } from './errors';

export const DATABASE_VERSION = 9;
export const DATABASE_FILE = 'Books.db';

export const CREATE_BOOKS_TABLE =
  'CREATE TABLE booksTable (' +
  'id INTEGER PRIMARY KEY AUTOINCREMENT, ' +
  'title TEXT, ' +
  'subtitle TEXT, ' +
  'author TEXT, ' +
  'publisher TEXT, ' +
  'description TEXT, ' +
  'book_type TEXT, ' +
  'status INTEGER, ' +
  'rating INTEGER, ' +
  'favourite INTEGER, ' +
  'deleted INTEGER, ' +
  'start_date TEXT, ' +
  'finish_date TEXT, ' +
  'pages INTEGER, ' +
  'publication_year INTEGER, ' +
  'isbn TEXT, ' +
  'olid TEXT, ' +
  'tags TEXT, ' +
  'my_review TEXT, ' +
  'notes TEXT, ' +
  'has_cover INTEGER, ' +
  'blur_hash TEXT, ' +
  'readings TEXT, ' +
  'date_added TEXT, ' +
  'date_modified TEXT ' +
  ')';

/**
 * Migration scripts by target version. `now` is the ISO string Dart captures once, when the
 * provider is constructed (`DateTime.now().toIso8601String()` inside the field initializer).
 */
export function migrationScripts(now: string): Record<number, string[]> {
  return {
    2: ['ALTER TABLE booksTable ADD description TEXT'],
    3: ['ALTER TABLE booksTable ADD book_type TEXT'],
    4: ['ALTER TABLE booksTable ADD has_cover INTEGER DEFAULT 0'],
    5: ['ALTER TABLE booksTable ADD notes TEXT'],
    6: ['ALTER TABLE booksTable ADD reading_time INTEGER'],
    // added readings - combined start_date, finish_date and reading_time
    7: [
      'ALTER TABLE booksTable ADD readings TEXT',
      "UPDATE booksTable SET readings = COALESCE(start_date, '') || '|' || COALESCE(finish_date, '') || '|' || COALESCE(CAST(reading_time AS TEXT), '')",
    ],
    8: [
      `ALTER TABLE booksTable ADD date_added TEXT DEFAULT '${now}'`,
      `ALTER TABLE booksTable ADD date_modified TEXT DEFAULT '${now}'`,
    ],
    9: ['ALTER TABLE booksTable ADD publisher TEXT'],
  };
}

export function getUserVersion(db: SqlDb): number {
  const row = db.select('PRAGMA user_version')[0];
  return Number(row?.user_version ?? 0);
}

export interface OpenOptions {
  /** ISO string used for the v8 column defaults; Dart uses DateTime.now(). */
  now: string;
}

/**
 * sqflite `openDatabase(version: 9, onCreate, onUpgrade)` followed by Bookshelf's own web
 * migrations. Everything happens in one transaction: on any error nothing changes.
 */
export function openBooksDatabase(db: SqlDb, opts: OpenOptions): void {
  const version = getUserVersion(db);
  if (version > DATABASE_VERSION) {
    throw new NewerDatabaseError('upstream', version, DATABASE_VERSION);
  }
  db.transaction(() => {
    if (version === 0) {
      db.exec(CREATE_BOOKS_TABLE);
    } else if (version < DATABASE_VERSION) {
      const scripts = migrationScripts(opts.now);
      for (let v = version + 1; v <= DATABASE_VERSION; v++) {
        for (const sql of scripts[v] ?? []) db.exec(sql);
      }
    }
    if (version !== DATABASE_VERSION) db.exec(`PRAGMA user_version = ${DATABASE_VERSION}`);
    applyWebMigrations(db);
  });
}
