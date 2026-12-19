// The detached reader only reads: stacked statements, PRAGMA and ATTACH are denied.
import { describe, expect, it } from 'vitest';
import { readDetachedDatabase } from '../../src/database/detached-db';
import { sqlite3Module } from '../helpers/sqlite';

async function fileWithTable(): Promise<Uint8Array> {
  const sqlite3 = await sqlite3Module();
  const db = new sqlite3.oo1.DB(':memory:', 'c');
  db.exec('CREATE TABLE t (x); INSERT INTO t VALUES (1), (2)');
  const bytes = sqlite3.capi.sqlite3_js_db_export(db.pointer!);
  db.close();
  return bytes;
}

describe('readDetachedDatabase', () => {
  it('runs SELECTs', async () => {
    const rows = readDetachedDatabase(await sqlite3Module(), await fileWithTable(), [
      'SELECT x FROM t ORDER BY x',
    ]);
    expect(rows).toEqual([[{ x: 1 }, { x: 2 }]]);
  });

  it.each([
    'SELECT 1; PRAGMA query_only=0; CREATE TEMP TABLE injected(x); INSERT INTO injected VALUES (42)',
    "ATTACH DATABASE ':memory:' AS other",
    'PRAGMA query_only = 0',
    'INSERT INTO t VALUES (3)',
    'DELETE FROM t',
  ])('denies anything but reads: %s', async (sql) => {
    const sqlite3 = await sqlite3Module();
    const bytes = await fileWithTable();
    expect(() => readDetachedDatabase(sqlite3, bytes, [sql])).toThrow();
  });
});
