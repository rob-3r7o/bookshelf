import { EXTRA_COLUMNS } from '../../src/model/book';
import { describe, expect, it } from 'vitest';
import {
  CREATE_BOOKS_TABLE,
  DATABASE_VERSION,
  NewerDatabaseError,
  getUserVersion,
  openBooksDatabase,
} from '../../src/database/database-provider';
import type { SqlDb } from '../../src/database/sql-db';
import { memoryDb } from '../helpers/sqlite';
import { HISTORIC_SCHEMAS, columnsOf, expectedUpgradedColumns } from './historic-schemas';

const NOW = '2026-12-15T09:30:00.123456';
const open = (db: SqlDb) => openBooksDatabase(db, { now: NOW });
const columns = (db: SqlDb) =>
  db.select('PRAGMA table_info(booksTable)').map((r) => String(r.name));

async function dbAtVersion(v: number): Promise<SqlDb> {
  const db = await memoryDb();
  db.exec(HISTORIC_SCHEMAS[v] ?? '');
  db.exec(`PRAGMA user_version = ${v}`);
  return db;
}

describe('openBooksDatabase — fresh', () => {
  it('creates schema v9 (plus the web columns)', async () => {
    const db = await memoryDb();
    open(db);
    expect(getUserVersion(db)).toBe(DATABASE_VERSION);
    expect(columns(db)).toEqual([...columnsOf(CREATE_BOOKS_TABLE), 'uuid', ...EXTRA_COLUMNS]);
  });

  it('is idempotent on reopen', async () => {
    const db = await memoryDb();
    open(db);
    db.exec("INSERT INTO booksTable (title, author, status) VALUES ('a', 'b', 0)");
    open(db);
    expect(columns(db)).toEqual([...columnsOf(CREATE_BOOKS_TABLE), 'uuid', ...EXTRA_COLUMNS]);
    expect(db.select('SELECT COUNT(*) AS n FROM booksTable')[0]?.n).toBe(1);
  });
});

describe.each([1, 2, 3, 4, 5, 6, 7, 8])('openBooksDatabase — upgrade from v%i', (from) => {
  it('produces the version-specific schema', async () => {
    const db = await dbAtVersion(from);
    open(db);
    expect(getUserVersion(db)).toBe(9);
    expect(columns(db)).toEqual([...expectedUpgradedColumns(from), 'uuid', ...EXTRA_COLUMNS]);
  });

  it('keeps rows and fills new columns like Dart', async () => {
    const db = await dbAtVersion(from);
    const own = columnsOf(HISTORIC_SCHEMAS[from] ?? '');
    const values: Record<string, string | number | null> = {
      title: 'Titolo',
      author: 'Autore',
      status: 0,
      start_date: '2020-01-01T00:00:00.000',
      finish_date: null,
    };
    if (own.includes('reading_time')) values.reading_time = 3600000;
    if (own.includes('readings')) values.readings = '|2021-01-01T00:00:00.000|';
    const keys = Object.keys(values);
    db.exec(
      `INSERT INTO booksTable (${keys.join(', ')}) VALUES (${keys.map(() => '?').join(', ')})`,
      keys.map((k) => values[k] ?? null),
    );

    open(db);
    const row = db.select('SELECT * FROM booksTable')[0];
    expect(row?.title).toBe('Titolo');
    if (from < 7) {
      // v7 builds readings from start|finish|reading_time.
      expect(row?.readings).toBe(
        from === 6 ? '2020-01-01T00:00:00.000||3600000' : '2020-01-01T00:00:00.000||',
      );
    } else {
      expect(row?.readings).toBe('|2021-01-01T00:00:00.000|');
    }
    if (from < 8) {
      expect(row?.date_added).toBe(NOW);
      expect(row?.date_modified).toBe(NOW);
    }
    if (from < 4) expect(row?.has_cover).toBe(0);
    expect(row?.publisher).toBeNull();
    expect(typeof row?.uuid).toBe('string');
  });
});

describe('openBooksDatabase — failures', () => {
  it('refuses a newer upstream version and leaves the DB untouched', async () => {
    const db = await dbAtVersion(8);
    db.exec('PRAGMA user_version = 10');
    expect(() => open(db)).toThrow(NewerDatabaseError);
    expect(getUserVersion(db)).toBe(10);
    expect(columns(db)).toEqual(columnsOf(HISTORIC_SCHEMAS[8] ?? ''));
  });

  it('rolls back a failed upgrade, keeping the old version', async () => {
    const db = await dbAtVersion(8);
    db.exec('ALTER TABLE booksTable ADD publisher TEXT'); // makes migration v9 fail
    expect(() => open(db)).toThrow();
    expect(getUserVersion(db)).toBe(8);
    expect(db.select("SELECT name FROM sqlite_master WHERE name = 'web_meta'")).toEqual([]);
  });
});
