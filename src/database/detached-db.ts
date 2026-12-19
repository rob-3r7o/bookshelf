// Read rows from a standalone SQLite file (e.g. the `books.sql` / `years.sql` inside an Openreads
// v3 backup) without touching the library database: the bytes are deserialized into a separate
// in-memory database, read-only, then closed. Never ATTACHed (the authorizer forbids it anyway).
import type { Sqlite3Static } from '@sqlite.org/sqlite-wasm';
import type { SqlRow } from './sql-db';

export function readDetachedDatabase(
  sqlite3: Sqlite3Static,
  bytes: Uint8Array,
  queries: string[],
): SqlRow[][] {
  const db = new sqlite3.oo1.DB(':memory:', 'c');
  try {
    if (bytes.byteLength > 0) {
      const p = sqlite3.wasm.allocFromTypedArray(bytes);
      const rc = sqlite3.capi.sqlite3_deserialize(
        db.pointer!,
        'main',
        p,
        bytes.byteLength,
        bytes.byteLength,
        sqlite3.capi.SQLITE_DESERIALIZE_FREEONCLOSE | sqlite3.capi.SQLITE_DESERIALIZE_READONLY,
      );
      db.checkRc(rc);
    }
    db.exec('PRAGMA query_only = 1');
    // Only reads from here on: every other action (PRAGMA, ATTACH, writes, DDL, transactions) is
    // denied by this connection's own authorizer, so stacked statements can't do anything else.
    const { capi } = sqlite3;
    const allowed = new Set<number>([capi.SQLITE_SELECT, capi.SQLITE_READ, capi.SQLITE_FUNCTION]);
    const rc = capi.sqlite3_set_authorizer(
      db.pointer!,
      (_u: number, action: number) => (allowed.has(action) ? capi.SQLITE_OK : capi.SQLITE_DENY),
      0,
    );
    if (rc !== capi.SQLITE_OK) throw new Error(`sqlite3_set_authorizer failed: ${rc}`);
    return queries.map(
      (sql) => db.exec({ sql, rowMode: 'object', returnValue: 'resultRows' }) as SqlRow[],
    );
  } finally {
    db.close();
  }
}
