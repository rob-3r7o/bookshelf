// "Download missing covers" (plans/phase-3.md contract 11; plans/phase-5a.md contract 9). Port of
// lib/logic/cubit/book_cubit.dart: BookCubit.downloadCoverByISBN, and the loop of
// DownloadMissingCoversScreen.
// Deviations: 4 requests at a time (Dart 20; the browser's per-host limit), the cover is validated
// and stored in the storage format (contract 10), and the write is conditional: a book with a changed
// ISBN, given a cover, deleted or restored meanwhile is skipped; same-ISBN edits stay eligible.
// Open Library's limit (100 covers by ISBN every 5 minutes) pauses the run instead of failing the
// rest of the books. A book added from Open Library is asked for by its edition id first, which the
// limit does not count, and by ISBN only when that has no cover. Like Dart, `date_modified` is unchanged.
// With the reader's switch on, shops are asked by ISBN too (covers/missing-shop-download.ts).
import { withShops, type ShopSwitch } from './covers/missing-shop-download';
import {
  downloadCover,
  type CoverDownloadResult,
  type CoverTarget,
  type DownloadedCover,
} from './open-library/download-cover';
import { prepareDownloadedCover, type PreparedCover } from './open-library/prepare-cover';
import { ConnectivityService } from '../resources/connectivity-service';
import type { LibraryEvents } from '../resources/library-events';
import type { Repository } from '../resources/repository';
import { editionIdFromKey, isPlausibleIsbn, normalizeIsbn } from '../resources/open-library-ids';

export const MISSING_COVERS_CONCURRENCY = 4;
/** Open Library counts requests over 5 minutes. */
export const THROTTLE_WAIT_MS = 5 * 60_000;
/** This many network errors in a row mean "blocked" (a 403 without CORS headers) or offline. */
export const NETWORK_ERRORS_BEFORE_PAUSE = 4;

export interface MissingCoversWait {
  reason: 'throttled' | 'offline';
  /** When it goes on by itself (`Date.now()` time); null: not before `continueNow`. */
  until: number | null;
}

export interface MissingCoversProgress {
  /** Books with a final outcome (every one below), out of `total`. */
  done: number;
  total: number;
  /** Books of the run asked for by ISBN: what the limit counts. */
  lookups: number;
  /** Covers written. */
  found: number;
  /** Open Library has no cover for the edition or the ISBN. */
  notFound: number;
  /** No usable ISBN or edition id, or the book changed meanwhile. */
  skipped: number;
  /** Network, server or image errors. */
  failed: number;
  /** Ids of the covers written, newest first. */
  written: readonly number[];
  wait: MissingCoversWait | null;
}

export type MissingCoversEnd = 'finished' | 'cancelled' | 'restored';
export type MissingCoversResult = MissingCoversProgress & { ended: MissingCoversEnd };

export interface MissingCoversDeps {
  repo: Pick<Repository, 'listBooksMissingCovers' | 'setCoverIfStillMissing'>;
  events: Pick<LibraryEvents, 'subscribe'>;
  connectivity: Pick<ConnectivityService, 'isOnline' | 'subscribe'>;
  download: (target: CoverTarget, signal: AbortSignal) => Promise<CoverDownloadResult>;
  prepare: (cover: DownloadedCover) => Promise<PreparedCover>;
  concurrency?: number;
}

export interface MissingCoversRun {
  /** Rejects only when the books can't be listed. */
  readonly done: Promise<MissingCoversResult>;
  /** Adds books to this run (an import meanwhile). False when it has ended: start a new one. */
  append(ids: readonly number[]): boolean;
  /** Ends a wait early. */
  continueNow(): void;
  cancel(): void;
}

type Item = Awaited<ReturnType<Repository['listBooksMissingCovers']>>[number];
type Outcome = 'found' | 'notFound' | 'skipped' | 'failed';
/**
 * `network`: maybe blocked or offline, so not final yet. `tryIsbn`: the edition has no usable cover,
 * the ISBN may have one.
 */
type Attempt = Outcome | 'tryIsbn' | 'throttled' | 'network' | 'ended';

/** What to ask for a book's cover with, in order; each is null when the book has none. */
export function coverLookups(book: { isbn: string | null; olid: string | null }): {
  edition: string | null;
  isbn: string | null;
} {
  const isbn = book.isbn === null ? '' : normalizeIsbn(book.isbn);
  return { edition: editionIdFromKey(book.olid), isbn: isPlausibleIsbn(isbn) ? isbn : null };
}

/**
 * One run over the books without a cover (all of them, or `ids`). Every book stays pending until
 * it has a final outcome. When Open Library throttles, requests in flight finish, the throttled
 * books go back to pending, and the run goes on after 5 minutes; if it is throttled again before
 * any other answer, it waits for `continueNow`. A committed restore ends the run. The books of an
 * undone import leave it, unless they have their outcome already.
 */
