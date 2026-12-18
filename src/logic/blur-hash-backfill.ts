// Background backfill of missing blurhashes (plans/phase-3.md contract 3). No Dart equivalent:
// Openreads computes a hash whenever it sets a cover and never repairs a missing one. Bookshelf
// has books with a cover and no hash (v3 restores, Phase 2 cover changes), so it fills them in
// quietly after the library has loaded.
import type { CoverToken, Repository } from '../resources/repository';
import type { LibraryEvents } from '../resources/library-events';

export type BackfillRepository = Pick<
  Repository,
  'listBooksMissingBlurHash' | 'readCoverIfToken' | 'setBlurHashesIfCoversUnchanged'
>;

export interface BackfillDeps {
  repo: BackfillRepository;
  events: Pick<LibraryEvents, 'subscribe'>;
  /** Bytes → hash, or null when the image can't be decoded. */
  encode: (bytes: Uint8Array) => Promise<string | null>;
  /** Resolves when the browser is idle, or when `signal` aborts (then without waiting). */
  idle: (signal: AbortSignal) => Promise<void>;
  /** Resolves when the page is visible (at once if it is), or when `signal` aborts. */
  visible: (signal: AbortSignal) => Promise<void>;
  /** True while the page is hidden; checked under the write lock (a hidden commit is retried). */
  isHidden?: () => boolean;
  batchSize?: number;
}

export interface BackfillResult {
  written: number;
  skipped: number;
  /** Why it ended early; absent when every listed book was handled. */
  stopped?: 'stop' | 'restore' | 'error';
}

export interface BackfillRun {
  /** Ends the run at once: waits are released, listeners removed, nothing more is written. */
  stop: () => void;
  done: Promise<BackfillResult>;
}

/**
 * Keyset traversal by id: each batch lists books after the last one handled, so a book whose image
 * fails to decode is skipped for this run and never blocks later ones. Before each book and before
 * committing it waits while the page is hidden. Stops on `stop()`, on a restore (an 'all' event)
 * and on a repository failure; the stop is checked again under the write lock, so a batch whose
 * run ended while it waited for the lock writes nothing. The repository writes a hash only if the
 * cover is still the one read.
 */
export function startBlurHashBackfill(deps: BackfillDeps): BackfillRun {
  const batchSize = deps.batchSize ?? 20;
  const abort = new AbortController();
  let stopped: BackfillResult['stopped'];
  const end = (why: NonNullable<BackfillResult['stopped']>) => {
    stopped ??= why;
    abort.abort();
  };
  const unsubscribe = deps.events.subscribe((event) => {
    if (event.kind === 'all') end('restore');
  });
  const result: BackfillResult = { written: 0, skipped: 0 };
  const ended = () => stopped !== undefined;
  /** Waits until idle and visible; false when the run ended meanwhile. */
  const ready = async (): Promise<boolean> => {
    await deps.visible(abort.signal);
    return !ended();
  };

  const run = async (): Promise<BackfillResult> => {
    let afterId = 0;
    for (;;) {
      await deps.idle(abort.signal);
      if (!(await ready())) return { ...result, stopped };
      const batch = await deps.repo.listBooksMissingBlurHash(afterId, batchSize);
      if (batch.length === 0) return result;
      afterId = batch[batch.length - 1]!.id;
      const hashes: { id: number; blurHash: string; token: CoverToken }[] = [];
      for (const { id, token } of batch) {
        if (!(await ready())) return { ...result, stopped };
        const bytes = await deps.repo.readCoverIfToken(id, token);
        if (!(await ready())) return { ...result, stopped }; // hidden during the read
        const hash = bytes ? await deps.encode(bytes) : null;
        if (ended()) return { ...result, stopped };
        if (hash === null) result.skipped++;
        else hashes.push({ id, blurHash: hash, token });
      }
      let written: number[] = [];
      // Hidden while the commit waited for the lock: write nothing, wait until visible, retry.
      for (let deferred = true; deferred;) {
        if (!(await ready())) return { ...result, stopped };
        deferred = false;
        written = await deps.repo.setBlurHashesIfCoversUnchanged(hashes, {
          stillWanted: () => {
            if (ended()) return false;
            if (deps.isHidden?.()) return !(deferred = true);
            return true;
          },
        });
      }
      if (ended()) return { ...result, written: result.written + written.length, stopped };
      result.written += written.length;
      result.skipped += hashes.length - written.length;
    }
  };

  const done = run()
    .catch((e: unknown) => {
      console.warn('Blurhash backfill stopped', e);
      stopped ??= 'error';
      return { ...result, stopped };
    })
    .finally(() => {
      unsubscribe();
      abort.abort(); // releases any wait still registered
    });
  return { stop: () => end('stop'), done };
}

/** Browser scheduling for `startBlurHashBackfill`: idle callback (timer fallback), visibility. */
export const browserBackfillScheduling = {
  isHidden: (): boolean => typeof document !== 'undefined' && document.visibilityState === 'hidden',
  idle: (signal: AbortSignal): Promise<void> =>
    new Promise((resolve) => {
      if (signal.aborted) return resolve();
      const finish = () => {
        signal.removeEventListener('abort', onAbort);
        resolve();
      };
      let onAbort: () => void;
      if (typeof requestIdleCallback === 'function') {
        const handle = requestIdleCallback(finish, { timeout: 2000 });
        onAbort = () => {
          cancelIdleCallback(handle);
          finish();
        };
      } else {
        const handle = setTimeout(finish, 50);
        onAbort = () => {
          clearTimeout(handle);
          finish();
        };
      }
      signal.addEventListener('abort', onAbort, { once: true });
    }),
  visible: (signal: AbortSignal): Promise<void> =>
    new Promise((resolve) => {
      if (signal.aborted || !browserBackfillScheduling.isHidden()) {
        return resolve();
      }
      const finish = () => {
        document.removeEventListener('visibilitychange', onChange);
        signal.removeEventListener('abort', finish);
        resolve();
      };
      const onChange = () => {
        if (!browserBackfillScheduling.isHidden()) finish();
      };
      document.addEventListener('visibilitychange', onChange);
      signal.addEventListener('abort', finish, { once: true });
    }),
};
