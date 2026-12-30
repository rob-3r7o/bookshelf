// When the library is synced by itself (plans/sync/automatic.md): in the foreground, after changes and
// when the app is opened or seen again. One timer; how it is done is sync-store.ts, and what the
// reader has agreed to auto-pref.ts. Loaded only for who has agreed. No Dart counterpart.
import type { StoreApi } from 'zustand/vanilla';
import type { Library } from '../../core/helpers/backup/backup-general';
import { copyRevision } from '../../resources/content-revision';
import { readKept } from '../account/account-device';
import type { LibraryJobState } from '../library-job-store';
import { isEditing, watchEditors } from '../open-editors';
import {
  AUTO_SYNC_KEY,
  keepAutoSync,
  readAutoSync,
  watchAutoSync,
  type AutoSync,
} from './auto-pref';
import { COPY_SCHEMA } from './sync-state';
import type { SyncOutcome, SyncStoreState } from './sync-store';

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;
/** So long after the last change, and at the latest so long after the first. */
const AFTER_CHANGE = MINUTE;
const AFTER_FIRST_CHANGE = 10 * MINUTE;
/** From one attempt to the next, whatever the reason; the second after one that saved. */
const BETWEEN = 5 * MINUTE;
const AFTER_SAVE = 10 * MINUTE;
/**
 * The most that a device asks the server by itself in a day (UTC), whatever for: each request counts
 * (server/sync-protocol.ts says why). Up to `ASKS_BY_LOOKING` while nothing was changed here, so that
 * there is something left for what will be. An attempt begins only when an ordinary one has room.
 */
export const ASKS_A_DAY = 40;
export const ASKS_BY_LOOKING = 20;
const ASKS_OF_ONE = 3; // What is online, that copy, and a save.
/** After an attempt that did not get through; after the last of them only with a new reason. */
const AGAIN = [5 * MINUTE, 15 * MINUTE, 60 * MINUTE] as const;

/** `kept`: another tab has changed what is agreed to. */
export type PageEvent = 'shown' | 'hidden' | 'online' | 'kept';

/** What the scheduler needs of the page; the tests bring a clock of their own. */
export interface AutoSyncPage {
  isVisible: () => boolean;
  isOnline: () => boolean;
  watch: (listener: (event: PageEvent) => void) => () => void;
  /** Returns what cancels it. */
  later: (ms: number, work: () => void) => () => void;
}

export const browserPage: AutoSyncPage = {
  isVisible: () => document.visibilityState === 'visible',
  isOnline: () => navigator.onLine,
  watch(listener) {
    const seen = () => listener(browserPage.isVisible() ? 'shown' : 'hidden');
    const online = () => listener('online');
    const kept = ({ key }: StorageEvent) => {
      if (key === AUTO_SYNC_KEY || key === null) listener('kept');
    };
    document.addEventListener('visibilitychange', seen);
    window.addEventListener('online', online);
    window.addEventListener('storage', kept);
    return () => {
      document.removeEventListener('visibilitychange', seen);
      window.removeEventListener('online', online);
      window.removeEventListener('storage', kept);
    };
  },
  later(ms, work) {
    const timer = setTimeout(work, ms);
    return () => clearTimeout(timer);
  },
};

const dayOf = (at: number) => Math.floor(at / DAY);

const midnight = (at: number) => (dayOf(at) + 1) * DAY;
const askedOn = ({ asked }: AutoSync, at: number) => (asked?.day === dayOf(at) ? asked.count : 0);
/** The more it has asked, the longer it waits: so what it may ask lasts for the day. */
const waitAfter = (asked: number) => BETWEEN * Math.max(1, asked);

function failed(auto: AutoSync, at: number): AutoSync {
  const fails = (auto.fails ?? 0) + 1;
  return {
    ...auto,
    open: undefined,
    fails,
    next: at + AGAIN[Math.min(fails, AGAIN.length) - 1]!,
  };
}

