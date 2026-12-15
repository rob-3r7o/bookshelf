import sqlite3InitModule from '@sqlite.org/sqlite-wasm';
import { describe, expect, it } from 'vitest';
import { openBooksDatabase } from '../../src/database/database-provider';
import { handleDbRequest } from '../../src/database/db-request-handler';
import type { DbInfo, DbRequest } from '../../src/database/rpc-protocol';
import { sqlDbFromOo1, type SqlDb } from '../../src/database/sql-db';

const info: DbInfo = {
  vfs: 'memory',
  filename: ':memory:',
  userVersion: 9,
  webSchemaVersion: 1,
  sqliteVersion: 'x',
};

async function guardedDb(): Promise<SqlDb> {
  const sqlite3 = await sqlite3InitModule();
  const db = sqlDbFromOo1(new sqlite3.oo1.DB(':memory:', 'c'), sqlite3);
  openBooksDatabase(db, { now: '2026-12-15T00:00:00.000' });
  return db;
}

const count = (db: SqlDb) => Number(db.select('SELECT COUNT(*) AS n FROM booksTable')[0]?.n);
let id = 0;
type Req = DbRequest extends infer R ? (R extends unknown ? Omit<R, 'id'> : never) : never;
const run = (db: SqlDb, req: Req) =>
  handleDbRequest(db, info, { ...req, id: ++id } as DbRequest);

describe('handleDbRequest', () => {
  it('select, exec and batch return results', async () => {
    const db = await guardedDb();
    const ins = run(db, { op: 'exec', sql: "INSERT INTO booksTable (title) VALUES ('a')" });
    expect(ins).toMatchObject({ ok: true, result: { changes: 1, lastInsertRowid: 1 } });
    const batch = run(db, {
      op: 'batch',
      statements: [
        { sql: "INSERT INTO booksTable (title) VALUES ('b')" },
        { sql: 'SELECT title FROM booksTable ORDER BY id' },
      ],
    });
    expect(batch.ok && 'rows' in batch.result && batch.result.rows[1]).toEqual([
      { title: 'a' },
      { title: 'b' },
    ]);
  });

  it('a failing batch applies nothing', async () => {
    const db = await guardedDb();
    const res = run(db, {
      op: 'batch',
      statements: [
        { sql: "INSERT INTO booksTable (title) VALUES ('x')" },
        { sql: 'SELECT * FROM nope' },
      ],
    });
    expect(res.ok).toBe(false);
    expect(count(db)).toBe(0);
  });

  it.each([
    'COMMIT',
    'BEGIN',
    'ROLLBACK',
    'SAVEPOINT s',
    'RELEASE s',
    "ATTACH ':memory:' AS x",
    'END',
  ])('rejects transaction control from callers: %s', async (sql) => {
    const db = await guardedDb();
    expect(run(db, { op: 'exec', sql }).ok).toBe(false);
    const res = run(db, {
      op: 'batch',
      statements: [
        { sql: "INSERT INTO booksTable (title) VALUES ('x')" },
        { sql },
        { sql: 'SELECT * FROM nope' },
      ],
    });
    expect(res.ok).toBe(false);
    expect(count(db)).toBe(0);
  });

  it('rejects COMMIT hidden in a multi-statement exec', async () => {
    const db = await guardedDb();
    const res = run(db, { op: 'exec', sql: "INSERT INTO booksTable (title) VALUES ('x'); COMMIT" });
    expect(res.ok).toBe(false);
  });

  it('keeps working after errors (transaction state is reset)', async () => {
    const db = await guardedDb();
    run(db, { op: 'batch', statements: [{ sql: 'SELECT * FROM nope' }] });
    const ok = run(db, {
      op: 'batch',
      statements: [{ sql: "INSERT INTO booksTable (title) VALUES ('y')" }],
    });
    expect(ok.ok).toBe(true);
    expect(count(db)).toBe(1);
  });
});
