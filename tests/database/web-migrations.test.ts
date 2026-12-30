import { describe, expect, it } from 'vitest';
import {
  NewerDatabaseError,
  getUserVersion,
  openBooksDatabase,
} from '../../src/database/database-provider';
import { WEB_SCHEMA_VERSION, getWebSchemaVersion } from '../../src/database/web-migrations';
import type { SqlDb } from '../../src/database/sql-db';
import { memoryDb } from '../helpers/sqlite';
import { HISTORIC_SCHEMAS } from './historic-schemas';

const open = (db: SqlDb) => openBooksDatabase(db, { now: '2026-12-15T00:00:00.000' });
const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

async function freshDb() {
  const db = await memoryDb();
  open(db);
  return db;
}

describe('web migration 1: uuid', () => {
  it('records web_schema_version together with user_version', async () => {
    const db = await freshDb();
    expect(getWebSchemaVersion(db)).toBe(WEB_SCHEMA_VERSION);
    expect(getUserVersion(db)).toBe(9);
  });

  it('backfills unique v4 uuids for existing rows', async () => {
    const db = await memoryDb();
    db.exec(HISTORIC_SCHEMAS[8] ?? '');
    db.exec('PRAGMA user_version = 8');
    for (let i = 0; i < 50; i++) db.exec("INSERT INTO booksTable (title) VALUES ('x')");
    open(db);
    const uuids = db.select('SELECT uuid FROM booksTable').map((r) => String(r.uuid));
    expect(uuids).toHaveLength(50);
    expect(new Set(uuids).size).toBe(50);
    for (const u of uuids) expect(u).toMatch(UUID_V4);
  });

  it('generates a uuid on insert when none is given, keeps a given one', async () => {
    const db = await freshDb();
    db.exec("INSERT INTO booksTable (title) VALUES ('no uuid')");
    db.exec(
      "INSERT INTO booksTable (title, uuid) VALUES ('given', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa')",
    );
    const rows = db.select('SELECT title, uuid FROM booksTable ORDER BY id');
    expect(String(rows[0]?.uuid)).toMatch(UUID_V4);
    expect(rows[1]?.uuid).toBe('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa');
  });

  it('rejects duplicate and NULL uuids', async () => {
    const db = await freshDb();
    db.exec("INSERT INTO booksTable (title, uuid) VALUES ('a', 'u-1')");
    expect(() => db.exec("INSERT INTO booksTable (title, uuid) VALUES ('b', 'u-1')")).toThrow();
    expect(() => db.exec('UPDATE booksTable SET uuid = NULL')).toThrow(/cannot be NULL/);
  });

  it('refuses a newer web schema without changing anything', async () => {
    const db = await freshDb();
    db.exec("UPDATE web_meta SET value = '99' WHERE key = 'web_schema_version'");
    expect(() => open(db)).toThrow(NewerDatabaseError);
    expect(getWebSchemaVersion(db)).toBe(99);
  });

  it('rolls back upstream changes if the web migration fails', async () => {
    const db = await memoryDb();
    // v8 table that already has a uuid column: web migration 1's ALTER fails.
    db.exec(
      (HISTORIC_SCHEMAS[8] ?? '').replace('date_modified TEXT', 'date_modified TEXT, uuid TEXT'),
    );
    db.exec('PRAGMA user_version = 8');
    expect(() => open(db)).toThrow();
    expect(getUserVersion(db)).toBe(8);
    const cols = db.select('PRAGMA table_info(booksTable)').map((r) => String(r.name));
    expect(cols).not.toContain('publisher');
  });
});

describe('web migration 2: separator guard', () => {
  it('is installed on databases already at web schema 1', async () => {
    const db = await memoryDb();
    open(db);
    db.exec('DROP TRIGGER booksTable_no_separator_insert');
    db.exec('DROP TRIGGER booksTable_no_separator_update');
    db.exec("UPDATE web_meta SET value = '1' WHERE key = 'web_schema_version'");
    open(db);
    expect(getWebSchemaVersion(db)).toBe(WEB_SCHEMA_VERSION);
    expect(() => db.exec("INSERT INTO booksTable (title) VALUES ('a@@@@@b')")).toThrow(/@@@@@/);
  });
});

describe('web migration 2 on a schema-1 database that already has the guard', () => {
  it('upgrades without error', async () => {
    const db = await memoryDb();
    open(db);
    db.exec("UPDATE web_meta SET value = '1' WHERE key = 'web_schema_version'");
    open(db);
    expect(getWebSchemaVersion(db)).toBe(WEB_SCHEMA_VERSION);
    expect(() => db.exec("INSERT INTO booksTable (title) VALUES ('a@@@@@b')")).toThrow(/@@@@@/);
  });
});

describe('web migration 8: other versions', () => {
  it('adds the column to a library of schema 7, which counts and guards it like the others', async () => {
    const db = await memoryDb();
    open(db);
    // As schema 7 left it.
    for (const { name } of db.select("SELECT name FROM sqlite_master WHERE type = 'trigger'"))
      if (/book/i.test(String(name))) db.exec(`DROP TRIGGER ${String(name)}`);
    db.exec('ALTER TABLE booksTable DROP COLUMN bs_versions');
    db.exec("INSERT INTO booksTable (id, title) VALUES (1, 'kept')");
    db.exec("UPDATE web_meta SET value = '6' WHERE key = 'web_schema_version'");
    open(db);
    expect(getWebSchemaVersion(db)).toBe(WEB_SCHEMA_VERSION);
    expect(db.select('SELECT title, bs_versions FROM booksTable')).toEqual([
      { title: 'kept', bs_versions: null },
    ]);
    const revision = () =>
      Number(db.select("SELECT value FROM web_meta WHERE key = 'content_revision'")[0]!.value);
    const before = revision();
    db.exec("UPDATE booksTable SET bs_versions = '[]' WHERE id = 1");
    expect(revision()).toBe(before + 1);
    expect(() => db.exec("UPDATE booksTable SET bs_versions = 'a@@@@@b' WHERE id = 1")).toThrow(
      /@@@@@/,
    );
  });
});

describe('web migration 10: genres', () => {
  it('adds the column to a library of schema 9, which counts and guards it like the others', async () => {
    const db = await memoryDb();
    open(db);
    for (const { name } of db.select("SELECT name FROM sqlite_master WHERE type = 'trigger'"))
      if (/book/i.test(String(name))) db.exec(`DROP TRIGGER ${String(name)}`);
    db.exec('ALTER TABLE booksTable DROP COLUMN bs_genres');
    db.exec("INSERT INTO booksTable (id, title, bs_versions) VALUES (1, 'kept', '[]')");
    db.exec("UPDATE web_meta SET value = '9' WHERE key = 'web_schema_version'");
    open(db);
    expect(getWebSchemaVersion(db)).toBe(WEB_SCHEMA_VERSION);
    expect(db.select('SELECT title, bs_versions, bs_genres FROM booksTable')).toEqual([
      { title: 'kept', bs_versions: '[]', bs_genres: null },
    ]);
    const revision = () =>
      Number(db.select("SELECT value FROM web_meta WHERE key = 'content_revision'")[0]!.value);
    const before = revision();
    db.exec(`UPDATE booksTable SET bs_genres = '["g:fantasy"]' WHERE id = 1`);
    expect(revision()).toBe(before + 1);
    for (const column of ['bs_versions', 'bs_genres'])
      expect(() => db.exec(`UPDATE booksTable SET ${column} = 'a@@@@@b' WHERE id = 1`)).toThrow(
        /@@@@@/,
      );
  });
});
