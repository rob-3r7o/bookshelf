// Who calls the syncing, and what the account page shows of it (plans/sync/screens.md): one thing at
// a time, over all tabs, and the reader's answers exactly for what was asked. Loaded with the
// account page, or for who syncs automatically (auto-sync.ts). No Dart counterpart.
import { createStore, type StoreApi } from 'zustand/vanilla';
import {
  BackupError,
  withLibraryLock,
  withPageLock,
  type Library,
} from '../../core/helpers/backup/backup-general';
import type { MergeReport } from '../../core/helpers/backup/backup-merge';
import type { MergeChoices } from '../../core/helpers/merge/merge-library';
import { ACCOUNT_KEY, readKept, watchAccount } from '../account/account-device';
import type { LibraryJobState } from '../library-job-store';
import { editorsClosed, isEditing, watchEditors } from '../open-editors';
import { isRecord } from '../persist';
import { keepAutoSync, readAutoSync } from './auto-pref';
import type { ExchangeOptions, Outcome } from './exchange';
import type { PreparedJoin } from './joining';
import type { HeadCovers } from './sync-api';
import {
  areCoversOn,
  COPY_SCHEMA,
  newSyncState,
  readSyncState,
  stopSyncStatement,
  writeSyncStateStatement,
  type SyncMode,
} from './sync-state';

export type SyncOutcome =
  | Outcome
  /** Another tab is at it. */
  | { kind: 'elsewhere' }
  /** The reader has stopped it here. */
  | { kind: 'stopped' }
  /** `preview`: what could not be done because no safety copy could be saved. */
  | { kind: 'failed'; error: unknown; preview?: JoinPreview };

export type SyncTask = 'start' | 'sync' | 'compare' | 'join' | 'stop';

/** What the reader says to a question, with the question as it was shown. */
export type SyncAnswer = Pick<ExchangeOptions, 'mayLeave' | 'choice' | 'goals'>;

/** Here the reader has to decide, or to do something. */
const NEEDS_READER: readonly SyncOutcome['kind'][] = [
  'joining',
  'after-restore',
  'ask-generation',
  'ask-leaving',
  'ask-goals',
  'damaged',
  'newer',
  'too-big',
  'signed-out',
  'another-account',
];

/** The two libraries side by side, before they become one. */
export interface JoinPreview {
  readonly asked: Extract<Outcome, { kind: 'joining' }>;
  readonly prepared: PreparedJoin;
  readonly choices: MergeChoices;
  /** An earlier preview did not count any more: one of the libraries had changed. */
  readonly again: boolean;
  readonly skipSafetyCopy: boolean;
}

export interface SyncStoreState {
  /** Undefined: not read yet. Null: this library is not synced. */
  synced:
    { readonly link: string; readonly account: string; readonly mode: SyncMode } | null | undefined;
  /** What the reader has started. What runs by itself shows only its end, if that. */
  running: SyncTask | null;
  /** When both sides last said the same (ms); known only on this device. */
  lastAt: number | null;
  /** The revision (`copyRevision`) of the library here that is online too, as the last exchange found (`at`). */
  same: { readonly revision: number | null; readonly at: number } | null;
  /**
   * What the server said of the covers when both sides last said the same, new with each exchange. Null:
   * nothing, it is from before them. Undefined: not asked yet.
   */
  covers: SaidOfCovers | null | undefined;
  /** The start of syncing (`link`) whose "Sync automatically" the browser refused to keep. */
  autoRefused: string | null;
  /** What came of the last exchange, until something else is started. */
  outcome: SyncOutcome | null;
  /** The reader has answered, but what was asked about had changed: it is asked anew. */
  askedAgain: boolean;
  preview: JoinPreview | null;
  /** What bringing the two libraries together did. */
  report: MergeReport | null;
  /** Reads what is kept in the library: a restore, say, has changed it since. */
  readonly refresh: () => Promise<void>;
  /** Who is signed in. Whatever runs for somebody else is stopped. */
  readonly follow: (accountId: string | null) => void;
  // Each resolves when it has ended; with false when it did not start (something else is running).
  // They never reject: what went wrong is in `outcome`.
  /** `insteadOf`: the link of another account that the reader has agreed to leave. */
  readonly start: (insteadOf?: string) => Promise<boolean>;
  readonly syncNow: (answer?: SyncAnswer) => Promise<boolean>;
  /**
   * The books stay, here and online. Only what is shown is stopped, not what another tab has started
   * since; `deleted`: whatever belongs to this account, which is no more.
   */
  readonly stop: (deleted?: string) => Promise<boolean>;
  /** After the outcome `joining`: makes the preview. */
  readonly compare: () => Promise<boolean>;
  readonly choose: (choices: MergeChoices) => void;
  readonly closePreview: () => void;
  /** After a failure with a `preview`: shows it again, to be done without a safety copy. */
  readonly withoutCopy: () => void;
  /** As the preview says, and the exchange after it. */
  readonly join: () => Promise<boolean>;
  /**
   * Nobody has pressed anything (auto-sync.ts): shows nothing but `lastAt`, or what the reader has to
   * decide. Null when it was ended; undefined when it did not start.
   */
  readonly syncItself: (
    itself: NonNullable<ExchangeOptions['itself']>,
  ) => Promise<SyncOutcome | null> | undefined;
  /** Ends what runs by itself, and nothing else. */
  readonly stopItself: () => void;
  readonly dismissReport: () => void;
  /** "Not now": the question comes again with the next exchange. */
  readonly dismissOutcome: () => void;
}

