// A complete in-memory library (DB + covers + challenges) for backup tests.
import { openBooksDatabase } from '../../src/database/database-provider';
import type { SqlDb } from '../../src/database/sql-db';
import type { AsyncDb, Library } from '../../src/core/helpers/backup/backup-general';
import { MemoryCoverStore } from '../../src/resources/cover-store';
import {
  ChallengeStorage,
  type KeyValueStorage,
} from '../../src/logic/bloc/challenge-bloc/challenge-storage';
import { memoryDb } from './sqlite';

export class MapStorage implements KeyValueStorage {
  readonly map = new Map<string, string>();
  getItem(k: string) {
    return this.map.get(k) ?? null;
  }
  setItem(k: string, v: string) {
    this.map.set(k, v);
  }
  removeItem(k: string) {
    this.map.delete(k);
  }
}

export function asyncDb(db: SqlDb, opts: { failBatch?: boolean } = {}): AsyncDb {
  return {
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
            for (const s of statements) {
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
  storage: MapStorage;
}

export async function memoryLibrary(): Promise<TestLibrary> {
  const sql = await memoryDb();
  openBooksDatabase(sql, { now: '2026-12-15T00:00:00.000' });
  const storage = new MapStorage();
  return {
    sql,
    db: asyncDb(sql),
    covers: new MemoryCoverStore(),
    challenges: new ChallengeStorage(storage),
    storage,
    appVersion: '0.0.0-test',
  };
}
