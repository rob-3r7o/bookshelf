// In-memory sqlite-wasm database for Node tests (same engine as the browser, no OPFS).
import sqlite3InitModule from '@sqlite.org/sqlite-wasm';
import { sqlDbFromOo1, type SqlDb } from '../../src/database/sql-db';

const sqlite3Promise = sqlite3InitModule();

/** The initialized sqlite-wasm module (shared by all test databases). */
export const sqlite3Module = () => sqlite3Promise;

/** A memory database plus its sqlite-wasm handle (to serialize it, e.g. for restart tests). */
export async function memoryDbWithHandle(bytes?: Uint8Array) {
  const sqlite3 = await sqlite3Promise;
  const handle = new sqlite3.oo1.DB(':memory:', 'c');
  if (bytes) {
    const p = sqlite3.wasm.allocFromTypedArray(bytes);
    handle.checkRc(
      sqlite3.capi.sqlite3_deserialize(
        handle.pointer!,
        'main',
        p,
        bytes.byteLength,
        bytes.byteLength,
        sqlite3.capi.SQLITE_DESERIALIZE_FREEONCLOSE | sqlite3.capi.SQLITE_DESERIALIZE_RESIZEABLE,
      ),
    );
  }
  return {
    sql: sqlDbFromOo1(handle),
    serialize: () => sqlite3.capi.sqlite3_js_db_export(handle.pointer!),
  };
}

export async function memoryDb(): Promise<SqlDb> {
  const sqlite3 = await sqlite3Promise;
  return sqlDbFromOo1(new sqlite3.oo1.DB(':memory:', 'c'));
}
