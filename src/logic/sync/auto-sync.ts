// When the library is synced by itself (plans/sync/automatic.md): in the foreground, after changes and
// when the app is opened or seen again. One timer; how it is done is sync-store.ts, and what the
// reader has agreed to auto-pref.ts. Loaded only for who has agreed. No Dart counterpart.
import { WEB_SCHEMA_VERSION } from '../../database/web-migrations';
import type { StoreApi } from 'zustand/vanilla';
import type { Library } from '../../core/helpers/backup/backup-general';
import { contentRevision } from '../../resources/content-revision';
import { readKept } from '../account/account-device';
import type { LibraryJobState } from '../library-job-store';
import { isEditing, watchEditors } from '../open-editors';
import { keepAutoSync, readAutoSync, watchAutoSync, type AutoSync } from './auto-pref';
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
 * When nothing was changed here it only looks for what other devices have sent: each time after twice
 * the wait, until one of them has, and so often a day (server/sync-protocol.ts says why).
 */
const LONGEST_WAIT = 120 * MINUTE;
export const LOOKS_A_DAY = 10;
/** After an attempt that did not get through; after the last of them only with a new reason. */
const AGAIN = [5 * MINUTE, 15 * MINUTE, 60 * MINUTE] as const;

export type PageEvent = 'shown' | 'hidden' | 'online';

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
    document.addEventListener('visibilitychange', seen);
    window.addEventListener('online', online);
    return () => {
      document.removeEventListener('visibilitychange', seen);
      window.removeEventListener('online', online);
    };
  },
  later(ms, work) {
    const timer = setTimeout(work, ms);
    return () => clearTimeout(timer);
  },
};

const dayOf = (at: number) => Math.floor(at / DAY);

function nextLook({ looks }: AutoSync, at: number): number {
  const today = dayOf(at);
  if (looks?.day !== today) return at;
  return looks.count < LOOKS_A_DAY ? Math.min(looks.next, at + LONGEST_WAIT) : (today + 1) * DAY;
}
function oneMoreLook({ looks }: AutoSync, at: number): NonNullable<AutoSync['looks']> {
  const day = dayOf(at);
  const last = looks?.day === day ? looks : null;
  const wait = last ? Math.min(last.wait * 2, LONGEST_WAIT) : BETWEEN;
  return { day, count: (last?.count ?? 0) + 1, wait, next: at + wait };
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
  /** The app was opened, was seen again or went online. */
  let look = false;
  /** What was changed here since both sides said the same. */
  let change: { first: number; last: number } | null = null;
  /** It did not get through: nothing more before there is a new reason. */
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
  if (before?.attention === 'newer' && before.schema !== WEB_SCHEMA_VERSION)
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
    const at = now();
    if (!change && !look) return;
    // Later than now, or further away than a day: the clock was wrong then.
    if (change && change.last > at) change = { first: at, last: at };
    const next = auto.next !== undefined && auto.next - at <= DAY ? auto.next : 0;
    const wanted = !change
      ? nextLook(auto, at)
      : look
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
    const looks = change ? auto.looks : oneMoreLook(auto, started);
    if (!keepAutoSync({ ...auto, next: started + BETWEEN, ...(looks && { looks }) })) {
      running = false;
      rests = true;
      return;
    }
    store.getState().follow(auto.account);
    const outcome = await store.getState().syncItself({ link: auto.link, mayJoin });
    settle(auto, started, outcome);
    running = false;
    // Whatever was written here meanwhile, also by the exchange itself.
    if (touched !== null || outcome?.kind === 'done') void changed(touched ?? now());
    evaluate();
  }

  /** Null, undefined: it was ended, or something else came first. */
  function settle(auto: AutoSync, started: number, outcome: SyncOutcome | null | undefined) {
    const kept = readAutoSync();
    if (!outcome || kept?.link !== auto.link) return;
    if (kept.attention) {
      onAttention();
      return;
    }
    switch (outcome.kind) {
      case 'done': {
        look = false;
        const next = started + (outcome.sent ? AFTER_SAVE : BETWEEN);
        // Another device is in use: it looks again soon.
        const looks = outcome.received &&
          kept.looks && { ...kept.looks, wait: BETWEEN, next: started + BETWEEN };
        keepAutoSync({ ...kept, fails: 0, next, ...(looks && { looks }) });
        return;
      }
      case 'off': // Another start of syncing, to which nobody has agreed here.
        keepAutoSync(null);
        return;
      case 'elsewhere':
        rests = true;
        return;
      case 'too-many':
        keepAutoSync({ ...kept, fails: 0, next: (dayOf(now()) + 1) * DAY });
        return;
      default: {
        const fails = (kept.fails ?? 0) + 1;
        rests = fails > AGAIN.length;
        const wait = AGAIN[Math.min(fails, AGAIN.length) - 1]!;
        keepAutoSync({ ...kept, fails, next: now() + wait });
      }
    }
  }

  /** The server gives out ten names a day for all devices: by itself this one takes one of them. */
  function mayJoin(): boolean {
    const auto = readAutoSync();
    const today = dayOf(now());
    return auto !== null && auto.joined !== today && keepAutoSync({ ...auto, joined: today });
  }

  /** What an exchange has written here is no change: the store knows the revision it left. */
  async function changed(at: number) {
    const revision = await contentRevision(lib.db).catch(() => null);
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

  const ends = [
    page.watch((event) => {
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
    watchAutoSync(() => {
      const auto = readAutoSync();
      if (!auto || auto.off) store.getState().stopItself();
      evaluate();
    }),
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
      look = same === null || Math.abs(now() - same.at) >= BETWEEN;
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