/** The library is shown: from here on. Returns what ends it. */
export function startAutoSync({
  lib,
  store,
  jobs,
  page = browserPage,
  onAttention,
}: {
  lib: Library;
  store: StoreApi<SyncStoreState>;
  jobs: Pick<StoreApi<LibraryJobState>, 'getState' | 'subscribe'>;
  page?: AutoSyncPage;
  /** Something has come up that the reader has to decide. */
  onAttention: () => void;
}): () => void {
  const now = () => lib.now?.() ?? Date.now();
  /** The app was opened, was seen again or went online: that stays a reason until it has looked. */
  let look = true;
  /** What was changed here since both sides said the same. */
  let change: { first: number; last: number } | null = null;
  /** It did not get through, or cannot be written down: nothing more before there is a new reason. */
  let rests = false;
  /** It is known what was changed here before. */
  let ready = false;
  let running = false;
  /** The last change while it ran. */
  let touched: number | null = null;
  let stopped = false;
  let cancelTimer: (() => void) | undefined;

  const before = readAutoSync();
  // This app is newer than the one that could not read the online copy.
  if (before?.attention === 'newer' && before.schema !== COPY_SCHEMA)
    keepAutoSync({ ...before, attention: undefined, schema: undefined });

  /** Runs, sets the timer, or waits for whatever is in the way: all of that calls this again. */
  function evaluate() {
    cancelTimer?.();
    cancelTimer = undefined;
    if (stopped || running || !ready || rests) return;
    const auto = readAutoSync();
    if (!auto || auto.off || auto.attention || !page.isVisible() || !page.isOnline()) return;
    if (isEditing() || jobs.getState().job !== null || store.getState().running !== null) return;
    if (readKept()?.accountId !== auto.account) return;
    if (auto.open !== undefined) {
      // The page was closed in the middle, or what came of it could not be written down.
      if (!keepAutoSync(failed(auto, auto.open))) rests = true;
      return; // What is kept has changed: that calls this again.
    }
    const at = now();
    if (!change && !look) return;
    // Later than now, or further away than a day: the clock was wrong then.
    if (change && change.last > at) change = { first: at, last: at };
    const next = auto.next !== undefined && auto.next - at <= DAY ? auto.next : 0;
    const asked = askedOn(auto, at);
    const isLook = !change && !auto.fails;
    const last = store.getState().same?.at ?? 0;
    const wanted =
      asked + ASKS_OF_ONE > (isLook ? ASKS_BY_LOOKING : ASKS_A_DAY)
        ? midnight(at)
        : isLook
          ? last > at
            ? at
            : last + waitAfter(asked)
          : !change || look
            ? at
            : Math.min(change.last + AFTER_CHANGE, change.first + AFTER_FIRST_CHANGE);
    const due = Math.max(wanted, next);
    if (due > at) cancelTimer = page.later(due - at, evaluate);
    else void run(auto, at);
  }

  async function run(auto: AutoSync, started: number) {
    running = true;
    touched = null;
    // Before anything is asked: also when the page is closed or loaded again meanwhile.
    if (!keepAutoSync({ ...auto, open: started, next: started + BETWEEN })) {
      running = false;
      rests = true;
      return;
    }
    store.getState().follow(auto.account);
    const { link } = auto;
    const outcome = await store
      .getState()
      .syncItself({ link, mayAsk: () => mayAsk(link), mayJoin });
    settle(started, outcome);
    running = false;
    // Whatever was written here meanwhile, also by the exchange itself.
    if (touched !== null || outcome?.kind === 'done') void changed(touched ?? now());
    evaluate();
  }

  /**
   * Writes down how it ended. Where that is refused it stays open, and has failed. Null, undefined: it
   * was ended, or something else came first.
   */
  function settle(started: number, outcome: SyncOutcome | null | undefined) {
    const kept = readAutoSync();
    if (kept?.open !== started) return;
    const auto = { ...kept, open: undefined };
    if (kept.attention || !outcome) {
      keepAutoSync(auto);
      if (outcome) onAttention();
      return;
    }
    switch (outcome.kind) {
      case 'done': {
        look = false;
        const wait = Math.max(
          outcome.sent ? AFTER_SAVE : BETWEEN,
          waitAfter(askedOn(kept, started)) / 2,
        );
        keepAutoSync({ ...auto, fails: 0, next: started + wait });
        return;
      }
      case 'off': // Another start of syncing, to which nobody has agreed here.
        keepAutoSync(null);
        return;
      case 'elsewhere': // It may fail there: looked at again after the usual pause.
        keepAutoSync(auto);
        return;
      case 'too-many':
        keepAutoSync({ ...auto, fails: 0, next: midnight(now()) });
        return;
      default: {
        const after = failed(auto, now());
        rests = after.fails! > AGAIN.length;
        keepAutoSync(after);
      }
    }
  }

  /** Each request is written down before it is made: what cannot be is not made. */
  function mayAsk(link: string): boolean {
    const auto = readAutoSync();
    if (!auto || auto.off || auto.link !== link) {
      store.getState().stopItself();
      return false;
    }
    const at = now();
    const count = askedOn(auto, at);
    return (
      count < ASKS_A_DAY && keepAutoSync({ ...auto, asked: { day: dayOf(at), count: count + 1 } })
    );
  }

  /** The server gives out ten names a day for all devices: by itself this one takes one of them. */
  function mayJoin(): boolean {
    const auto = readAutoSync();
    const today = dayOf(now());
    return auto !== null && auto.joined !== today && keepAutoSync({ ...auto, joined: today });
  }

  /** What an exchange has written here is no change: the store knows the revision it left. */
  async function changed(at: number) {
    const revision = await copyRevision(lib.db).catch(() => null);
    if (stopped) return;
    if (running) {
      touched = at;
      return;
    }
    const { same } = store.getState();
    if (same !== null && same.revision === revision) change = null;
    else {
      change = { first: change?.first ?? at, last: at };
      rests = false;
    }
    evaluate();
  }

  function agreed() {
    const auto = readAutoSync();
    if (!auto || auto.off) store.getState().stopItself();
    evaluate();
  }

  const ends = [
    page.watch((event) => {
      if (event === 'kept') return agreed();
      if (event === 'hidden') store.getState().stopItself();
      else {
        look = true;
        rests = false;
      }
      evaluate();
    }),
    watchEditors(() => {
      if (isEditing()) store.getState().stopItself();
      evaluate();
    }),
    watchAutoSync(agreed),
    jobs.subscribe(({ job }) => {
      if (job) store.getState().stopItself();
      evaluate();
    }),
    lib.events.subscribe(() => {
      if (running) touched = now();
      else void changed(now());
    }),
    store.subscribe((state, before) => {
      if (running || !ready) return;
      if (state.same !== null && state.same !== before.same) {
        // "Sync now" has just done all of it.
        look = false;
        rests = false;
        void changed(state.same.at);
      } else evaluate();
    }),
  ];
  void store
    .getState()
    .refresh()
    .then(() => {
      const { same } = store.getState();
      ready = true;
      // Also what was changed before the page was loaded, or while the switch was off.
      return changed(same?.at ?? now());
    });
  return () => {
    stopped = true;
    cancelTimer?.();
    ends.forEach((end) => end());
    store.getState().stopItself();
  };
}
