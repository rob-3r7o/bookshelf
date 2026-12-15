/// <reference lib="webworker" />
// Dedicated worker owning the SQLite database (sqlite-wasm, opfs-sahpool VFS).
// Only one worker may run per origin at a time: the main thread holds a Web Lock (see db-client).
import sqlite3InitModule from '@sqlite.org/sqlite-wasm';
import { DATABASE_FILE, openBooksDatabase, getUserVersion } from './database-provider';
import { getWebSchemaVersion } from './web-migrations';
import { sqlDbFromOo1, type SqlDb } from './sql-db';
import {
  serializeError,
  type DbInfo,
  type DbReady,
  type DbRequest,
  type DbResponse,
} from './rpc-protocol';
import { SAH_POOL_DIRECTORY, SAH_POOL_NAME } from './storage-names';

declare const self: DedicatedWorkerGlobalScope;

let db: SqlDb;
let info: DbInfo;

async function init(): Promise<void> {
  const sqlite3 = await sqlite3InitModule();
  const pool = await sqlite3.installOpfsSAHPoolVfs({
    name: SAH_POOL_NAME,
    directory: SAH_POOL_DIRECTORY,
  });
  const oo1 = new pool.OpfsSAHPoolDb(`/${DATABASE_FILE}`);
  db = sqlDbFromOo1(oo1);
  db.exec('PRAGMA foreign_keys = ON');
  openBooksDatabase(db, { now: new Date().toISOString().replace('Z', '') });
  info = {
    vfs: SAH_POOL_NAME,
    filename: DATABASE_FILE,
    userVersion: getUserVersion(db),
    webSchemaVersion: getWebSchemaVersion(db),
    sqliteVersion: sqlite3.version.libVersion,
  };
}

function handle(req: DbRequest): DbResponse {
  try {
    switch (req.op) {
      case 'select':
        return { id: req.id, ok: true, result: db.select(req.sql, req.bind) };
      case 'exec':
        db.exec(req.sql, req.bind);
        return {
          id: req.id,
          ok: true,
          result: { changes: db.changes(), lastInsertRowid: db.lastInsertRowid() },
        };
      case 'batch': {
        const result = db.transaction(() => {
          const out = {
            changes: [] as number[],
            lastInsertRowids: [] as number[],
            rows: [] as ReturnType<SqlDb['select']>[],
          };
          for (const s of req.statements) {
            const rows = db.select(s.sql, s.bind);
            out.rows.push(rows);
            out.changes.push(db.changes());
            out.lastInsertRowids.push(db.lastInsertRowid());
          }
          return out;
        });
        return { id: req.id, ok: true, result };
      }
      case 'info':
        return { id: req.id, ok: true, result: info };
    }
  } catch (e) {
    return { id: req.id, ok: false, error: serializeError(e) };
  }
}

init().then(
  () => {
    // Requests are handled strictly one at a time; handle() is synchronous, so a batch can
    // never interleave with another request.
    self.onmessage = (ev: MessageEvent<DbRequest>) => self.postMessage(handle(ev.data));
    self.postMessage({ type: 'ready', info } satisfies DbReady);
  },
  (e: unknown) => self.postMessage({ type: 'failed', error: serializeError(e) } satisfies DbReady),
);