export function startMissingCovers(
  deps: MissingCoversDeps,
  opts: {
    ids?: readonly number[];
    onProgress?: (progress: Readonly<MissingCoversProgress>) => void;
  } = {},
): MissingCoversRun {
  const abort = new AbortController();
  let ended: MissingCoversEnd | null = null;
  let endWait: (() => void) | null = null;
  const progress: MissingCoversProgress = {
    done: 0,
    total: 0,
    lookups: 0,
    found: 0,
    notFound: 0,
    skipped: 0,
    failed: 0,
    written: [],
    wait: null,
  };
  const report = () => {
    if (ended === null) opts.onProgress?.({ ...progress });
  };
  const end = (why: MissingCoversEnd) => {
    if (ended !== null) return;
    ended = why;
    progress.wait = null;
    abort.abort();
    endWait?.();
  };
  const unsubscribe = deps.events.subscribe((event) => {
    if (event.kind === 'all') end('restored');
    else if (event.undone) forget(event.ids ?? []);
  });

  const pending: Item[] = [];
  /** Books of an undone import. */
  const gone = new Set<number>();
  /** Books whose edition has no cover: they are not asked for by edition again after a pause. */
  const editionTried = new Set<number>();
  const needsIsbn = (item: Item) => {
    const { edition, isbn } = coverLookups(item);
    return isbn !== null && (edition === null || editionTried.has(item.id));
  };
  /** Every book of this run: one appended twice is not tried twice. */
  const known = new Set<number>();
  /** By edition first: what the limit does not count must not wait for it. */
  const inOrder = (a: Item, b: Item) => Number(needsIsbn(a)) - Number(needsIsbn(b)) || a.id - b.id;
  const list = async (ids: readonly number[] | undefined) => {
    const items = await deps.repo.listBooksMissingCovers(ids);
    for (const item of items) {
      if (known.has(item.id) || gone.has(item.id)) continue;
      known.add(item.id);
      pending.push(item);
      progress.total++;
      if (needsIsbn(item)) progress.lookups++;
    }
    pending.sort(inOrder);
    report();
  };
  // A cancelled run ends normally, also when its listing fails.
  let listing: Promise<void> = list(opts.ids).catch((e: unknown) => {
    if (ended === null) throw e;
  });

  const leave = (item: Item) => {
    progress.total--;
    if (needsIsbn(item)) progress.lookups--;
  };
  /** Back to pending, unless it is gone meanwhile. */
  const putBack = (items: readonly Item[]) => {
    for (const item of items) {
      if (gone.has(item.id)) leave(item);
      else pending.push(item);
    }
  };
  const forget = (ids: readonly number[]) => {
    for (const id of ids) gone.add(id);
    putBack(pending.splice(0));
    report();
    if (pending.length === 0) endWait?.(); // there is nothing left to wait for
  };

  const finish = (item: Item, outcome: Outcome) => {
    if (gone.has(item.id)) leave(item);
    else {
      progress[outcome]++;
      progress.done++;
      if (outcome === 'found') progress.written = [item.id, ...progress.written];
    }
    report();
  };

  const attempt = async (item: Item, byIsbn: boolean): Promise<Attempt> => {
    const { edition, isbn } = coverLookups(item);
    try {
      const res = await deps.download(byIsbn ? { isbn } : { edition }, abort.signal);
      if (ended !== null) return 'ended';
      const unusable =
        res.kind === 'not-found' ||
        (res.kind === 'error' && (res.reason === 'bad-data' || res.reason === 'server'));
      if (unusable && !byIsbn && isbn !== null) return 'tryIsbn';
      if (res.kind === 'not-found') return 'notFound';
      if (res.kind === 'error') {
        if (res.reason === 'throttled') return 'throttled';
        return res.reason === 'network' || res.reason === 'timeout' ? 'network' : 'failed';
      }
      const prepared = await deps.prepare(res);
      if (ended !== null) return 'ended';
      const written = await deps.repo.setCoverIfStillMissing(
        item.id,
        {
          isbn: item.isbn,
          ...(byIsbn ? {} : { olid: item.olid }),
          coversGeneration: item.generation,
        },
        prepared.bytes,
        prepared.blurHash,
        { stillWanted: () => ended === null },
      );
      if (written === 'cancelled') return 'ended';
      return written === 'written' ? 'found' : 'skipped';
    } catch (e) {
      if (ended !== null) return 'ended';
      console.warn('Missing cover download failed', e);
      return 'failed';
    }
  };

  /** Works on the pending books until there are none, or a reason to pause. */
  const pass = async () => {
    let pause: MissingCoversWait['reason'] | null = null;
    /**
     * Requests by ISBN (true) or by edition (false) that got a real answer: that kind is not blocked.
     * One says nothing about the other, only ISBNs are limited.
     */
    const answered = new Set<boolean>();
    /** The kind of request that led to the pause. */
    let pausedBy = false;
    /** Orders the starts and ends of requests. */
    let step = 0;
    /** Books whose request failed on the network, and when. */
    let unsure: { item: Item; byIsbn: boolean; failedAt: number }[] = [];
    const again: Item[] = [];
    const worker = async () => {
      while (ended === null && pause === null) {
        const item = pending.shift();
        if (!item) return;
        const lookups = coverLookups(item);
        if (lookups.edition === null && lookups.isbn === null) {
          finish(item, 'skipped');
          continue;
        }
        const startedAt = ++step;
        const byIsbn = needsIsbn(item);
        const outcome = await attempt(item, byIsbn);
        // `end` may have been called while waiting; a cover already committed still counts.
        if (outcome === 'ended') return;
        if (outcome === 'throttled') {
          again.push(item);
          if (pause === null) pausedBy = byIsbn;
          pause ??= 'throttled';
        } else if (outcome === 'network') {
          unsure.push({ item, byIsbn, failedAt: ++step });
          if (pause === null) pausedBy = byIsbn;
          if (!deps.connectivity.isOnline) pause = 'offline';
          else if (unsure.filter((u) => u.byIsbn === byIsbn).length >= NETWORK_ERRORS_BEFORE_PAUSE)
            pause ??= 'throttled';
        } else {
          answered.add(byIsbn);
          // Requests get through again, so what failed before this one was sent was no block. A slow
          // answer to an older request proves nothing.
          if (pause === null) {
            const isOver = (u: (typeof unsure)[number]) =>
              u.byIsbn === byIsbn && u.failedAt < startedAt;
            for (const u of unsure) if (isOver(u)) finish(u.item, 'failed');
            unsure = unsure.filter((u) => !isOver(u));
          }
          if (outcome === 'tryIsbn') {
            // At the end: the editions of the other books come first.
            editionTried.add(item.id);
            progress.lookups++;
            putBack([item]);
            report();
          } else finish(item, outcome);
        }
      }
    };
    const n = Math.max(1, deps.concurrency ?? MISSING_COVERS_CONCURRENCY);
    await Promise.all(Array.from({ length: n }, worker));
    if (pause === null) for (const u of unsure) finish(u.item, 'failed');
    else again.push(...unsure.map((u) => u.item));
    putBack(again);
    pending.sort(inOrder);
    return {
      pause: pause as MissingCoversWait['reason'] | null,
      answered: answered.has(pausedBy),
    };
  };

  /** Resolves with false when `continueNow` cut a timed wait short. */
  const waitFor = (wait: MissingCoversWait): Promise<boolean> =>
    new Promise((resolve) => {
      let timer: ReturnType<typeof setTimeout> | undefined;
      let unsubscribeOnline: (() => void) | undefined;
      endWait = () => {
        endWait = null;
        clearTimeout(timer);
        unsubscribeOnline?.();
        progress.wait = null;
        report();
        resolve(wait.until === null || Date.now() >= wait.until);
      };
      progress.wait = wait;
      if (wait.until !== null) {
        // By the clock, in short steps: timers stop while a phone sleeps.
        const until = wait.until;
        const check = () => {
          const left = until - Date.now();
          if (left <= 0) endWait?.();
          else timer = setTimeout(check, Math.min(left, 5_000));
        };
        check();
      }
      if (wait.reason === 'offline')
        unsubscribeOnline = deps.connectivity.subscribe(() => {
          if (deps.connectivity.isOnline) endWait?.();
        });
      report();
      // Back online while the last requests were finishing: no event will come.
      if (wait.reason === 'offline' && deps.connectivity.isOnline) endWait?.();
    });

  const run = async (): Promise<MissingCoversResult> => {
    let resumedFromThrottle = false;
    for (;;) {
      for (let seen; seen !== listing;) await (seen = listing);
      if (ended !== null) break;
      if (pending.length === 0) {
        ended = 'finished';
        break;
      }
      const { pause, answered } = await pass();
      if (ended !== null) break;
      if (pause === null) {
        if (answered) resumedFromThrottle = false;
        continue;
      }
      if (pending.length === 0) continue; // all gone: nothing to wait for
      const again = pause === 'throttled' && resumedFromThrottle && !answered;
      const waited = await waitFor({
        reason: pause,
        until: pause === 'offline' || again ? null : Date.now() + THROTTLE_WAIT_MS,
      });
      resumedFromThrottle = pause === 'throttled' && waited;
    }
    return { ...progress, ended: ended ?? 'finished' };
  };

  return {
    done: run().finally(() => {
      end('finished'); // after a failure to list
      unsubscribe();
    }),
    append(ids) {
      if (ended !== null) return false;
      const wanted = [...ids];
      const before = listing;
      listing = before.then(() =>
        list(wanted).catch((e: unknown) => console.warn('Books not added to the cover run', e)),
      );
      listing.catch(() => undefined); // `done` reports a failure of the first listing
      return true;
    },
    continueNow: () => endWait?.(),
    cancel: () => end('cancelled'),
  };
}

/** The browser's dependencies: Open Library (and the shops), storage format and blurhash. */
export function browserMissingCoversDeps(
  repo: MissingCoversDeps['repo'],
  events: MissingCoversDeps['events'],
  shops: ShopSwitch,
): MissingCoversDeps {
  return {
    repo,
    events,
    connectivity: new ConnectivityService(),
    download: withShops((target, signal) => downloadCover(target, { signal }), shops),
    prepare: prepareDownloadedCover,
  };
}
