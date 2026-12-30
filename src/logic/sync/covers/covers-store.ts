// When the covers move, and what the screens show and do (plans/sync/covers-stored.md). After an
// exchange of the books that ended well, and a while after a cover changed here; one round at a time
// over all tabs. Loaded only for who has switched it on, or looks at the switch. No Dart counterpart.
import { createStore, type StoreApi } from 'zustand/vanilla';
import { withLibraryLock, type Library } from '../../../core/helpers/backup/backup-general';
import { ACCOUNT_KEY, readKept, watchAccount } from '../../account/account-device';
import type { LibraryJobState } from '../../library-job-store';
import { isEditing, watchEditors } from '../../open-editors';
import { readAutoSync, watchAutoSync } from '../auto-pref';
import { browserPage, type AutoSyncPage } from '../auto-sync';
import { readHead } from '../sync-api';
import { readSyncState } from '../sync-state';
import { whileNothingSyncs, type SyncStoreState } from '../sync-store';
import { checkPicture } from './check-picture';
import { fetchCovers, type CoversRefusal } from './covers-api';
import { CoversLimits, midnightAfter, type CoversFound } from './covers-limits';
import { coversRound, type CheckPicture, type RoundEnd } from './covers-round';
import { fileOf, isUnsettled, readCoversHere, readCoversState } from './covers-state';
import {
  answerPairs,
  deleteCoversOnline,
  switchCoversOff,
  switchCoversOn,
  type CoverPair,
  type CoversConsent,
  type PairAnswer,
} from './covers-switch';
import type { NoteKind } from './covers-table';

/** A book whose cover is left as it is, and why. */
export interface CoverException {
  readonly id: number;
  readonly title: string;
  readonly why: Exclude<NoteKind, 'question' | 'use-online' | 'use-mine'>;
}

export interface CoversStatus extends CoversConsent {
  isOn: boolean;
  /** The covers online were deleted, and that switched it off. */
  isDeleted: boolean;
  /** Nothing more before midnight (UTC): all that the server allows in a day, or that goes by itself. */
  hadEnough: 'server' | 'device' | null;
  /** Books with a cover here, and of these how many are online just so. */
  covers: number;
  online: number;
  /** The question: both sides have another picture, and the reader has not said which it shall be. */
  pairs: readonly CoverPair[];
  /** The reader has said that these stay as they are; that can be answered anew. */
  left: readonly CoverPair[];
  exceptions: readonly CoverException[];
}

export type CoversEnd =
  | RoundEnd
  | CoversRefusal
  /** Another tab is at it. */
  | { kind: 'elsewhere' }
  /** It was about another library, account or time than the one that is here now. */
  | { kind: 'outdated' }
  | { kind: 'failed'; error: unknown };

export interface CoversStoreState {
  /** Undefined: not read yet. Null: this library is not synced. */
  status: CoversStatus | null | undefined;
  /** Whether the server keeps covers for this account; undefined: it has not said. */
  possible: boolean | undefined;
  running: 'round' | 'switch' | 'delete' | null;
  /** The reader has asked for all covers now. */
  wantsAll: boolean;
  /** Still to move, and what is used online, as the last round found; null: there was none yet. */
  found: CoversFound | null;
  /** How the last thing ended. `enough` and `no-space` are worth a word also when it ran by itself. */
  end: CoversEnd | null;
  readonly refresh: () => Promise<void>;
  /** `consent`: what the text beside the switch was about. Then a round begins. */
  readonly switchOn: (consent: CoversConsent) => Promise<CoversEnd>;
  readonly switchOff: () => Promise<void>;
  /** Past what moves by itself in a day, not past what the server allows. Resolves when it has ended. */
  readonly getAll: () => Promise<CoversEnd | null>;
  /** For exactly these pairs. How many it counted for: the others have changed and are asked anew. */
  readonly answer: (pairs: readonly CoverPair[], answer: PairAnswer) => Promise<number>;
  readonly deleteOnline: (consent: CoversConsent) => Promise<CoversEnd>;
  /** All pictures of here together (bytes): so much is sent at most. */
  readonly sizeHere: () => Promise<number>;
  /**
   * Both pictures of at most `MAX_BUNDLE_COVERS` pairs, to be looked at. Null: could not be read; one of
   * them null: it does not go into one answer with the others, or is not the one that was compared.
   */
  readonly pictures: (
    pairs: readonly CoverPair[],
  ) => Promise<ReadonlyMap<number, { mine: Uint8Array | null; online: Uint8Array | null }> | null>;
}

