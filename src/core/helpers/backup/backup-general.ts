// Shared pieces of the Openreads backup v5 format (lib/core/helpers/backup/backup_*.dart).
//
// A v5 backup is a zip with:
//   books.backup       Book.toJSON() entries joined by `@@@@@` (very old ones by `|||||`)
//   challenges.backup  optional: the raw `reading_challenges` string
//   <id>.jpg           one cover per book with has_cover = 1
//   bookshelf-settings.json  optional, ours only: Openreads never looks at it
//   info.txt           "App version: X\nBackup version: 5"
import type { SqlBind, SqlRow, SqlStatement } from '../../../database/sql-db';
import type { BatchResult } from '../../../database/rpc-protocol';
import type { CoverStore } from '../../../resources/cover-store';
import type { ChallengeStorage } from '../../../logic/bloc/challenge-bloc/challenge-storage';
import type { LibraryEvents } from '../../../resources/library-events';
import type { SafetyCopyStore } from '../../../resources/safety-copy';
import type { SettingsBackup } from '../../../logic/persist';

export const BACKUP_VERSION = 5;
export const BOOK_SEPARATOR = '@@@@@';
export const LEGACY_BOOK_SEPARATOR = '}|||||{';
export const BOOKS_FILE = 'books.backup';
export const CHALLENGES_FILE = 'challenges.backup';
export const INFO_FILE = 'info.txt';
export const SETTINGS_FILE = 'bookshelf-settings.json';

/** Async DB surface (DbClient in the app, an adapter over a memory DB in tests). */
export interface AsyncDb {
  select(sql: string, bind?: SqlBind): Promise<SqlRow[]>;
  batch(statements: SqlStatement[]): Promise<BatchResult>;
  /** Read-only SELECTs on a standalone SQLite file's bytes (v3 backups). */
  readDetachedDatabase?(bytes: Uint8Array, queries: string[]): Promise<SqlRow[][]>;
}

export interface Library {
  db: AsyncDb;
  covers: CoverStore;
  safetyCopies: SafetyCopyStore;
  challenges: ChallengeStorage;
  /** The one event source of this library (shared by repository, restore and challenges). */
  events: LibraryEvents;
  appVersion: string;
  /** The app's settings that go into a backup; without it backups hold none. */
  settings?: SettingsBackup;
  now?: () => number;
}

/** What went wrong, for a translated message; `message` is English, for logs and the dev tool. */
export type BackupErrorCode =
  | 'not-a-zip'
  | 'too-large'
  | 'zip-failed'
  | 'file-unreadable'
  | 'info-missing'
  | 'version-unsupported'
  | 'books-missing'
  | 'books-unreadable'
  | 'entries-unreadable'
  | 'challenges-damaged'
  | 'separator-in-book'
  | 'v3-unsupported'
  | 'safety-copy-failed'
  | 'storage-full'
  | 'write-failed'
  | 'result-unknown'
  | 'library-changed';

export class BackupError extends Error {
  constructor(
    readonly code: BackupErrorCode,
    message: string,
    /** Values for the translated message. */
    readonly params: readonly (string | number)[] = [],
    options?: ErrorOptions,
  ) {
    super(message, options);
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

/** Web Lock serializing everything that reads or replaces the whole library. */
export const LIBRARY_LOCK_NAME = 'bookshelf:library';

export type LibraryLockMode = 'exclusive' | 'shared';

/** Readers–writer queue used where Web Locks are missing (Node tests). FIFO, like Web Locks. */
class FallbackLock {
  private readers = 0;
  private writer = false;
  private readonly waiting: { mode: LibraryLockMode; grant: () => void }[] = [];

  acquire(mode: LibraryLockMode): Promise<void> {
    return new Promise((grant) => {
      this.waiting.push({ mode, grant });
      this.pump();
    });
  }

  release(mode: LibraryLockMode): void {
    if (mode === 'shared') this.readers--;
    else this.writer = false;
    this.pump();
  }

  private pump(): void {
    for (let next = this.waiting[0]; next; next = this.waiting[0]) {
      if (next.mode === 'exclusive') {
        if (this.writer || this.readers > 0) return;
        this.writer = true;
      } else {
        if (this.writer) return;
        this.readers++;
      }
      this.waiting.shift();
      next.grant();
    }
  }
}

const fallbackLock = new FallbackLock();

/**
 * The page is gone for good (reloaded or closed; not kept for "Back"), but some of its code can
 * still run. Safari then rejects the locks it holds, and books a new one to the page that comes
 * next. That page could never write: the old one's database worker is dead, so what waits for it
 * inside the lock never ends. So a page that is gone hears nothing more, and asks for nothing.
 */
let gone = false;
(globalThis as { addEventListener?: Window['addEventListener'] }).addEventListener?.(
  'pagehide',
  (e) => {
    gone ||= !e.persisted;
  },
);
const never = <T>() => new Promise<T>(() => undefined);

function requestLock<T>(
  locks: LockManager,
  name: string,
  options: LockOptions,
  fn: (lock: Lock | null) => Promise<T>,
): Promise<T> {
  if (gone) return never();
  const granted = (lock: Lock | null) =>
    // Asked for before the page went away: given back at once.
    gone ? Promise.reject(new Error('The page is gone')) : fn(lock);
  return locks.request(name, options, granted).then(
    (r) => r,
    (e: unknown) => {
      if (gone) return never<T>();
      throw e;
    },
  );
}

/** `fn` with this lock of the browser, or 'elsewhere' at once when it is taken: nobody waits for it. */
export function withFreeLock<T>(name: string, fn: () => Promise<T>): Promise<T | 'elsewhere'> {
  const locks = (globalThis.navigator as Navigator | undefined)?.locks;
  if (!locks) return fn();
  return requestLock<T | 'elsewhere'>(locks, name, { ifAvailable: true }, (lock) =>
    lock ? fn() : Promise.resolve('elsewhere'),
  );
}

/**
 * Run `fn` while holding the library lock. Mutations, restores, exports and cover GC hold it
 * exclusively (they never overlap); cover reads hold it shared, so they never see a cover being
 * replaced or collected but don't block each other. Uses Web Locks in browsers and an
 * in-process readers–writer queue where they are missing (Node tests).
 */
export function withLibraryLock<T>(
  fn: () => Promise<T>,
  opts: { mode?: LibraryLockMode } = {},
): Promise<T> {
  const mode = opts.mode ?? 'exclusive';
  if (gone) return never();
  const locks = (globalThis.navigator as Navigator | undefined)?.locks;
  if (locks) return requestLock(locks, LIBRARY_LOCK_NAME, { mode }, fn);
  return fallbackLock.acquire(mode).then(async () => {
    try {
      return await fn();
    } finally {
      fallbackLock.release(mode);
    }
  });
}
