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
  /** Resolves when the browser is idle; called before every batch (yields the main thread). */
  idle: () => Promise<void>;
  /** Resolves when the page is visible (at once if it is). */
  visible: () => Promise<void>;
  batchSize?: number;
}

export interface BackfillResult {
  written: number;
  skipped: number;
  /** Why it ended early; absent when every listed book was handled. */
  stopped?: 'stop' | 'restore' | 'error';
}

export interface BackfillRun {
  stop: () => void;
  done: Promise<BackfillResult>;
}

/**
 * Keyset traversal by id: each batch lists books after the last one handled, so a book whose image
 * fails to decode is skipped for this run and never blocks later ones. Stops on `stop()`, on a
 * restore (an 'all' event) and on a repository failure; checks for that after each decode and
 * again before committing. The repository writes only if each cover is still the one read.
 */
export function startBlurHashBackfill(deps: BackfillDeps): BackfillRun {
  const batchSize = deps.batchSize ?? 20;
  let stopped: BackfillResult['stopped'];
  const unsubscribe = deps.events.subscribe((event) => {
    if (event.kind === 'all') stopped ??= 'restore';
  });
  const result: BackfillResult = { written: 0, skipped: 0 };

  const run = async (): Promise<BackfillResult> => {
    let afterId = 0;
    for (;;) {
      await deps.idle();
      await deps.visible();
      if (stopped) return { ...result, stopped };
      const batch = await deps.repo.listBooksMissingBlurHash(afterId, batchSize);
      if (batch.length === 0) return result;
      afterId = batch[batch.length - 1]!.id;
      const hashes: { id: number; blurHash: string; token: CoverToken }[] = [];
      for (const { id, token } of batch) {
        if (stopped) return { ...result, stopped };
        const bytes = await deps.repo.readCoverIfToken(id, token);
        const hash = bytes ? await deps.encode(bytes) : null;
        if (stopped) return { ...result, stopped };
        if (hash === null) result.skipped++;
        else hashes.push({ id, blurHash: hash, token });
      }
      if (stopped) return { ...result, stopped };
      const written = await deps.repo.setBlurHashesIfCoversUnchanged(hashes);
      result.written += written.length;
      result.skipped += hashes.length - written.length;
    }
  };

  const done = run()
    .catch((e: unknown) => {
      console.warn('Blurhash backfill stopped', e);
      return { ...result, stopped: 'error' as const };
    })
    .finally(unsubscribe);
  return {
    stop: () => {
      stopped ??= 'stop';
    },
    done,
  };
}

/** Browser scheduling for `startBlurHashBackfill`: idle callback (timer fallback), visibility. */
export const browserBackfillScheduling = {
  idle: (): Promise<void> =>
    new Promise((resolve) => {
      if (typeof requestIdleCallback === 'function') {
        requestIdleCallback(() => resolve(), { timeout: 2000 });
      } else {
        setTimeout(resolve, 50);
      }
    }),
  visible: (): Promise<void> =>
    new Promise((resolve) => {
      if (typeof document === 'undefined' || document.visibilityState !== 'hidden') {
        resolve();
        return;
      }
      const onChange = () => {
        if (document.visibilityState === 'hidden') return;
        document.removeEventListener('visibilitychange', onChange);
        resolve();
      };
      document.addEventListener('visibilitychange', onChange);
    }),
};