const MINUTE = 60_000;
/** As for the books (auto-sync.ts): so long after the last change here. */
const AFTER_CHANGE = MINUTE;
/** While the reader waits, devices that get in each other's way try again sooner. */
const AGAIN_FOR_READER = [5_000, 30_000, 2 * MINUTE] as const;
export const COVERS_LOCK_NAME = 'bookshelf:covers';

/** One round at a time over all tabs; without Web Locks (Node tests) the store itself is enough. */
function holdingCoversLock<T>(work: () => Promise<T>): Promise<T | 'elsewhere'> {
  const locks = (globalThis.navigator as Navigator | undefined)?.locks;
  return locks
    ? locks.request(COVERS_LOCK_NAME, { ifAvailable: true }, (lock) =>
        lock ? work() : 'elsewhere',
      )
    : work();
}

export interface CoversStoreOptions {
  lib: Library;
  sync: StoreApi<SyncStoreState>;
  jobs: Pick<StoreApi<LibraryJobState>, 'getState' | 'subscribe'>;
  page?: AutoSyncPage;
  check?: CheckPicture;
}

export function createCoversStore({
  lib,
  sync,
  jobs,
  page = browserPage,
  check = checkPicture,
}: CoversStoreOptions): { store: StoreApi<CoversStoreState>; stop: () => void } {
  const now = () => lib.now?.() ?? Date.now();
  let current: { controller: AbortController; isRound: boolean; done: Promise<unknown> } | null =
    null;
  let cancelTimer: (() => void) | undefined;
  /** The books were just synced, or the switch was just used: once without "Sync automatically". */
  let isAsked = false;
  /** Of the last change here; it waits a while for more. */
  let changedAt: number | null = null;
  /** Nothing more before there is a new reason. */
  let rests = false;
  let fails = 0;
  let retryAt = 0;
  let stopped = false;
  let reading = 0;
  let begin = () => undefined as void;
  let stopAll = () => undefined as void;

  const store = createStore<CoversStoreState>((set, get) => {
    async function readStatus(): Promise<CoversStatus | null> {
      return withLibraryLock(
        async () => {
          const synced = await readSyncState(lib.db);
          if (!synced) return null;
          const { link, account } = synced;
          const state = await readCoversState(lib.db);
          const isMine = state?.link === link && state.account === account;
          const status = { link, account, isOn: isMine && state.isOn };
          const limits = new CoversLimits(account, now);
          const hadEnough = limits.isStopped ? 'server' : limits.isResting ? 'device' : null;
          const isDeleted = isMine && !state.isOn && state.offWhy === 'deleted';
          const here = await readCoversHere(lib.db);
          const pairsOf = (kind: NoteKind) =>
            here.flatMap(({ id, uuid, title, token, note }) =>
              isMine && token !== null && note?.kind === kind
                ? [{ id, uuid, title, token, rev: note.rev, epoch: state.epoch }]
                : [],
            );
          return {
            ...status,
            isDeleted,
            hadEnough,
            covers: here.filter(({ token }) => token !== null).length,
            online: here.filter(({ token, agreed }) => token !== null && agreed?.token === token)
              .length,
            pairs: pairsOf('question'),
            left: pairsOf('left'),
            exceptions: here.flatMap(({ id, title, note }) =>
              note === null ||
              note.kind === 'question' ||
              note.kind === 'use-online' ||
              note.kind === 'use-mine'
                ? []
                : [{ id, title, why: note.kind }],
            ),
          };
        },
        { mode: 'shared' },
      );
    }
    async function refresh() {
      const mine = ++reading;
      try {
        const status = await readStatus();
        if (mine !== reading) return;
        const kept = status && new CoversLimits(status.account, now).found;
        set({ status, found: status && (kept ?? get().found) });
      } catch (error) {
        console.warn('Covers online: the state was not read', error);
      }
    }

    /** One thing at a time; whatever the reader presses ends a round first, which goes on later. */
    async function run(
      what: NonNullable<CoversStoreState['running']>,
      work: (signal: AbortSignal) => Promise<CoversEnd>,
    ): Promise<CoversEnd> {
      const earlier = current;
      earlier?.controller.abort();
      const controller = new AbortController();
      const doWork = async (): Promise<CoversEnd> => {
        await earlier?.done;
        if (controller.signal.aborted) return { kind: 'stopped' };
        set({ running: what, end: null });
        // Signed out, or somebody else signed in: in this tab or in another.
        const account = readKept()?.accountId;
        const isStill = (kept: { accountId: string } | null) => {
          if (kept?.accountId !== account) controller.abort();
        };
        const unwatch = watchAccount(isStill);
        const told = ({ key }: StorageEvent) => {
          if (key === ACCOUNT_KEY || key === null) isStill(readKept());
        };
        const target = globalThis as Partial<
          Pick<Window, 'addEventListener' | 'removeEventListener'>
        >;
        target.addEventListener?.('storage', told);
        try {
          return await work(controller.signal);
        } catch (error) {
          if (controller.signal.aborted) return { kind: 'stopped' };
          console.warn(`Covers online failed: ${what}`, error);
          return { kind: 'failed', error };
        } finally {
          unwatch();
          target.removeEventListener?.('storage', told);
        }
      };
      const done = doWork();
      const mine = { controller, isRound: what === 'round', done };
      current = mine;
      const end = await done;
      await refresh();
      if (current === mine) {
        current = null;
        set({ running: null, end: end.kind === 'stopped' ? null : end });
        // After a round `look` does it, which knows how to go on.
        if (what !== 'round') evaluate();
      }
      return end;
    }

    async function round(isAll: boolean, limits: CoversLimits, accountId: string) {
      const end = await run('round', async (signal) => {
        const end = await holdingCoversLock(() =>
          coversRound(lib, {
            accountId,
            signal,
            check,
            holding: whileNothingSyncs,
            ...(!isAll && {
              bytesLeft: () => limits.bytesLeft,
              takeBytes: (bytes: number) => limits.takeBytes(bytes),
            }),
            onFound(found) {
              limits.keepFound(found);
              set({ found });
            },
          }),
        );
        return end === 'elsewhere' ? { kind: 'elsewhere' } : end;
      });
      switch (end.kind) {
        case 'stopped': // It goes on when what is in the way is over.
          return end;
        case 'done':
          fails = 0;
          limits.endWaiting();
          break;
        case 'enough':
          if (end.whose === 'server') limits.stopForToday();
          else limits.restForToday();
          void refresh();
          break;
        case 'again':
        case 'unavailable':
          if (isAll && fails < AGAIN_FOR_READER.length) {
            retryAt = now() + AGAIN_FOR_READER[fails++]!;
            return end;
          }
          limits.wait();
          // It was begun, and so it goes on.
          if (end.kind === 'again' && !isAll) return end;
          break;
        case 'off':
          limits.keepFound(null);
          set({ found: null });
          rests = true;
          break;
        default:
          rests = true;
      }
      isAsked = false;
      if (isAll) finishAll(end);
      return end;
    }

    /** Runs a round, sets the timer, or waits for whatever is in the way: all of that calls this again. */
    function evaluate() {
      cancelTimer?.();
      cancelTimer = undefined;
      if (stopped || current) return;
      void look().catch((error: unknown) => console.warn('Covers online: not looked at', error));
    }
    let looking = 0;
    async function look() {
      const mine = ++looking;
      const [synced, state] = [await readSyncState(lib.db), await readCoversState(lib.db)];
      if (mine !== looking || stopped || current) return;
      const { wantsAll } = get();
      const isOn = state?.isOn && state.link === synced?.link && synced.state === 'ok';
      if (!isOn || readKept()?.accountId !== synced.account) {
        if (wantsAll) finishAll({ kind: 'off' });
        return;
      }
      const { covers, running } = sync.getState();
      if (jobs.getState().job !== null || running !== null || isEditing() || !page.isOnline())
        return;
      if (!wantsAll) {
        const auto = readAutoSync();
        const isAuto = auto?.link === synced.link && !auto.off && !auto.attention;
        if (rests || !page.isVisible() || !(isAsked || isAuto)) return;
        if (!isUnsettled(state, covers ?? undefined)) {
          isAsked = false;
          return;
        }
      }
      const limits = new CoversLimits(synced.account, now);
      const at = now();
      const due = wantsAll
        ? fails > 0
          ? retryAt
          : at
        : Math.max(
            limits.isStopped || limits.isResting || limits.bytesLeft === 0 ? midnightAfter(at) : at,
            limits.next,
            changedAt !== null && !isAsked ? Math.min(changedAt, at) + AFTER_CHANGE : at,
          );
      if (due > at) {
        cancelTimer = page.later(due - at, evaluate);
        return;
      }
      changedAt = null;
      if (wantsAll && limits.isStopped) return finishAll({ kind: 'enough', whose: 'server' });
      if (!wantsAll && !limits.takeList()) {
        // Set here, not by another look: a browser that keeps nothing would look for ever.
        limits.restForToday();
        cancelTimer = page.later(midnightAfter(at) - at, evaluate);
        return;
      }
      await round(wantsAll, limits, synced.account);
      evaluate();
    }
    const waiting: ((end: CoversEnd | null) => void)[] = [];
    function finishAll(end: CoversEnd | null) {
      set({ wantsAll: false, ...(end && { end }) });
      waiting.splice(0).forEach((tell) => tell(end));
    }

    const ends = [
      sync.subscribe((next, before) => {
        if (next.covers !== before.covers) {
          set({ possible: next.covers?.possible });
          // An exchange has ended well (`same` is also read from the storage): now the covers.
          if (next.covers) {
            isAsked = true;
            rests = false;
          }
        }
        if (
          next.synced?.link !== before.synced?.link ||
          next.synced?.mode !== before.synced?.mode
        ) {
          current?.controller.abort();
          set({ found: null });
          void refresh();
        }
        evaluate();
      }),
      lib.events.subscribe(() => {
        // Also what a round itself writes: `isUnsettled` knows better.
        changedAt = now();
        rests = false;
        void refresh();
        evaluate();
      }),
      jobs.subscribe(({ job }) => {
        if (job && current?.isRound) current.controller.abort();
        evaluate();
      }),
      watchEditors(evaluate),
      watchAutoSync(evaluate),
      page.watch((event) => {
        if (event === 'hidden') {
          if (current?.isRound && !get().wantsAll) current.controller.abort();
          return;
        }
        if (event !== 'kept') rests = false;
        evaluate();
      }),
    ];
    begin = evaluate;
    stopAll = () => {
      stopped = true;
      cancelTimer?.();
      ends.forEach((end) => end());
      current?.controller.abort();
      finishAll(null);
    };

    /** Whose it is and what for, as long as that is still what the reader was shown. */
    const accountOf = ({ account }: CoversConsent) =>
      readKept()?.accountId === account ? account : null;

    return {
      status: undefined,
      possible: sync.getState().covers?.possible,
      running: null,
      wantsAll: false,
      found: null,
      end: null,
      refresh,

      switchOn: (consent) =>
        run('switch', async (signal) => {
          const synced = await readSyncState(lib.db);
          const accountId = accountOf(consent);
          if (accountId === null || synced?.link !== consent.link || synced.device === null)
            return { kind: 'outdated' };
          const head = await readHead({ accountId, device: synced.device, signal });
          if (head.kind !== 'ok') return head;
          set({ possible: head.covers?.possible ?? false });
          if (!head.covers?.possible) return { kind: 'not-possible' };
          if (signal.aborted) return { kind: 'stopped' };
          if (!(await switchCoversOn(lib, consent, head.covers.epoch))) return { kind: 'outdated' };
          isAsked = true;
          rests = false;
          return { kind: 'done' };
        }),

      async switchOff() {
        finishAll(null);
        await run('switch', async () => {
          await switchCoversOff(lib);
          return { kind: 'done' };
        });
      },

      getAll() {
        rests = false;
        fails = 0;
        const end = new Promise<CoversEnd | null>((resolve) => waiting.push(resolve));
        set({ wantsAll: true });
        // One that runs by itself has less to give.
        if (current?.isRound) current.controller.abort();
        evaluate();
        return end;
      },

      async answer(pairs, answer) {
        const { status } = get();
        if (!status || accountOf(status) === null) return 0;
        const counted = await answerPairs(lib, status, pairs, answer);
        await refresh();
        isAsked = true;
        rests = false;
        evaluate();
        return counted;
      },

      deleteOnline(consent) {
        finishAll(null);
        return run('delete', async (signal) => {
          if (accountOf(consent) === null) return { kind: 'outdated' };
          const end = await deleteCoversOnline(lib, consent, signal);
          if (end.kind === 'done') {
            new CoversLimits(consent.account, now).keepFound(null);
            set({ found: null });
          }
          return end;
        });
      },

      async sizeHere() {
        const here = await withLibraryLock(() => readCoversHere(lib.db), { mode: 'shared' });
        let bytes = 0;
        for (const { token, own } of here) {
          if (token === null) continue;
          const { generation, file } = fileOf(token);
          bytes += own?.size ?? (await lib.covers.readFile(generation, file))?.length ?? 0;
        }
        return bytes;
      },

      async pictures(pairs) {
        const synced = await readSyncState(lib.db);
        const epoch = pairs[0]?.epoch;
        if (!synced?.device || epoch === undefined || accountOf(synced) === null) return null;
        const caller = { accountId: synced.account, device: synced.device };
        const answer = await fetchCovers(
          caller,
          epoch,
          pairs.map(({ uuid }) => uuid),
        );
        if (answer.kind !== 'ok') return null;
        const online = new Map(answer.covers.map((cover) => [cover.uuid, cover]));
        const both = new Map<number, { mine: Uint8Array | null; online: Uint8Array | null }>();
        for (const { id, uuid, token, rev } of pairs) {
          const { generation, file } = fileOf(token);
          const mine = await withLibraryLock(() => lib.covers.readFile(generation, file), {
            mode: 'shared',
          });
          // Another one than was compared would be answered for this one.
          const cover = online.get(uuid);
          both.set(id, { mine, online: cover?.rev === rev ? cover.bytes : null });
        }
        return both;
      },
    };
  });

  void store
    .getState()
    .refresh()
    .then(() => {
      // It is loaded when an exchange has just ended well, or when the reader looks at the switch.
      isAsked = !!sync.getState().covers;
      begin();
    });
  return { store, stop: () => stopAll() };
}

const stores = new WeakMap<Library, StoreApi<CoversStoreState>>();
/** The one of this library: a round goes on when the page is left. */
export function coversStoreOf(
  lib: Library,
  sync: StoreApi<SyncStoreState>,
  jobs: CoversStoreOptions['jobs'],
): StoreApi<CoversStoreState> {
  const store = stores.get(lib) ?? createCoversStore({ lib, sync, jobs }).store;
  stores.set(lib, store);
  return store;
}
