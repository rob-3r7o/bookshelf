/// <reference lib="webworker" />
// Dedicated worker owning the SQLite database (sqlite-wasm, opfs-sahpool VFS).
// Only one worker may run per origin at a time: the main thread holds a Web Lock (see db-client).
import sqlite3InitModule from '@sqlite.org/sqlite-wasm';
import { DartDateTime } from '../model/dart-date-time';
import { DATABASE_FILE, getUserVersion, openBooksDatabase } from './database-provider';
import { handleDbRequest } from './db-request-handler';
import { readDetachedDatabase } from './detached-db';
import {
  serializeError,
  type DbInfo,
  type DbReady,
  type DbRequest,
  type DbResponse,
} from './rpc-protocol';
import { sqlDbFromOo1 } from './sql-db';
import { SAH_POOL_DIRECTORY, SAH_POOL_NAME } from './storage-names';
import { getWebSchemaVersion } from './web-migrations';

declare const self: DedicatedWorkerGlobalScope;

async function init() {
  const sqlite3 = await sqlite3InitModule();
  const pool = await sqlite3.installOpfsSAHPoolVfs({
    name: SAH_POOL_NAME,
    directory: SAH_POOL_DIRECTORY,
  });
  const db = sqlDbFromOo1(new pool.OpfsSAHPoolDb(`/${DATABASE_FILE}`), sqlite3);
  // Dart: DateTime.now().toIso8601String() — local time, no zone suffix.
  openBooksDatabase(db, { now: DartDateTime.now().toIso8601String() });
  const info: DbInfo = {
    vfs: SAH_POOL_NAME,
    filename: DATABASE_FILE,
    userVersion: getUserVersion(db),
    webSchemaVersion: getWebSchemaVersion(db),
    sqliteVersion: sqlite3.version.libVersion,
  };
  return { db, info, sqlite3 };
}

init().then(
  ({ db, info, sqlite3 }) => {
    self.onmessage = (ev: MessageEvent<DbRequest>) => {
      const req = ev.data;
      if (req.op === 'readDetached') {
        try {
          const result = readDetachedDatabase(sqlite3, req.bytes, req.queries);
          self.postMessage({ id: req.id, ok: true, result } satisfies DbResponse);
        } catch (e) {
          self.postMessage({
            id: req.id,
            ok: false,
            error: serializeError(e),
          } satisfies DbResponse);
        }
        return;
      }
      self.postMessage(handleDbRequest(db, info, req));
    };
    self.postMessage({ type: 'ready', info } satisfies DbReady);
  },
  (e: unknown) => self.postMessage({ type: 'failed', error: serializeError(e) } satisfies DbReady),
);