/** With the start of syncing that it was said about: this can be another one by now, by another tab. */
export type SaidOfCovers = HeadCovers & { readonly link: string; readonly account: string };

export const SYNC_LOCK_NAME = 'bookshelf:sync';
export const SYNCED_KEY = 'bookshelf:synced:v1';

/** When both sides last said the same (ms), and at which revision of the library here. */
type Same = NonNullable<SyncStoreState['same']>;

/** `link`: another start of syncing, or another library, knows nothing of this. */
function readSame(link: string): Same | null {
  try {
    const kept: unknown = JSON.parse(localStorage.getItem(SYNCED_KEY) ?? 'null');
    if (!isRecord(kept) || kept.link !== link || typeof kept.at !== 'number') return null;
    return { at: kept.at, revision: typeof kept.revision === 'number' ? kept.revision : null };
  } catch {
    return null;
  }
}
function keepSame(kept: (Same & { link: string }) | null) {
  try {
    if (kept) localStorage.setItem(SYNCED_KEY, JSON.stringify(kept));
    else localStorage.removeItem(SYNCED_KEY);
  } catch {
    // Known until the app is closed.
  }
}

/**
 * Taken once for all of a task, at its beginning: a page that is being closed must not ask for it
 * any more (withLibraryLock says why). Without Web Locks (Node tests) the store itself is enough.
 */
async function holdingSyncLock<T>(work: () => Promise<T>): Promise<T | 'elsewhere'> {
  const locks = (globalThis.navigator as Navigator | undefined)?.locks;
  if (!locks) return work();
  const end = await locks.request(SYNC_LOCK_NAME, { ifAvailable: true }, (lock) =>
    lock ? work() : 'elsewhere',
  );
  if (end !== 'elsewhere') return end;
  // Covers are being written (`whileNothingSyncs`): they do not sync the books, and are soon done.
  const isShared = await locks.request(
    SYNC_LOCK_NAME,
    { mode: 'shared', ifAvailable: true },
    (lock) => lock !== null,
  );
  return isShared ? locks.request(SYNC_LOCK_NAME, work) : 'elsewhere';
}
/**
 * For the covers, only while they are written: an exchange would begin again each time. Shared, though
 * there is only one of them (covers-store.ts): so an exchange can tell them from another exchange.
 */
export const whileNothingSyncs = <T>(work: () => Promise<T>): Promise<T> =>
  withPageLock(SYNC_LOCK_NAME, 'shared', work) ?? work();

/** Waits until no form or dialog is open, and begins again when one is opened before it has written. */
async function notWhileEditing<T>(
  signal: AbortSignal,
  work: (signal: AbortSignal) => Promise<T>,
): Promise<T> {
  for (;;) {
    await editorsClosed(signal);
    const opened = new AbortController();
    const stop = watchEditors(() => isEditing() && opened.abort());
    try {
      return await work(AbortSignal.any([signal, opened.signal]));
    } catch (error) {
      if (signal.aborted || !opened.signal.aborted) throw error;
    } finally {
      stop();
    }
  }
}

// With the code that reads and writes backups: only for who syncs, not with the page.
const loadExchange = () => import('./exchange');
const loadJoining = async () => ({
  ...(await import('./joining')),
  ...(await import('./online-copy')),
});

const suggestedChoices = ({ merge }: PreparedJoin): MergeChoices => ({
  answers: merge.matches.suggested,
  goals: 'mine',
});

type Change = Partial<
  Pick<
    SyncStoreState,
    'outcome' | 'askedAgain' | 'preview' | 'report' | 'lastAt' | 'same' | 'covers'
  >
