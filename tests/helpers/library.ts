// A complete in-memory library (DB + covers + challenges) for backup tests.
import { openBooksDatabase } from '../../src/database/database-provider';
import type { SqlDb } from '../../src/database/sql-db';
import type { AsyncDb, Library } from '../../src/core/helpers/backup/backup-general';
import { MemoryCoverStore } from '../../src/resources/cover-store';
import { MemorySafetyCopyStore } from '../../src/resources/safety-copy';
import { ChallengeStorage } from '../../src/logic/bloc/challenge-bloc/challenge-storage';
import { LibraryEvents } from '../../src/resources/library-events';
import { memoryDb, memoryDbWithHandle, sqlite3Module } from './sqlite';
import { readDetachedDatabase } from '../../src/database/detached-db';

/**
 * `failBatch`: reject before running anything. `failAfterStatements: n`: run n statements inside
 * the transaction, then throw (the transaction rolls back), like a failure mid-commit.
 */
export function asyncDb(
  db: SqlDb,
  opts: { failBatch?: boolean; failAfterStatements?: number } = {},
): AsyncDb {
  return {
    readDetachedDatabase: async (bytes, queries) =>
      readDetachedDatabase(await sqlite3Module(), bytes, queries),
    select: (sql, bind) => Promise.resolve(db.select(sql, bind)),
    batch: (statements) => {
      if (opts.failBatch) return Promise.reject(new Error('simulated batch failure'));
      try {
        return Promise.resolve(
          db.transaction(() => {
            const out = {
              changes: [] as number[],
              lastInsertRowids: [] as number[],
              rows: [] as ReturnType<SqlDb['select']>[],
            };
            for (const [i, s] of statements.entries()) {
              if (opts.failAfterStatements === i)
                throw new Error('simulated failure mid-transaction');
              out.rows.push(db.select(s.sql, s.bind));
              out.changes.push(db.changes());
              out.lastInsertRowids.push(db.lastInsertRowid());
            }
            return out;
          }),
        );
      } catch (e) {
        return Promise.reject(e instanceof Error ? e : new Error(String(e)));
      }
    },
  };
}

export interface TestLibrary extends Library {
  sql: SqlDb;
  covers: MemoryCoverStore;
  safetyCopies: MemorySafetyCopyStore;
}

export async function memoryLibrary(): Promise<TestLibrary> {
  const sql = await memoryDb();
  openBooksDatabase(sql, { now: '2026-12-15T00:00:00.000' });
  const db = asyncDb(sql);
  const events = new LibraryEvents();
  return {
    sql,
    db,
    covers: new MemoryCoverStore(),
    safetyCopies: new MemorySafetyCopyStore(),
    challenges: new ChallengeStorage(db, events),
    events,
    appVersion: '0.0.0-test',
  };
}

/**
 * A library whose storage can be "reopened" like after a crash and restart: the database is
 * serialized to bytes and deserialized into a new connection, cover files are copied into a new
 * store, and the app's startup steps run (migrations, cleanup). Nothing in memory is shared.
 */
export async function reopenableLibrary(): Promise<{
  lib: TestLibrary;
  reopen: () => Promise<TestLibrary>;
}> {
  const build = async (
    bytes?: Uint8Array,
    files?: MemoryCoverStore['files'],
    copies?: MemorySafetyCopyStore['files'],
  ) => {
    const { sql, serialize } = await memoryDbWithHandle(bytes);
    openBooksDatabase(sql, { now: '2026-12-15T00:00:00.000' });
    const db = asyncDb(sql);
    const events = new LibraryEvents();
    const covers = new MemoryCoverStore();
    for (const [g, m] of files ?? []) {
      covers.files.set(g, new Map([...m].map(([k, v]) => [k, v.slice()])));
    }
    const safetyCopies = new MemorySafetyCopyStore();
    for (const [name, copy] of copies ?? []) safetyCopies.files.set(name, copy);
    const lib: TestLibrary = {
      sql,
      db,
      covers,
      safetyCopies,
      challenges: new ChallengeStorage(db, events),
      events,
      appVersion: '0.0.0-test',
    };
    return { lib, serialize };
  };
  let current = await build();
  return {
    lib: current.lib,
    reopen: async () => {
      current = await build(
        current.serialize(),
        current.lib.covers.files,
        current.lib.safetyCopies.files,
      );
      const { cleanupCoverGenerations } =
        await import('../../src/core/helpers/backup/backup-import');
      await cleanupCoverGenerations(current.lib);
      return current.lib;
    },
  };
}

/** The library with `beforeWrite` running when a restore saves its safety copy (to fail or wait). */
export function onSafetyCopy(lib: TestLibrary, beforeWrite: (bytes: Uint8Array) => unknown) {
  const safetyCopies = new MemorySafetyCopyStore();
  safetyCopies.beforeWrite = beforeWrite;
  return { ...lib, safetyCopies };
}
