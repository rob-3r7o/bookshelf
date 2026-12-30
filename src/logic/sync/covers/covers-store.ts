// When the covers move, and what the screens show and do (plans/sync/covers-stored.md). After an
// exchange of the books that ended well, and a while after a cover changed here; one round at a time
// over all tabs. Loaded only for who has switched it on, or looks at the switch. No Dart counterpart.
import { createStore, type StoreApi } from 'zustand/vanilla';
import {
  withLibraryLock,
  withFreeLock,
  type Library,
} from '../../../core/helpers/backup/backup-general';
import { ACCOUNT_KEY, readKept, watchAccount } from '../../account/account-device';
import type { LibraryJobState } from '../../library-job-store';
import { isEditing, watchEditors } from '../../open-editors';
import { readAutoSync, watchAutoSync } from '../auto-pref';
import { browserPage, type AutoSyncPage } from '../auto-sync';
import { readHead } from '../sync-api';
import { type SaidOfCovers, type SyncStoreState } from '../sync-store';
import { checkPicture } from './check-picture';
import { fetchCovers, type CoversRefusal } from './covers-api';
import { CoversLimits, midnightAfter, type CoversFound } from './covers-limits';
import { coversRound, type CheckPicture, type RoundEnd } from './covers-round';
import {
  fileOf,
  isStill,
  isUnsettled,
  readCoversHere,
  readNow,
  type Identity,
} from './covers-state';
import {
  answerPairs,
  learnEpoch,
  deleteCoversOnline,
  forgetPairs,
  switchCoversOff,
  switchCoversOn,
  type CoverPair,
  type PairAnswer,
} from './covers-switch';
import type { NoteKind } from './covers-table';

/** A book whose cover is left as it is, and why. */
export interface CoverException {
  readonly id: number;
  readonly title: string;
  readonly why: Exclude<NoteKind, 'question' | 'use-online' | 'use-mine'>;
}

export interface CoversStatus {
  /** What all of this is about: for `switchOn` and `deleteOnline`. */
  shown: Identity;
  isOn: boolean;
  /** The covers online were deleted, and that switched it off. */
  isDeleted: boolean;
  /**
   * They were to be deleted, and no answer has come: nobody knows whether they are. It is switched off;
   * `deleteOnline` asks again, and deletes nothing that was sent since.
   */
  isClearing: boolean;
  /**
   * Nothing more until then (ms, midnight UTC). `server`: enough for the account today. `device`: what
   * moves by itself in a day has moved. `space`: too little room on this device. "Get all" goes past
   * the last two.
   */
  hadEnough: { whose: 'server' | 'device' | 'space'; until: number } | null;
  /** Books with a cover here, and of these how many are online just so. */
  covers: number;
  online: number;
  /**
   * All covers online, the same as here or not, by the last list that was read and what this device has
   * sent since. Null: none was read yet, or not since somebody deleted them.
   */
  onlineTotal: number | null;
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
  /** There is something to do, also what the reader has asked for, and it begins when that is over. */
  waits: 'offline' | 'elsewhere' | null;
  /** Still to move, and what is used online, as the last round found; null: there was none yet. */
  found: CoversFound | null;
  /** How the last thing ended. `enough` and `no-space` are worth a word also when it ran by itself. */
  end: CoversEnd | null;
  readonly refresh: () => Promise<void>;
  /**
   * `shown`: that of the `status` which the text beside the switch was about. Then a round begins.
   * `outdated`: it is not that any more, or the epoch was not known yet; `status` is new by now, and the
   * reader is asked anew. The same for `deleteOnline`.
   */
  readonly switchOn: (shown: Identity) => Promise<CoversEnd>;
  readonly switchOff: () => Promise<void>;
  /** Past what moves by itself in a day, not past what the server allows. Resolves when it has ended. */
  readonly getAll: () => Promise<CoversEnd | null>;
  /**
   * Ends that, wherever it is, and what `getAll` gave resolves with null. By itself nothing goes on
   * either before there is a new reason, such as the next exchange of the books.
   */
  readonly stopGetAll: () => void;
  /** For exactly these pairs. How many it counted for: the others have changed and are asked anew. */
  readonly answer: (pairs: readonly CoverPair[], answer: PairAnswer) => Promise<number>;
  readonly deleteOnline: (shown: Identity) => Promise<CoversEnd>;
  /** All pictures of here together (bytes): so much is sent at most. */
  readonly sizeHere: () => Promise<number>;
  /**
   * Both pictures of at most `MAX_BUNDLE_COVERS` pairs, to be looked at. `outdated`: it is not what these
   * were about any more; a round has begun, and `status` has what is to be asked then. Null: could not be
   * read; one of them null: it does not go into one answer with the others.
   */
  readonly pictures: (
    pairs: readonly CoverPair[],
  ) => Promise<
    ReadonlyMap<number, { mine: Uint8Array | null; online: Uint8Array | null }> | 'outdated' | null
  >;
}