>;

export function createSyncStore(
  lib: Library,
  jobs: Pick<StoreApi<LibraryJobState>, 'getState'>,
): StoreApi<SyncStoreState> {
  let account: string | null = null;
  /** What runs; `done` settles when nothing of it is left. */
  let current: {
    itself: boolean;
    controller: AbortController;
    done: Promise<unknown>;
  } | null = null;
  /** The answers so far to the questions of one exchange: one can lead to the next. */
  let answers: SyncAnswer = {};
  /** The last start from here: stopping ends it too, though it is not shown yet. */
  let starting: { link: string; account: string; isStopped: boolean } | null = null;
  let reading = 0;

  return createStore<SyncStoreState>((set, get) => {
    async function refresh() {
      const mine = ++reading;
      const state = await readSyncState(lib.db);
      if (mine !== reading) return;
      const synced = state && { link: state.link, account: state.account, mode: state.state };
      const last = get();
      // In storage that refuses, it is known only here.
      const known = synced && last.synced?.link === synced.link ? last.same : null;
      const kept = synced && readSame(synced.link);
      const same = kept === null || kept.at === known?.at ? known : kept;
      set({ synced, same, lastAt: same?.at ?? null });
      // What was agreed for another start of syncing is over, and so is what it asked.
      const auto = current ? null : readAutoSync();
      if (auto && auto.link !== synced?.link) keepAutoSync(null);
    }

    const mayRun = (task: SyncTask | null) =>
      // What runs by itself gives way to the reader.
      (current === null || (current.itself && task !== null)) &&
      // A restore, a merge or an import first. Stopping only waits for its turn.
      (task === 'stop' || jobs.getState().job === null);

    /** What an exchange asked holds back what would run by itself, until one has ended well. */
    function noteAttention(outcome: SyncOutcome | null | undefined, itself: boolean) {
      const auto = readAutoSync();
      if (!outcome || !auto || auto.link !== get().synced?.link) return;
      // What the owner of the library has to decide is not for somebody else to replace.
      if (auto.account !== account) return;
      const { attention, fails, open } = auto;
      if (NEEDS_READER.includes(outcome.kind)) {
        if (attention !== outcome.kind)
          keepAutoSync({ ...auto, attention: outcome.kind, schema: COPY_SCHEMA });
      } else if (outcome.kind === 'done' && !itself && (attention || fails || open))
        // It works again: what was waited for is over. (What ran by itself notes its own end.)
        keepAutoSync({
          ...auto,
          attention: undefined,
          fails: undefined,
          open: undefined,
          ...(fails && { next: undefined }),
        });
    }

    /**
     * `work` gives what to show; whoever stops it shows something else. Null: it did not start, or
     * was stopped. `task` null: it runs by itself.
     */
    async function run(
      task: SyncTask | null,
      work: (signal: AbortSignal) => Promise<Change>,
      before: Change = {},
    ): Promise<Change | null> {
      if (!mayRun(task)) return null;
      const earlier = current;
      earlier?.controller.abort();
      const controller = new AbortController();
      const { signal } = controller;
      const forWhom = account;
      // Somebody signs out, or somebody else in: also when the account page is not there any more to
      // say so (`follow`), and in another tab.
      const isStill = (kept: { accountId: string } | null) => {
        if (kept?.accountId !== forWhom) controller.abort();
      };
      const changed = ({ key }: StorageEvent) => {
        if (key === ACCOUNT_KEY || key === null) isStill(readKept());
      };
      const unwatch = watchAccount(isStill);
      const target = globalThis as Partial<
        Pick<Window, 'addEventListener' | 'removeEventListener'>
      >;
      const doWork = async () => {
        await earlier?.done;
        target.addEventListener?.('storage', changed);
        let end: Change;
        try {
          end = await work(signal);
        } catch (error) {
          if (!signal.aborted) console.warn(`Syncing failed: ${task ?? 'itself'}`, error);
          end = { outcome: { kind: 'failed', error } };
        } finally {
          target.removeEventListener?.('storage', changed);
          unwatch();
        }
        await refresh().catch(() => undefined);
        return end;
      };
      if (task) set({ running: task, outcome: null, askedAgain: false, report: null, ...before });
      const done = doWork();
      const mine = (current = { itself: task === null, controller, done });
      const end = await done;
      if (current !== mine) return null;
      current = null;
      if (signal.aborted) {
        if (task) set({ running: null });
        return null;
      }
      noteAttention(end.outcome, task === null);
      if (task) set({ running: null, ...end });
      else if (end.outcome && NEEDS_READER.includes(end.outcome.kind))
        set({ outcome: end.outcome, askedAgain: false });
      else if (end.outcome?.kind === 'done') set({ same: end.same ?? null, covers: end.covers });
      return end;
    }
    const pressed = async (...what: Parameters<typeof run>) => (await run(...what)) !== null;

    /** Stops what runs, and waits until it writes nothing more. */
    async function interrupt() {
      const running = current;
      if (!running) return;
      running.controller.abort();
      await running.done;
      if (current === running) current = null;
    }

    async function lookOnce(
      signal: AbortSignal,
      accountId: string,
      itself?: ExchangeOptions['itself'],
    ): Promise<Change> {
      const { exchange } = await loadExchange();
      let said = null as HeadCovers | null;
      const outcome = await exchange(lib, accountId, {
        ...(itself ? { itself } : answers),
        signal,
        onCovers: (covers) => (said = covers),
      });
      if (outcome.kind !== 'done') return { outcome };
      answers = {};
      const link = (await readSyncState(lib.db))?.link;
      const at = lib.now?.() ?? Date.now();
      const same = { revision: outcome.revision, at };
      if (link !== undefined && !signal.aborted) keepSame({ link, ...same });
      const covers = said && link !== undefined ? { ...said, link, account: accountId } : null;
      return { outcome, lastAt: at, same, covers };
    }

    async function look(...what: Parameters<typeof lookOnce>): Promise<Change> {
      const change = await holdingSyncLock(() => lookOnce(...what));
      return change === 'elsewhere' ? { outcome: { kind: 'elsewhere' } } : change;
    }

    async function makePreview(
      asked: Extract<Outcome, { kind: 'joining' }>,
      again: boolean,
    ): Promise<Change> {
      const { prepareJoin, CopyError } = await loadJoining();
      try {
        const prepared = await prepareJoin(lib, asked);
        // The question stays: a preview that is closed can be opened again.
        return {
          outcome: asked,
          preview: {
            asked,
            prepared,
            choices: suggestedChoices(prepared),
            again,
            skipSafetyCopy: false,
          },
        };
      } catch (error) {
        if (!(error instanceof CopyError)) throw error;
        const { kind } = error;
        return { outcome: kind === 'damaged' ? { kind, question: null } : { kind } };
      }
    }

    return {
      synced: undefined,
      running: null,
      lastAt: null,
      same: null,
      covers: undefined,
      autoRefused: null,
      outcome: null,
      askedAgain: false,
      preview: null,
      report: null,

      async refresh() {
        const before = get().synced;
        try {
          await refresh();
        } catch (error) {
          console.warn('Syncing: the state was not read', error);
          set({ outcome: { kind: 'failed', error } });
          return;
        }
        // A question from before a restore, or before syncing was stopped, asks for nothing now.
        const now = get().synced;
        if (current === null && before && (before.link !== now?.link || before.mode !== now.mode))
          set({ outcome: null, askedAgain: false, preview: null });
        // It could not be read before, and that was what the outcome said.
        if (current === null && before === undefined && get().outcome?.kind === 'failed')
          set({ outcome: null });
      },

      follow(accountId) {
        if (accountId === account) return;
        account = accountId;
        answers = {};
        void interrupt();
        set({ outcome: null, askedAgain: false, preview: null, report: null });
      },

      start(insteadOf) {
        const accountId = account;
        if (accountId === null) return Promise.resolve(false);
        answers = {};
        const started = newSyncState(accountId);
        const { link } = started;
        return pressed(
          'start',
          async (signal) => {
            const mine = (starting = { link, account: accountId, isStopped: false });
            await withLibraryLock(async () => {
              const state = await readSyncState(lib.db);
              if (signal.aborted || (state && state.link !== insteadOf)) return;
              await lib.db.batch([writeSyncStateStatement(started)]);
              if (mine.isStopped) return;
              // The text above the button says so.
              if (keepAutoSync({ link, account: accountId })) return;
              keepAutoSync(null);
              set({ autoRefused: link });
            });
            // Shown before it asks the server: it can be stopped, and switched off.
            await refresh().catch(() => undefined);
            return look(signal, accountId);
          },
          { same: null },
        );
      },

      syncNow(answer) {
        const accountId = account;
        if (accountId === null) return Promise.resolve(false);
        const asked = get().outcome?.kind;
        return pressed('sync', async (signal) => {
          answers = answer ? { ...answers, ...answer } : {};
          const change = await look(signal, accountId);
          return answer && change.outcome?.kind === asked
            ? { ...change, askedAgain: true }
            : change;
        });
      },

      async stop(deleted) {
        if (get().running === 'stop') return false;
        const shown = get().synced?.link;
        const made = starting;
        const isMeant = (one: { link: string; account: string }) =>
          deleted !== undefined
            ? one.account === deleted
            : one.link === shown || one.link === made?.link;
        if (made && isMeant(made)) made.isStopped = true;
        // At once: whatever becomes of the rest, nothing runs by itself any more.
        const auto = readAutoSync();
        if (auto && isMeant(auto)) keepAutoSync(null);
        set({ running: 'stop', outcome: null, askedAgain: false, preview: null, report: null });
        await interrupt();
        return pressed('stop', async () => {
          answers = {};
          const isStopped = await withLibraryLock(async () => {
            const state = await readSyncState(lib.db);
            if (!state) return deleted === undefined;
            if (!isMeant(state)) return false;
            await lib.db.batch([stopSyncStatement]);
            return true;
          });
          if (!isStopped) return {};
          keepSame(null);
          return { lastAt: null, same: null, covers: undefined, outcome: { kind: 'stopped' } };
        });
      },

      compare() {
        const { outcome } = get();
        if (outcome?.kind !== 'joining') return Promise.resolve(false);
        return pressed('compare', () => makePreview(outcome, false), { outcome });
      },

      choose: (choices) =>
        set(({ preview }) => (preview ? { preview: { ...preview, choices } } : {})),
      closePreview: () => set({ preview: null }),
      withoutCopy: () =>
        set(({ outcome }) =>
          outcome?.kind === 'failed' && outcome.preview
            ? {
                outcome: outcome.preview.asked,
                preview: { ...outcome.preview, skipSafetyCopy: true },
              }
            : {},
        ),

      join() {
        const { preview } = get();
        const accountId = account;
        if (!preview || accountId === null) return Promise.resolve(false);
        const { asked, prepared, choices, skipSafetyCopy } = preview;
        const work = async (signal: AbortSignal): Promise<Change> => {
          const { confirmJoin, JoinOutdatedError } = await loadJoining();
          let report: MergeReport;
          try {
            report = await notWhileEditing(signal, (until) =>
              confirmJoin(lib, prepared, choices, { skipSafetyCopy, signal: until }),
            );
          } catch (error) {
            // Something was typed here meanwhile: the same copy online, compared once more.
            if (error instanceof BackupError && error.code === 'library-changed')
              return makePreview(asked, true);
            if (error instanceof BackupError && error.code === 'safety-copy-failed')
              return { outcome: { kind: 'failed', error, preview } };
            if (!(error instanceof JoinOutdatedError)) throw error;
            const change = await lookOnce(signal, accountId);
            return change.outcome?.kind === 'joining' ? makePreview(change.outcome, true) : change;
          }
          return { report, ...(await lookOnce(signal, accountId)) };
        };
        return pressed(
          'join',
          async (signal) => {
            const change = await holdingSyncLock(() => work(signal));
            return change === 'elsewhere' ? { outcome: { kind: 'elsewhere' } } : change;
          },
          { preview: null },
        );
      },

      syncItself(itself) {
        const accountId = account;
        if (accountId === null || !mayRun(null)) return undefined;
        return run(null, (signal) => look(signal, accountId, itself)).then(
          (end) => end?.outcome ?? null,
        );
      },
      stopItself() {
        if (current?.itself) current.controller.abort();
      },

      dismissReport: () => set({ report: null }),
      dismissOutcome: () => set({ outcome: null, askedAgain: false }),
    };
  });
}

const stores = new WeakMap<Library, StoreApi<SyncStoreState>>();
/** The one of this library: an exchange goes on when the page is left. */
export function syncStoreOf(
  lib: Library,
  jobs: Pick<StoreApi<LibraryJobState>, 'getState' | 'subscribe'>,
): StoreApi<SyncStoreState> {
  const known = stores.get(lib);
  if (known) return known;
  const store = createSyncStore(lib, jobs);
  stores.set(lib, store);
  // The first time that an exchange has ended well: from then on the covers see to themselves.
  const stop = store.subscribe(({ covers }, before) => {
    if (covers === before.covers || !covers?.possible) return;
    void areCoversOn(lib.db)
      .then(async (isOn) => {
        if (!isOn) return;
        const { coversStoreOf } = await import('./covers/covers-store');
        coversStoreOf(lib, store, jobs);
        stop();
      })
      .catch((error: unknown) => console.warn('Covers online: not started', error));
  });
  return store;
}
