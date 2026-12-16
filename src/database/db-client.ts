// Main-thread access to the DB worker. One tab at a time owns the database: the owner holds the
// Web Lock `bookshelf:database` until the tab closes or crashes (the browser releases it then).
import type { SqlBind, SqlRow, SqlStatement } from './sql-db';
import type {
  BatchResult,
  DbInfo,
  DbReady,
  DbRequest,
  DbResponse,
  SerializedError,
} from './rpc-protocol';
import { DB_LOCK_NAME } from './storage-names';

export class DbInUseError extends Error {
  constructor() {
    super('Bookshelf is open in another tab. Close it there, then retry here.');
    this.name = 'DbInUseError';
  }
}

export const PRIVATE_BROWSING_MESSAGE =
  "Bookshelf can't store your library in this browser window (private browsing?). Open it in a normal window.";

export class DbUnavailableError extends Error {
  constructor(reason: string) {
    super(
      reason === PRIVATE_BROWSING_MESSAGE
        ? reason
        : `Local storage is not available in this browser: ${reason}`,
    );
    this.name = 'DbUnavailableError';
  }
}

/** Convert Safari's transient OPFS-SAH-pool failure into the actionable storage message. */
export function mapDatabaseOpenError(e: unknown): unknown {
  if (
    e instanceof Error &&
    e.name === 'UnknownError' &&
    e.message.toLowerCase().includes('unknown transient reason')
  ) {
    return new DbUnavailableError(PRIVATE_BROWSING_MESSAGE);
  }
  return e;
}

/** The file is still open in the worker of a page that has just gone away (transient). */
export function isFileStillHeld(e: unknown): boolean {
  return (
    e instanceof Error &&
    (e.name === 'NoModificationAllowedError' ||
      e.message.includes('Access Handles cannot be created'))
  );
}

export class DbRemoteError extends Error {
  constructor(e: SerializedError) {
    super(e.message);
    this.name = e.name;
  }
}

type Pending = { resolve: (v: unknown) => void; reject: (e: unknown) => void };

export class DbClosedError extends Error {
  constructor(reason: string) {
    super(`The database is no longer available: ${reason}`);
    this.name = 'DbClosedError';
  }
}

export class DbClient {
  private nextId = 1;
  private readonly pending = new Map<number, Pending>();
  private closedReason: string | null = null;

  private constructor(
    private readonly worker: Worker,
    readonly info: DbInfo,
    private readonly releaseLock: () => void,
  ) {
    worker.onmessage = (ev: MessageEvent<DbResponse>) => {
      const p = this.pending.get(ev.data.id);
      if (!p) return;
      this.pending.delete(ev.data.id);
      if (ev.data.ok) p.resolve(ev.data.result);
      else p.reject(new DbRemoteError(ev.data.error));
    };
    // A crashed worker must not leave callers waiting forever or keep the lock.
    worker.onerror = (ev) => this.shutdown(ev.message || 'the database worker crashed');
    worker.onmessageerror = () => this.shutdown('a message could not be delivered');
  }

  /**
   * Take the database lock and start the worker. Throws `DbInUseError` if another tab owns the
   * database, `DbUnavailableError` if OPFS/locks are missing. Never falls back to memory.
   */
  static async open(
    createWorker: () => Worker = defaultWorker,
    retry: { attempts: number; delayMs: number } = { attempts: 12, delayMs: 250 },
  ): Promise<DbClient> {
    if (!('locks' in navigator)) throw new DbUnavailableError('Web Locks API missing');
    if (!('storage' in navigator) || typeof navigator.storage.getDirectory !== 'function') {
      throw new DbUnavailableError('Origin Private File System missing');
    }
    const lock = await acquireLock();
    if (!lock) throw new DbInUseError();
    // The previous page (a reload, or a tab closed a moment ago) has released the lock, but its
    // worker can still hold the database file for a few ticks: wait for it instead of failing.
    for (let attempt = 1; ; attempt++) {
      let worker: Worker | null = null;
      try {
        worker = createWorker();
        const info = await waitReady(worker);
        return new DbClient(worker, info, lock.release);
      } catch (e) {
        worker?.terminate();
        if (attempt < retry.attempts && isFileStillHeld(e)) {
          await new Promise((resolve) => setTimeout(resolve, retry.delayMs));
          continue;
        }
        lock.release();
        throw mapDatabaseOpenError(e);
      }
    }
  }

  get closed(): boolean {
    return this.closedReason !== null;
  }

  select(sql: string, bind?: SqlBind): Promise<SqlRow[]> {
    return this.call<SqlRow[]>(
      bind === undefined ? { op: 'select', sql } : { op: 'select', sql, bind },
    );
  }

  exec(sql: string, bind?: SqlBind): Promise<{ changes: number; lastInsertRowid: number }> {
    return this.call(bind === undefined ? { op: 'exec', sql } : { op: 'exec', sql, bind });
  }

  /** Runs all statements atomically; if one fails, none is applied. */
  batch(statements: SqlStatement[]): Promise<BatchResult> {
    return this.call<BatchResult>({ op: 'batch', statements });
  }

  /** SELECTs on a standalone SQLite file (e.g. a v3 backup's books.sql); see detached-db.ts. */
  readDetachedDatabase(bytes: Uint8Array, queries: string[]): Promise<SqlRow[][]> {
    return this.call<SqlRow[][]>({ op: 'readDetached', bytes, queries });
  }

  close(): void {
    this.shutdown('closed');
  }

  private shutdown(reason: string): void {
    if (this.closedReason !== null) return;
    this.closedReason = reason;
    this.worker.terminate();
    for (const p of this.pending.values()) p.reject(new DbClosedError(reason));
    this.pending.clear();
    this.releaseLock();
  }

  private call<T>(req: DistributiveOmit<DbRequest, 'id'>): Promise<T> {
    if (this.closedReason !== null) return Promise.reject(new DbClosedError(this.closedReason));
    const id = this.nextId++;
    return new Promise<T>((resolve, reject) => {
      this.pending.set(id, { resolve: resolve as (v: unknown) => void, reject });
      this.worker.postMessage({ ...req, id });
    });
  }
}

type DistributiveOmit<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never;

function defaultWorker(): Worker {
  return new Worker(new URL('./db-worker.ts', import.meta.url), { type: 'module' });
}

/** Hold the lock until `release()` is called or the tab goes away. Null if another tab has it. */
function acquireLock(): Promise<{ release: () => void } | null> {
  return new Promise((resolve, reject) => {
    navigator.locks
      .request(DB_LOCK_NAME, { ifAvailable: true }, (lock) => {
        if (!lock) {
          resolve(null);
          return undefined;
        }
        return new Promise<void>((release) => resolve({ release: () => release() }));
      })
      .catch(reject);
  });
}

function waitReady(worker: Worker): Promise<DbInfo> {
  return new Promise((resolve, reject) => {
    worker.onmessage = (ev: MessageEvent<DbReady>) => {
      if (ev.data.type === 'ready') resolve(ev.data.info);
      else reject(new DbRemoteError(ev.data.error));
    };
    worker.onerror = (ev) => reject(new Error(ev.message || 'DB worker failed to start'));
  });
}