const MINUTE = 60_000;
/** As for the books (auto-sync.ts): so long after the last change here. */
const AFTER_CHANGE = MINUTE;
/** While the reader waits, devices that get in each other's way try again sooner. */
const AGAIN_FOR_READER = [5_000, 30_000, 2 * MINUTE] as const;
const MOVES = 3;
/** Another tab is at it: so long until this one looks again. */
const ELSEWHERE = MINUTE;
const ELSEWHERE_FOR_READER = 5_000;
export const COVERS_LOCK_NAME = 'bookshelf:covers';

export interface CoversStoreOptions {
  lib: Library;
  sync: StoreApi<SyncStoreState>;
  jobs: Pick<StoreApi<LibraryJobState>, 'getState' | 'subscribe'>;
  page?: AutoSyncPage;
  check?: CheckPicture;
  roomHere?: () => Promise<number | null>;
}

async function roomInBrowser(): Promise<number | null> {
  const room = await navigator.storage?.estimate?.().catch(() => undefined);
  return room?.quota === undefined || room.usage === undefined ? null : room.quota - room.usage;
}

export function createCoversStore({
  lib,
  sync,
  jobs,
  page = browserPage,
  check = checkPicture,
  roomHere = roomInBrowser,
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
  /** Rounds in a row that something here has overtaken. */
  let moves = 0;
  /** Another tab is at it: not before this time. */
  let elsewhereTill = 0;
  /** A question that the reader looked at was an old one: a round, also when the day's lists are used up. */
  let hasOldQuestion = false;
  let heard: { link: string; epoch: number } | null = null;
  const limits = new CoversLimits(now);
  let retryAt = 0;
  let stopped = false;
  let reading = 0;
  let begin = () => undefined as void;
  let stopAll = () => undefined as void;

  const store = createStore<CoversStoreState>((set, get) => {
    async function readStatus(): Promise<CoversStatus | null> {
      return withLibraryLock(
        async () => {
          const synced = await readNow(lib.db);
          if (!synced) return null;
          const { state, identity } = synced;
          const { account, link } = identity;
          const epoch = identity.epoch ?? (heard?.link === link ? heard.epoch : null);
          const shown = { ...identity, epoch };
          const whose = limits.isStopped(account) ? 'server' : limits.rested;
          const here = await readCoversHere(lib.db);
          const isDeleted = !!state && !state.isOn && state.offWhy === 'deleted' && !state.clearing;
          const pairsOf = (kind: NoteKind) =>
            here.flatMap(({ id, uuid, title, token, note }) =>
              state?.isOn && token !== null && note?.kind === kind
                ? [{ id, uuid, title, token, rev: note.rev, shown }]
                : [],
            );
          return {
            shown,
            isOn: state?.isOn ?? false,
            isDeleted,
            isClearing: !!state?.clearing,
            hadEnough: whose && { whose, until: midnightAfter(now()) },
            covers: here.filter(({ token }) => token !== null).length,
            online: here.filter(({ token, agreed }) => token !== null && agreed?.token === token)
              .length,
            onlineTotal: isDeleted ? 0 : limits.onlineTotal(account, epoch),
            pairs: pairsOf('question'),
            left: pairsOf('left'),
            exceptions: here.flatMap(({ id, title, note }) => {
              if (!note || note.kind === 'question' || note.kind === 'use-online') return [];
              if (note.kind !== 'use-mine') return [{ id, title, why: note.kind }];
              // Answered, and a whole round could not do it.
              const isBlocked = state && !isUnsettled(state);
              return isBlocked ? [{ id, title, why: 'full' as const }] : [];
            }),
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
        set({ status, found: status && (limits.found(status.shown.account) ?? get().found) });
      } catch (error) {
        console.warn('Covers online: the state was not read', error);
      }
    }
    /** What the server has said of the covers of this start of syncing. */
    async function hear({ link, account, epoch, possible }: SaidOfCovers) {
      heard = { link, epoch };
      set({ possible });
      await learnEpoch(lib, { link, account }, epoch);
    }
    /** An exchange has ended well (`same` is also read from the storage): now the covers. */
    async function goOn(covers: SaidOfCovers) {
      isAsked = true;
      rests = false;
      await hear(covers).catch((error: unknown) =>
        console.warn('Covers online: what the server said was not kept', error),
      );
      await refresh();
      evaluate();
    }
    /** Asks it; null: it does not say. */
    async function ask(shown: Identity, signal: AbortSignal) {
      const synced = await withLibraryLock(() => readNow(lib.db), { mode: 'shared' });
      if (readKept()?.accountId !== shown.account || synced?.identity.link !== shown.link)
        return { kind: 'outdated' } as const;
      if (synced.device === null) return { kind: 'outdated' } as const;
      const head = await readHead({ accountId: shown.account, device: synced.device, signal });
      if (head.kind !== 'ok') return head;
      const { link, account } = shown;
      if (head.covers) await hear({ ...head.covers, link, account });
      else set({ possible: false });
      return { kind: 'ok', covers: head.covers } as const;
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
        const isOver = end.kind !== 'stopped' && end.kind !== 'moved';
        set({ running: null, end: isOver ? end : null });
        // After a round `look` does it, which knows how to go on.
        if (what !== 'round') evaluate();
      }
      return end;
    }

    async function round(isAll: boolean, account: string) {
      const work = (signal: AbortSignal): Promise<RoundEnd> => {
        // With the lock: no two tabs take the same.
        const isByItself = !isAll && !hasOldQuestion;
        hasOldQuestion = false;
        if (isByItself && !limits.takeList())
          return Promise.resolve({ kind: 'enough', whose: 'device' });
        return coversRound(lib, {
          accountId: account,
          signal,
          check,
          roomHere,
          ...(!isAll && {
            allowance: {
              left: () => limits.bytesLeft,
              take: (bytes: number) => limits.takeBytes(bytes),
              charge: (bytes: number) => limits.chargeBytes(bytes),
            },
          }),
          onFound(found, epoch) {
            limits.keepFound(account, found, epoch);
            set({ found });
          },
        });
      };
      const end = await run('round', async (signal) => {
        const end = await withFreeLock(COVERS_LOCK_NAME, () => work(signal));
        if (end === 'elsewhere') return { kind: 'elsewhere' };
        // Before the status is read, which says so.
        if (end.kind === 'enough' && end.whose === 'server') limits.stopForToday(account);
        else if (end.kind === 'enough') limits.restForToday('device');
        else if (end.kind === 'no-space') limits.restForToday('space');
        return end;
      });
      if (end.kind !== 'moved') moves = 0;
      switch (end.kind) {
        case 'stopped': // It goes on when what is in the way is over.
          return;
        case 'elsewhere':
          // That tab can be closed before it has done all.
          elsewhereTill = now() + (isAll ? ELSEWHERE_FOR_READER : ELSEWHERE);
          return;
        case 'done':
          fails = 0;
          limits.endWaiting(account);
          break;
        case 'enough':
        case 'no-space':
          break;
        case 'moved':
        case 'again':
        case 'unavailable':
          // An exchange of the books came between: at once, but not for ever.
          if (end.kind === 'moved' && ++moves <= MOVES) return;
          if (isAll && fails < AGAIN_FOR_READER.length) {
            retryAt = now() + AGAIN_FOR_READER[fails++]!;
            return;
          }
          limits.wait(account);
          // It was begun, and so it goes on.
          if (end.kind !== 'unavailable' && !isAll) return;
          break;
        case 'off':
          limits.keepFound(account, null);
          set({ found: null });
          rests = true;
          break;
        default:
          rests = true;
      }
      isAsked = false;
      if (isAll) finishAll(end);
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
      const synced = await withLibraryLock(() => readNow(lib.db), { mode: 'shared' });
      if (mine !== looking || stopped || current) return;
      const { wantsAll } = get();
      const state = synced?.state;
      const waitFor = (waits: CoversStoreState['waits']) => {
        if (get().waits !== waits) set({ waits });
      };
      waitFor(null);
      const account = synced?.identity.account;
      if (!state?.isOn || synced?.mode !== 'ok' || !account || readKept()?.accountId !== account) {
        if (wantsAll) finishAll({ kind: 'off' });
        return;
      }
      const { covers, running } = sync.getState();
      if (jobs.getState().job !== null || running !== null || isEditing()) return;
      if (!wantsAll) {
        const auto = readAutoSync();
        const isAuto = auto?.link === state.link && !auto.off && !auto.attention;
        if (rests || !page.isVisible() || !(isAsked || isAuto)) return;
        if (!isUnsettled(state, covers?.link === state.link ? covers : undefined)) {
          isAsked = hasOldQuestion = false;
          return;
        }
      }
      if (!page.isOnline()) return waitFor('offline');
      const at = now();
      if (elsewhereTill > at) {
        cancelTimer = page.later(elsewhereTill - at, evaluate);
        return waitFor('elsewhere');
      }
      const hasEnough =
        limits.isStopped(account) || (!hasOldQuestion && (limits.rested || limits.bytesLeft === 0));
      const due = wantsAll
        ? fails > 0
          ? retryAt
          : at
        : Math.max(
            hasEnough ? midnightAfter(at) : at,
            limits.next(account),
            changedAt !== null && !isAsked ? Math.min(changedAt, at) + AFTER_CHANGE : at,
          );
      if (due > at) {
        cancelTimer = page.later(due - at, evaluate);
        return;
      }
      changedAt = null;
      if (wantsAll && limits.isStopped(account))
        return finishAll({ kind: 'enough', whose: 'server' });
      await round(wantsAll, account);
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
          if (next.covers) {
            void goOn(next.covers);
            return;
          }
        }
        if (
          next.synced?.link !== before.synced?.link ||
          next.synced?.mode !== before.synced?.mode
        ) {
          current?.controller.abort();
          const isAnother = next.synced?.link !== before.synced?.link;
          set({ found: null, ...(isAnother && { possible: undefined }) });
          void refresh();
        }
        evaluate();
      }),
      lib.events.subscribe(() => {
        // Also what a round itself writes: `isUnsettled` knows better.
        // Whoever shows the status asks for it; it is all books, and a round writes many times.
        changedAt = now();
        rests = false;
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
    begin = () => {
      // It is loaded when an exchange has just ended well, or when the reader looks at the switch: then
      // one can have ended long before.
      const { covers } = sync.getState();
      if (covers) void goOn(covers);
      else void refresh().then(evaluate);
    };
    stopAll = () => {
      stopped = true;
      cancelTimer?.();
      ends.forEach((end) => end());
      current?.controller.abort();
      finishAll(null);
    };

    const isSignedIn = ({ account }: Identity) => readKept()?.accountId === account;

    return {
      status: undefined,
      possible: sync.getState().covers?.possible,
      running: null,
      wantsAll: false,
      waits: null,
      found: null,
      end: null,
      refresh,

      switchOn: (shown) =>
        run('switch', async (signal) => {
          const head = await ask(shown, signal);
          if (head.kind !== 'ok') return head;
          if (!head.covers?.possible) return { kind: 'not-possible' };
          if (signal.aborted) return { kind: 'stopped' };
          if (!(await switchCoversOn(lib, shown, head.covers.epoch))) return { kind: 'outdated' };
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

      stopGetAll() {
        if (!get().wantsAll) return;
        isAsked = false;
        rests = true;
        finishAll(null);
        if (current?.isRound) current.controller.abort();
        evaluate();
      },

      async answer(pairs, answer) {
        const counted = pairs.every(({ shown }) => isSignedIn(shown))
          ? await answerPairs(lib, pairs, answer)
          : 0;
        await refresh();
        isAsked = true;
        rests = false;
        evaluate();
        return counted;
      },

      deleteOnline(shown) {
        finishAll(null);
        return run('delete', async (signal) => {
          if (!isSignedIn(shown)) return { kind: 'outdated' };
          if (shown.epoch === null) {
            const head = await ask(shown, signal);
            return head.kind === 'ok' ? { kind: 'outdated' } : head;
          }
          const end = await deleteCoversOnline(lib, shown, signal);
          if (end.kind === 'done') {
            limits.keepFound(shown.account, null);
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
        /** Null: it is not what these were about any more. */
        const looking = <T>(work: (device: string) => Promise<T>) =>
          withLibraryLock(
            async () => {
              const synced = await readNow(lib.db);
              const isMeant = pairs.every(
                ({ shown }) => isStill(shown, synced?.identity) && isSignedIn(shown),
              );
              return isMeant && synced?.device ? work(synced.device) : null;
            },
            { mode: 'shared' },
          );
        const device = await looking((name) => Promise.resolve(name));
        const { account: accountId, epoch } = pairs[0]?.shown ?? { account: '', epoch: null };
        if (device === null || epoch === null) {
          await refresh();
          return 'outdated';
        }
        const uuids = pairs.map(({ uuid }) => uuid);
        const answer = await fetchCovers({ accountId, device }, epoch, uuids);
        if (answer.kind === 'old-epoch') {
          await learnEpoch(lib, pairs[0]!.shown, answer.epoch);
          await refresh();
          return 'outdated';
        }
        if (answer.kind !== 'ok') return null;
        const online = new Map(answer.covers.map((cover) => [cover.uuid, cover]));
        const old = pairs.filter(({ uuid, rev }) => (online.get(uuid)?.rev ?? rev) !== rev);
        if (old.length > 0) {
          await forgetPairs(lib, old, Math.max(...old.map(({ uuid }) => online.get(uuid)!.rev)));
          await refresh();
          isAsked = hasOldQuestion = true;
          rests = false;
          evaluate();
          return 'outdated';
        }
        const both = new Map<number, { mine: Uint8Array | null; online: Uint8Array | null }>();
        for (const { id, uuid, token } of pairs) {
          const { generation, file } = fileOf(token);
          const mine = await looking(async () => ({
            bytes: await lib.covers.readFile(generation, file),
          }));
          if (!mine) {
            await refresh();
            return 'outdated';
          }
          both.set(id, { mine: mine.bytes, online: online.get(uuid)?.bytes ?? null });
        }
        return both;
      },
    };
  });

  begin();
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
