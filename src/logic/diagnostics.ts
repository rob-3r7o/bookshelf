// What the diagnostics page shows and copies (plans/phase-5b.md). No Dart equivalent.
//
// Contract 8: nothing here may carry library content. Only counts, facts about the browser and fixed
// words leave these functions; error messages are never passed on, because they can quote data.
// Nothing here writes. The browser APIs are passed in: each may be missing, throw or reject.
import {
  currentCoverGeneration,
  withLibraryLock,
  type AsyncDb,
  type Library,
} from '../core/helpers/backup/backup-general';
import { requestPersistentStorage } from '../database/storage-persistence';
import { parseChallenges } from './bloc/challenge-bloc/challenge-storage';

/** `null` means the browser cannot say. */
export interface AppFacts {
  version: string;
  browser: string | null;
  openedAs: 'app' | 'tab' | null;
  online: boolean | null;
}

export interface StorageFacts {
  /** Bytes. */
  used: number | null;
  available: number | null;
  /** Whether the browser promised to keep the data. */
  persisted: boolean | null;
  canAsk: boolean;
}

export interface LibraryCounts {
  books: number | null;
  deletedBooks: number | null;
  coversExpected: number | null;
  coversMissing: number | null;
  goals: number | null;
}

export type DatabaseCheck = 'ok' | 'problems' | 'failed';
export type KeepAnswer = 'granted' | 'denied' | 'unsupported';

/** `navigator`, as far as it is read here. */
export interface NavigatorLike {
  userAgent?: string;
  onLine?: boolean;
  /** iOS: opened from the Home Screen. */
  standalone?: boolean;
  storage?: Partial<StorageManager>;
  serviceWorker?: {
    getRegistration?: () => Promise<{ active?: unknown } | undefined>;
    ready?: Promise<unknown>;
  };
}

export function readAppFacts(
  version: string,
  nav: NavigatorLike,
  matchMedia: ((query: string) => { matches: boolean }) | undefined,
): AppFacts {
  let openedAs: AppFacts['openedAs'] = null;
  try {
    if (nav.standalone === true) openedAs = 'app';
    else if (matchMedia)
      openedAs = ['standalone', 'minimal-ui', 'window-controls-overlay'].some(
        (mode) => matchMedia(`(display-mode: ${mode})`).matches,
      )
        ? 'app'
        : 'tab';
  } catch {
    openedAs = null;
  }
  return {
    version,
    browser: nav.userAgent || null,
    openedAs,
    online: typeof nav.onLine === 'boolean' ? nav.onLine : null,
  };
}

/** A service worker that is active has stored the whole app: the next start needs no network. */
export async function readOfflineReady(nav: NavigatorLike): Promise<boolean | null> {
  try {
    const container = nav.serviceWorker;
    if (!container?.getRegistration) return null;
    return !!(await container.getRegistration())?.active;
  } catch {
    return null;
  }
}

const bytes = (n: unknown): number | null =>
  typeof n === 'number' && Number.isFinite(n) && n >= 0 ? n : null;

export async function readStorageFacts(nav: NavigatorLike): Promise<StorageFacts> {
  const [estimate, persisted] = await Promise.all([
    (async () => {
      try {
        return (await nav.storage?.estimate?.()) ?? null;
      } catch {
        return null;
      }
    })(),
    (async () => {
      try {
        const answer = await nav.storage?.persisted?.();
        return typeof answer === 'boolean' ? answer : null;
      } catch {
        return null;
      }
    })(),
  ]);
  const used = bytes(estimate?.usage);
  const quota = bytes(estimate?.quota);
  let canAsk: boolean;
  try {
    canAsk = typeof nav.storage?.persist === 'function';
  } catch {
    canAsk = false;
  }
  return {
    used,
    available: used === null || quota === null ? null : Math.max(0, quota - used),
    persisted,
    canAsk,
  };
}

/** Asks again, the way the app does at start. A rejection counts as a refusal. */
export async function askToKeepData(nav: NavigatorLike): Promise<KeepAnswer> {
  try {
    return await requestPersistentStorage(nav.storage as StorageManager | undefined);
  } catch {
    // The answer could not be recorded (localStorage refused): it was not obtained either.
    return 'unsupported';
  }
}

async function attempt<T>(read: () => Promise<T>): Promise<T | null> {
  try {
    return await read();
  } catch {
    return null;
  }
}

/**
 * Counts, read together under the shared library lock, so that a restore is seen either before or
 * after, never half done.
 */
