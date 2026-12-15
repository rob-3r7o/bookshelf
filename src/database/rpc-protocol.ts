// Messages between the main thread (DbClient) and the DB worker.
import type { SqlBind, SqlRow, SqlStatement } from './sql-db';

export type DbRequest =
  | { id: number; op: 'select'; sql: string; bind?: SqlBind }
  | { id: number; op: 'exec'; sql: string; bind?: SqlBind }
  /** All statements in one transaction; nothing else runs in between. */
  | { id: number; op: 'batch'; statements: SqlStatement[] }
  | { id: number; op: 'info' }
  /** SELECTs on a standalone SQLite file's bytes (see detached-db.ts); never the library DB. */
  | { id: number; op: 'readDetached'; bytes: Uint8Array; queries: string[] };

export interface BatchResult {
  /** Rows changed by each statement. */
  changes: number[];
  /** last_insert_rowid() after each statement. */
  lastInsertRowids: number[];
  /** Result rows for statements that return rows (empty array otherwise). */
  rows: SqlRow[][];
}

export interface DbInfo {
  vfs: string;
  filename: string;
  userVersion: number;
  webSchemaVersion: number;
  sqliteVersion: string;
}

export type DbResult =
  SqlRow[] | SqlRow[][] | { changes: number; lastInsertRowid: number } | BatchResult | DbInfo;

export type DbResponse =
  { id: number; ok: true; result: DbResult } | { id: number; ok: false; error: SerializedError };

/** First message from the worker: ready, or why it could not open the database. */
export type DbReady = { type: 'ready'; info: DbInfo } | { type: 'failed'; error: SerializedError };

export interface SerializedError {
  name: string;
  message: string;
}

export function serializeError(e: unknown): SerializedError {
  if (e instanceof Error) return { name: e.name, message: e.message };
  return { name: 'Error', message: String(e) };
}
