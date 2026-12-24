// Minimal synchronous SQL surface used by the data layer inside the DB worker.
// Implemented over sqlite-wasm's oo1.DB, both in the browser (OPFS) and in Node tests (memory).
import type { Database, Sqlite3Static } from '@sqlite.org/sqlite-wasm';
import { BOOK_FINGERPRINT, bookFingerprint } from './book-fingerprint';

export type SqlValue = string | number | bigint | Uint8Array | null;
export type SqlRow = Record<string, SqlValue>;
export type SqlBind = readonly SqlValue[] | Readonly<Record<string, SqlValue>>;

export interface SqlStatement {
  sql: string;
  bind?: SqlBind;
}

export interface SqlDb {
  exec(sql: string, bind?: SqlBind): void;
  select(sql: string, bind?: SqlBind): SqlRow[];
  /** Runs `fn` in one transaction; rolls back and rethrows if it throws. Not re-entrant. */
  transaction<T>(fn: () => T): T;
  /** Rows changed by the last INSERT/UPDATE/DELETE. */
  changes(): number;
  lastInsertRowid(): number;
}

/**
 * Wraps an oo1 DB. With `sqlite3`, installs an authorizer that rejects transaction control
 * (BEGIN/COMMIT/ROLLBACK/SAVEPOINT/RELEASE) and ATTACH/DETACH in any SQL except our own
 * `transaction()` bookkeeping, so callers (e.g. RPC requests) can't break batch atomicity.
 */
export function sqlDbFromOo1(db: Database, sqlite3?: Sqlite3Static): SqlDb {
  let inTransaction = false;
  let controlAllowed = false;

  if (sqlite3) {
    const { capi } = sqlite3;
    const guarded = new Set<number>([
      capi.SQLITE_TRANSACTION,
      capi.SQLITE_SAVEPOINT,
      capi.SQLITE_ATTACH,
      capi.SQLITE_DETACH,
    ]);
    const rc = capi.sqlite3_set_authorizer(
      db.pointer ?? 0,
      (_arg, action) =>
        guarded.has(action) && !controlAllowed ? capi.SQLITE_DENY : capi.SQLITE_OK,
      0,
    );
    if (rc !== capi.SQLITE_OK) throw new Error(`sqlite3_set_authorizer failed: ${rc}`);
  }
  db.createFunction({
    name: BOOK_FINGERPRINT,
    arity: 1,
    deterministic: true,
    directOnly: true,
    xFunc: (_context, row) => bookFingerprint(row as string),
  });

  const control = (sql: string) => {
    controlAllowed = true;
    try {
      db.exec(sql);
    } finally {
      controlAllowed = false;
    }
  };

  return {
    exec(sql, bind) {
      if (bind === undefined) db.exec(sql);
      else db.exec(sql, { bind });
    },
    select(sql, bind) {
      return db.exec(sql, {
        ...(bind === undefined ? {} : { bind }),
        rowMode: 'object',
        returnValue: 'resultRows',
      }) as SqlRow[];
    },
    transaction(fn) {
      if (inTransaction) throw new Error('Nested transactions are not supported');
      control('BEGIN IMMEDIATE');
      inTransaction = true;
      try {
        const result = fn();
        control('COMMIT');
        return result;
      } catch (e) {
        try {
          control('ROLLBACK');
        } catch {
          // SQLite may already have rolled back (e.g. after SQLITE_FULL); nothing to undo.
        }
        throw e;
      } finally {
        inTransaction = false;
      }
    },
    changes() {
      return Number(db.changes());
    },
    lastInsertRowid() {
      return Number(db.selectValue('SELECT last_insert_rowid()'));
    },
  };
}
