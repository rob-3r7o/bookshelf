// A run that asks Open Library about one book after another, with its progress, its pauses (Open
// Library's limit, no connection) and its ends. Two use it: "Download missing covers", which it was
// written for (./download-missing-covers.ts, plans/phase-5a.md contract 9), and "Find missing genres"
// (./missing-genres.ts). No Dart counterpart.
import type { ConnectivityService } from '../resources/connectivity-service';
import type { LibraryEvents } from '../resources/library-events';
import type { ServiceFailure } from '../resources/open-library-service';

/** Open Library counts requests over 5 minutes. */
export const THROTTLE_WAIT_MS = 5 * 60_000;
/** This many network errors in a row mean "blocked" (a 403 without CORS headers) or offline. */
export const NETWORK_ERRORS_BEFORE_PAUSE = 4;

export interface LookupWait {
  reason: 'throttled' | 'offline';
  /** When it goes on by itself (`Date.now()` time); null: not before `continueNow`. */
  until: number | null;
}

export interface LookupProgress {
  /** Books with a final outcome (every one below), out of `total`. */
  done: number;
  total: number;
  /** Books of the run asked for in the way that Open Library limits. */
  lookups: number;
  found: number;
  /** Open Library has nothing for the book. */
  notFound: number;
  /** Nothing to look the book up by, or it changed meanwhile. */
  skipped: number;
  /** Network, server or data errors. */
  failed: number;
  /** Ids of the books something was found for, newest first. */
  written: readonly number[];
  wait: LookupWait | null;
}

export type LookupEnd = 'finished' | 'cancelled' | 'restored';
export type LookupResult = LookupProgress & { ended: LookupEnd };

export type LookupOutcome = 'found' | 'notFound' | 'skipped' | 'failed';
/**
 * `network`: maybe blocked or offline, so not final yet. `askAgain`: there is another way to ask for
 * the same book, which now has its turn. `ended`: the run was over before the answer came.
 */
export type LookupAttempt = LookupOutcome | 'askAgain' | 'throttled' | 'network' | 'ended';

export interface LookupJob<Item extends { id: number }> {
  events: Pick<LibraryEvents, 'subscribe'>;
  connectivity: Pick<ConnectivityService, 'isOnline' | 'subscribe'>;
  /** The books of the run, or those of `ids` among them. */
  list(ids?: readonly number[]): Promise<Item[]>;
  /** False when there is nothing to look the book up by. */
  canAsk(item: Item): boolean;
  /** Whether what is asked next for this book counts towards Open Library's limit. */
  isLimited?(item: Item): boolean;
  /** `isWanted` turns false when the run ends. */
  attempt(
    item: Item,
    run: { signal: AbortSignal; isWanted: () => boolean },
  ): Promise<LookupAttempt>;
  /** Requests at a time; one by default. */
  concurrency?: number;
}

export interface LookupRunOptions {
  ids?: readonly number[];
  onProgress?: (progress: Readonly<LookupProgress>) => void;
}

export interface LookupRun {
  /** Rejects only when the books can't be listed. */
  readonly done: Promise<LookupResult>;
  /** Adds books to this run (an import meanwhile). False when it has ended: start a new one. */
  append(ids: readonly number[]): boolean;
  /** Ends a wait early. */
  continueNow(): void;
  cancel(): void;
}

/** What the reason of a failed request means for a run. */
export const failedAttempt = (reason: ServiceFailure): LookupAttempt =>
  reason === 'throttled'
    ? 'throttled'
    : reason === 'network' || reason === 'timeout'
      ? 'network'
      : 'failed';

/**
 * One run over the books of `job` (all of them, or `ids`). Every book stays pending until
 * it has a final outcome. When Open Library throttles, requests in flight finish, the throttled
 * books go back to pending, and the run goes on after 5 minutes; if it is throttled again before
 * any other answer, it waits for `continueNow`. A committed restore ends the run. The books of an
 * undone import leave it, unless they have their outcome already.
 */
