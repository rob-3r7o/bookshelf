// Minimal synchronous SQL surface used by the data layer inside the DB worker.
// Implemented over sqlite-wasm's oo1.DB, both in the browser (OPFS) and in Node tests (memory).
import type { Database } from '@sqlite.org/sqlite-wasm';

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

export function sqlDbFromOo1(db: Database): SqlDb {
  let inTransaction = false;
  const api: SqlDb = {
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
      inTransaction = true;
      db.exec('BEGIN IMMEDIATE');
      try {
        const result = fn();
        db.exec('COMMIT');
        return result;
      } catch (e) {
        db.exec('ROLLBACK');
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
  return api;
}
