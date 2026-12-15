// Shared pieces of the Openreads backup v5 format (lib/core/helpers/backup/backup_*.dart).
//
// A v5 backup is a zip with:
//   books.backup       Book.toJSON() entries joined by `@@@@@` (very old ones by `|||||`)
//   challenges.backup  optional: the raw `reading_challenges` string
//   <id>.jpg           one cover per book with has_cover = 1
//   info.txt           "App version: X\nBackup version: 5"
import type { SqlBind, SqlRow, SqlStatement } from '../../../database/sql-db';
import type { BatchResult } from '../../../database/rpc-protocol';
import type { CoverStore } from '../../../resources/cover-store';
import type { ChallengeStorage } from '../../../logic/bloc/challenge-bloc/challenge-storage';

export const BACKUP_VERSION = 5;
export const BOOK_SEPARATOR = '@@@@@';
export const LEGACY_BOOK_SEPARATOR = '}|||||{';
export const BOOKS_FILE = 'books.backup';
export const CHALLENGES_FILE = 'challenges.backup';
export const INFO_FILE = 'info.txt';

/** Async DB surface (DbClient in the app, an adapter over a memory DB in tests). */
export interface AsyncDb {
  select(sql: string, bind?: SqlBind): Promise<SqlRow[]>;
  batch(statements: SqlStatement[]): Promise<BatchResult>;
}

export interface Library {
  db: AsyncDb;
  covers: CoverStore;
  challenges: ChallengeStorage;
  appVersion: string;
  now?: () => number;
}

export class BackupError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'BackupError';
  }
}

export async function currentCoverGeneration(db: AsyncDb): Promise<string> {
  const row = (await db.select("SELECT value FROM web_meta WHERE key = 'covers_generation'"))[0];
  return typeof row?.value === 'string' ? row.value : 'g0';
}

export function setCoverGenerationStatement(generation: string): SqlStatement {
  return {
    sql:
      "INSERT INTO web_meta (key, value) VALUES ('covers_generation', ?) " +
      'ON CONFLICT(key) DO UPDATE SET value = excluded.value',
    bind: [generation],
  };
}

/** `_prepareBackupFileName`, with our own prefix (Android Openreads treats `Openreads-4-` specially). */
export function backupFileName(now: Date): string {
  const d = now;
  return `Bookshelf-${d.getFullYear()}_${d.getMonth() + 1}_${d.getDate()}-${d.getHours()}_${d.getMinutes()}_${d.getSeconds()}.backup`;
}

/** Reads line 2 of info.txt like `_checkInfoFileVersion`; null if absent or unreadable. */
export function parseInfoVersion(info: string | undefined): number | null {
  if (info === undefined) return null;
  const line = info.split('\n')[1];
  const value = line?.split(': ')[1];
  if (value === undefined) return null;
  const n = Number(value.trim());
  return Number.isInteger(n) ? n : null;
}