export function startLookupRun<Item extends { id: number }>(
  job: LookupJob<Item>,
  opts: LookupRunOptions = {},
): LookupRun {
  const abort = new AbortController();
  let ended: LookupEnd | null = null;
  let endWait: (() => void) | null = null;
  const progress: LookupProgress = {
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
  const end = (why: LookupEnd) => {
    if (ended !== null) return;
    ended = why;
    progress.wait = null;
    abort.abort();
    endWait?.();
  };
  const unsubscribe = job.events.subscribe((event) => {
    if (event.kind === 'all') end('restored');
    else if (event.undone) forget(event.ids ?? []);
  });

  const pending: Item[] = [];
  /** Books of an undone import. */
  const gone = new Set<number>();
  const isLimited = (item: Item) => job.isLimited?.(item) ?? false;
  /** Every book of this run: one appended twice is not tried twice. */
  const known = new Set<number>();
  /** What the limit does not count must not wait for it. */
  const inOrder = (a: Item, b: Item) => Number(isLimited(a)) - Number(isLimited(b)) || a.id - b.id;
  const list = async (ids: readonly number[] | undefined) => {
    const items = await job.list(ids);
    for (const item of items) {
      if (known.has(item.id) || gone.has(item.id)) continue;
      known.add(item.id);
      pending.push(item);
      progress.total++;
      if (isLimited(item)) progress.lookups++;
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
    if (isLimited(item)) progress.lookups--;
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

  const finish = (item: Item, outcome: LookupOutcome) => {
    if (gone.has(item.id)) leave(item);
    else {
      progress[outcome]++;
      progress.done++;
      if (outcome === 'found') progress.written = [item.id, ...progress.written];
    }
    report();
  };

  const attempt = async (item: Item): Promise<LookupAttempt> => {
    try {
      return await job.attempt(item, { signal: abort.signal, isWanted: () => ended === null });
    } catch (e) {
      if (ended !== null) return 'ended';
      console.warn('A book could not be looked up', e);
      return 'failed';
    }
  };

  /** Works on the pending books until there are none, or a reason to pause. */
  const pass = async () => {
    let pause: LookupWait['reason'] | null = null;
    /**
     * Limited (true) or other (false) requests that got a real answer: that kind is not blocked. One
     * says nothing about the other.
     */
    const answered = new Set<boolean>();
    /** The kind of request that led to the pause. */
    let pausedBy = false;
    /** Orders the starts and ends of requests. */
    let step = 0;
    /** Books whose request failed on the network, and when. */
    let unsure: { item: Item; limited: boolean; failedAt: number }[] = [];
    const again: Item[] = [];
    const worker = async () => {
      while (ended === null && pause === null) {
        const item = pending.shift();
        if (!item) return;
        if (!job.canAsk(item)) {
          finish(item, 'skipped');
          continue;
        }
        const startedAt = ++step;
        const limited = isLimited(item);
        const outcome = await attempt(item);
        // `end` may have been called while waiting; what is written by then still counts.
        if (outcome === 'ended') return;
        if (outcome === 'throttled') {
          again.push(item);
          if (pause === null) pausedBy = limited;
          pause ??= 'throttled';
        } else if (outcome === 'network') {
          unsure.push({ item, limited, failedAt: ++step });
          if (pause === null) pausedBy = limited;
          if (!job.connectivity.isOnline) pause = 'offline';
          else if (
            unsure.filter((u) => u.limited === limited).length >= NETWORK_ERRORS_BEFORE_PAUSE
          )
            pause ??= 'throttled';
        } else {
          answered.add(limited);
          // Requests get through again, so what failed before this one was sent was no block. A slow
          // answer to an older request proves nothing.
          if (pause === null) {
            const isOver = (u: (typeof unsure)[number]) =>
              u.limited === limited && u.failedAt < startedAt;
            for (const u of unsure) if (isOver(u)) finish(u.item, 'failed');
            unsure = unsure.filter((u) => !isOver(u));
          }
          if (outcome === 'askAgain') {
            // In its turn: what is not limited comes first.
            if (isLimited(item)) progress.lookups++;
            putBack([item]);
            report();
          } else finish(item, outcome);
        }
      }
    };
    const n = Math.max(1, job.concurrency ?? 1);
    await Promise.all(Array.from({ length: n }, worker));
    if (pause === null) for (const u of unsure) finish(u.item, 'failed');
    else again.push(...unsure.map((u) => u.item));
    putBack(again);
    pending.sort(inOrder);
    return {
      pause: pause as LookupWait['reason'] | null,
      answered: answered.has(pausedBy),
    };
  };

  /** Resolves with false when `continueNow` cut a timed wait short. */
  const waitFor = (wait: LookupWait): Promise<boolean> =>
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
        unsubscribeOnline = job.connectivity.subscribe(() => {
          if (job.connectivity.isOnline) endWait?.();
        });
      report();
      // Back online while the last requests were finishing: no event will come.
      if (wait.reason === 'offline' && job.connectivity.isOnline) endWait?.();
    });

  const run = async (): Promise<LookupResult> => {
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
        list(wanted).catch((e: unknown) => console.warn('Books not added to the run', e)),
      );
      listing.catch(() => undefined); // `done` reports a failure of the first listing
      return true;
    },
    continueNow: () => endWait?.(),
    cancel: () => end('cancelled'),
  };
}
