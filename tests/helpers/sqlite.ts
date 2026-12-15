// In-memory sqlite-wasm database for Node tests (same engine as the browser, no OPFS).
import sqlite3InitModule from '@sqlite.org/sqlite-wasm';
import { sqlDbFromOo1, type SqlDb } from '../../src/database/sql-db';

const sqlite3Promise = sqlite3InitModule();

export async function memoryDb(): Promise<SqlDb> {
  const sqlite3 = await sqlite3Promise;
  return sqlDbFromOo1(new sqlite3.oo1.DB(':memory:', 'c'));
}
