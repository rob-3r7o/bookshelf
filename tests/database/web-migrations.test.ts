import { describe, expect, it } from 'vitest';
import {
  NewerDatabaseError,
  getUserVersion,
  openBooksDatabase,
} from '../../src/database/database-provider';
import { WEB_SCHEMA_VERSION, getWebSchemaVersion } from '../../src/database/web-migrations';
import type { SqlDb } from '../../src/database/sql-db';
import { restoredStatement } from '../../src/database/sync-row';
import {
  newSyncState,
  writeSyncStateStatement,
  type SyncState,
} from '../../src/logic/sync/sync-state';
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

describe('web migration 11: covers online', () => {
  async function upgraded() {
    const db = await memoryDb();
    open(db);
    for (const { name } of db.select(
      "SELECT name FROM sqlite_master WHERE type = 'trigger' AND name LIKE 'web_co%'",
    ))
      if (/cover_sync|covers_|copy/.test(String(name))) db.exec(`DROP TRIGGER ${String(name)}`);
    for (const table of ['web_cover_sync', 'web_covers_state']) db.exec(`DROP TABLE ${table}`);
    db.exec("DELETE FROM web_meta WHERE key = 'copy_revision'");
    db.exec("INSERT INTO booksTable (id, title) VALUES (1, 'kept')");
    db.exec("UPDATE web_meta SET value = '10' WHERE key = 'web_schema_version'");
    open(db);
    db.exec(
      "INSERT INTO web_covers_state VALUES (1, 'link', 'ann', 1, 1, 0, 0, 0, 0, NULL, NULL, 0)",
    );
    const one = (sql: string) => Object.values(db.select(sql)[0] ?? {})[0];
    const meta = (key: string) =>
      Number(one(`SELECT value FROM web_meta WHERE key = '${key}_revision'`));
    const changes = () => Number(one('SELECT changes FROM web_covers_state'));
    return { db, one, meta, changes };
  }

  it('the revision of the copy goes on from that of the library, and a cover is not in it', async () => {
    const { db, meta } = await upgraded();
    expect(meta('copy')).toBe(meta('content'));
    db.exec("UPDATE booksTable SET has_cover = 1, blur_hash = 'x' WHERE id = 1");
    expect(meta('copy')).toBe(meta('content') - 1);
    db.exec("UPDATE booksTable SET title = 'other' WHERE id = 1");
    db.exec("INSERT INTO web_meta (key, value) VALUES ('reading_challenges', 'x')");
    db.exec('DELETE FROM booksTable');
    expect(meta('copy')).toBe(meta('content') - 1);
  });

  it('counts what covers may have to do with', async () => {
    const { db, changes } = await upgraded();
    const steps = [
      "INSERT INTO booksTable (id, title, uuid) VALUES (2, 'new', 'new')",
      "INSERT INTO web_covers (book_id, file) VALUES (1, 'a.jpg')",
      "UPDATE web_covers SET file = 'b.jpg'",
      'DELETE FROM web_covers',
      "UPDATE booksTable SET uuid = 'other' WHERE id = 1",
    ];
    for (const [i, sql] of steps.entries()) {
      db.exec(sql);
      expect(changes(), sql).toBe(i + 1);
    }
    db.exec("UPDATE booksTable SET title = 'x', uuid = uuid, deleted = 0");
    expect(changes()).toBe(steps.length);
  });

  it('another uuid forgets what was agreed, not that the reader took the cover away', async () => {
    const { db } = await upgraded();
    const row = () => db.select('SELECT * FROM web_cover_sync')[0];
    db.exec(
      "INSERT INTO web_cover_sync (book_id, agreed_token, agreed_rev, removed, note) VALUES (1, 'g0/a', 3, 1, 'left')",
    );
    db.exec("UPDATE booksTable SET uuid = 'other' WHERE id = 1");
    expect(row()).toMatchObject({ agreed_token: null, agreed_rev: null });
    expect(row()).toMatchObject({ removed: 1, note: null });
    // Any picture that comes says that it is not without one any more.
    db.exec("INSERT INTO web_covers (book_id, file) VALUES (1, 'a.jpg')");
    expect(row()).toMatchObject({ removed: 0 });
    db.exec('DELETE FROM booksTable');
    expect(row()).toBeUndefined();
  });

  // A setting of the database: whether what is replaced counts as deleted, too.
  it.each([0, 1])(
    'another start of syncing, or another account, forgets all that was agreed, and only that (recursive triggers: %i)',
    async (recursive) => {
      const { db, one } = await upgraded();
      db.exec(`PRAGMA recursive_triggers = ${recursive}`);
      expect(one('PRAGMA recursive_triggers')).toBe(recursive);
      const sync = (link: string, account: string, change: Partial<SyncState> = {}) => {
        const { sql, bind } = writeSyncStateStatement({
          ...newSyncState(account),
          link,
          ...change,
        });
        db.exec(sql, bind);
      };
      const agree = () => {
        db.exec('DELETE FROM web_cover_sync');
        db.exec(
          "INSERT INTO web_cover_sync (book_id, agreed_token, agreed_rev, removed, unsent, note) VALUES (1, 'g0/a', 3, 1, 'g0/b', 'left')",
        );
        db.exec(
          "INSERT OR REPLACE INTO web_covers_state VALUES (1, 'l', 'a', 1, 1, 0, 0, 0, 0, NULL, NULL, 0)",
        );
      };
      const isKept = () => {
        expect(db.select('SELECT removed, unsent FROM web_cover_sync')).toEqual([
          { removed: 1, unsent: 'g0/b' },
        ]);
        const agreed = one('SELECT count(agreed_token) + count(note) FROM web_cover_sync');
        return [agreed, one('SELECT count(*) FROM web_covers_state')];
      };
      sync('l', 'a');
      agree();
      sync('l', 'a', { rev: 1 });
      expect(isKept()).toEqual([2, 1]);
      sync('m', 'a');
      expect(isKept()).toEqual([0, 0]);
      agree();
      sync('m', 'b');
      expect(isKept()).toEqual([0, 0]);
      agree();
      db.exec('DELETE FROM web_sync');
      expect(isKept()).toEqual([0, 0]);
    },
  );

  it('counts how often another library has taken the place of this one, not the saves', async () => {
    const { db, one } = await upgraded();
    const sync = (change: Partial<SyncState>) => {
      const state = { ...newSyncState('ann'), link: 'link', ...change };
      const { sql, bind } = writeSyncStateStatement(state);
      db.exec(sql, bind);
    };
    const library = () => one("SELECT value FROM web_meta WHERE key = 'covers_library'");
    db.exec(
      "INSERT INTO web_cover_sync (book_id, agreed_token, agreed_rev, removed, chosen, unsent, note, note_token, note_rev) VALUES (1, 'g0/a', 3, 1, 'g0/b', 'g0/b', 'use-mine', 'g0/b', 4)",
    );
    const row = () => db.select('SELECT * FROM web_cover_sync')[0];
    // The reader has said nothing of covers yet: there is no row of theirs.
    sync({ state: 'ok', number: 1, generation: 1 });
    db.exec("UPDATE web_cover_sync SET agreed_token = 'g0/a', agreed_rev = 3, note = 'use-mine'");
    sync({ state: 'ok', number: 2, generation: 1, rev: 1, seq: 1, device: 'd' });
    expect(library()).toBe('0');
    expect(row()).toMatchObject({ agreed_rev: 3, note: 'use-mine' });
    db.exec(restoredStatement.sql);
    expect(Number(library())).toBe(1);
    // What was agreed and answered was about the library of before; what the reader did here stays.
    expect(row()).toMatchObject({ agreed_token: null, agreed_rev: null, note: null });
    expect(row()).toMatchObject({ removed: 1, chosen: 'g0/b', unsent: 'g0/b' });
    db.exec(
      "INSERT OR REPLACE INTO web_covers_state VALUES (1, 'link', 'ann', 1, 1, 0, 0, 5, 5, NULL, NULL, 0)",
    );
    sync({ state: 'ok', number: 3, generation: 1 });
    expect(Number(library())).toBe(2);
    sync({ state: 'ok', number: 3, generation: 2 });
    expect(Number(library())).toBe(3);
    // Each time there is something to compare.
    expect(db.select('SELECT changes, settled FROM web_covers_state')).toEqual([
      { changes: 7, settled: 5 },
    ]);
  });
});