export async function readLibraryCounts(
  lib: Pick<Library, 'db' | 'covers' | 'challenges'>,
): Promise<LibraryCounts> {
  const read = async (): Promise<LibraryCounts> => {
    const books = await attempt(async () => {
      const row = (
        await lib.db.select(
          'SELECT COUNT(CASE WHEN deleted = 0 THEN 1 END) AS active, ' +
            'COUNT(CASE WHEN deleted = 1 THEN 1 END) AS trashed FROM booksTable',
        )
      )[0]!;
      return { active: Number(row.active), trashed: Number(row.trashed) };
    });
    const expected = await attempt(() =>
      lib.db.select(
        'SELECT c.file FROM booksTable b LEFT JOIN web_covers c ON c.book_id = b.id ' +
          'WHERE b.has_cover = 1',
      ),
    );
    const missing = await attempt(async () => {
      if (expected === null) return null;
      if (expected.length === 0) return 0;
      const present = new Set(await lib.covers.listFiles(await currentCoverGeneration(lib.db)));
      return expected.filter((r) => typeof r.file !== 'string' || !present.has(r.file)).length;
    });
    const goals = await attempt(async () => parseChallenges(await lib.challenges.load()).length);
    return {
      books: books?.active ?? null,
      deletedBooks: books?.trashed ?? null,
      coversExpected: expected?.length ?? null,
      coversMissing: missing,
      goals,
    };
  };
  return (
    (await attempt(() => withLibraryLock(read, { mode: 'shared' }))) ?? {
      books: null,
      deletedBooks: null,
      coversExpected: null,
      coversMissing: null,
      goals: null,
    }
  );
}

/**
 * SQLite's own check; it only reads. It is one message to the database worker, so it cannot run in
 * the middle of a restore's transaction. A damaged file may also make the query itself fail.
 */
export async function checkDatabase(db: Pick<AsyncDb, 'select'>): Promise<DatabaseCheck> {
  try {
    const rows = await db.select('PRAGMA quick_check');
    if (rows.length === 0) return 'failed';
    return rows.length === 1 && rows[0]!.quick_check === 'ok' ? 'ok' : 'problems';
  } catch (e) {
    const message = e instanceof Error ? e.message : '';
    return /SQLITE_(CORRUPT|NOTADB)|malformed|not a database/i.test(message)
      ? 'problems'
      : 'failed';
  }
}

export function formatSize(n: number): string {
  if (n < 1024) return `${n} B`;
  const units = ['KB', 'MB', 'GB', 'TB'];
  let value = n / 1024;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit++;
  }
  return `${value.toFixed(1)} ${units[unit]}`;
}

/** `undefined`: not read yet. */
export interface DiagnosticsFacts {
  app: AppFacts;
  offlineReady: boolean | null | undefined;
  storage: StorageFacts | undefined;
  counts: LibraryCounts | undefined;
  /** `undefined`: not run. */
  check: DatabaseCheck | undefined;
}

const PENDING = 'still checking';
const UNKNOWN = 'not available';
const CHECK_WORDS: Record<DatabaseCheck, string> = {
  ok: 'OK',
  problems: 'problems found',
  failed: 'could not be run',
};

function word<T>(value: T | null | undefined, say: (v: T) => string): string {
  return value === undefined ? PENDING : value === null ? UNKNOWN : say(value);
}

/** Plain `Name: value` lines, in English whatever the app's language is. */
export function buildReport({
  app,
  offlineReady,
  storage,
  counts,
  check,
}: DiagnosticsFacts): string {
  const size = (n: number | null | undefined) => word(n, formatSize);
  const count = (n: number | null | undefined) => word(n, String);
  const lines: [string, string][] = [
    ['Report', 'Bookshelf diagnostics'],
    ['App version', app.version],
    ['Browser', word(app.browser, (b) => b.replace(/\s+/g, ' '))],
    ['Opened as', word(app.openedAs, (o) => (o === 'app' ? 'installed app' : 'browser tab'))],
    ['Connection', word(app.online, (o) => (o ? 'online' : 'offline'))],
    ['Offline use', word(offlineReady, (r) => (r ? 'ready' : 'not ready'))],
    ['Storage used', size(storage ? storage.used : undefined)],
    ['Storage available', size(storage ? storage.available : undefined)],
    [
      'Browser promised to keep data',
      word(storage ? storage.persisted : undefined, (p) => (p ? 'yes' : 'no')),
    ],
    ['Books', count(counts ? counts.books : undefined)],
    ['Deleted books', count(counts ? counts.deletedBooks : undefined)],
    ['Covers expected', count(counts ? counts.coversExpected : undefined)],
    ['Covers missing', count(counts ? counts.coversMissing : undefined)],
    ['Reading goals', count(counts ? counts.goals : undefined)],
    ['Database check', check ? CHECK_WORDS[check] : 'not run'],
  ];
  return lines.map(([name, value]) => `${name}: ${value}`).join('\n');
}
