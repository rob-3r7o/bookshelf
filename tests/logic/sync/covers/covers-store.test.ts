// When the covers move by themselves, and what the screens can do. One browser with the real stores, and
// another device beside it.
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { createStore, type StoreApi } from 'zustand/vanilla';
import { COVER_ROW_BYTES, MAX_BUNDLE_COVERS } from '../../../../server/sync-protocol';
import { keepAccount } from '../../../../src/logic/account/account-device';
import type { LibraryJobState } from '../../../../src/logic/library-job-store';
import { openEditor } from '../../../../src/logic/open-editors';
import { keepAutoSync, readAutoSync } from '../../../../src/logic/sync/auto-pref';
import {
  startAutoSync,
  type AutoSyncPage,
  type PageEvent,
} from '../../../../src/logic/sync/auto-sync';
import {
  BYTES_BY_ITSELF,
  COVERS_KEY,
  CoversLimits,
} from '../../../../src/logic/sync/covers/covers-limits';
import {
  COVERS_LOCK_NAME,
  createCoversStore,
  type CoversStoreState,
} from '../../../../src/logic/sync/covers/covers-store';
import { switchCoversOff } from '../../../../src/logic/sync/covers/covers-switch';
import { createSyncStore, type SyncStoreState } from '../../../../src/logic/sync/sync-store';
import { memoryLibrary } from '../../../helpers/library';
import { webLocks } from '../../../helpers/web-locks';
import { testSite, type TestSite } from '../site';
import { CoverDevice, newCoverDevice, picture, wordOf } from './covers-device';

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;

let site: TestSite;
let kept: Map<string, string>;
let refuses = false;
const ends: (() => void)[] = [];
beforeEach(async () => {
  site = await testSite();
  kept = new Map();
  refuses = false;
  // Of this test alone, and the same in every Node.
  vi.stubGlobal('navigator', { locks: webLocks() });
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => kept.get(key) ?? null,
    setItem: (key: string, value: string) => {
      if (refuses) throw new Error('full');
      kept.set(key, value);
    },
    removeItem: (key: string) => kept.delete(key),
  });
  vi.spyOn(console, 'warn').mockImplementation(() => undefined);
});
afterEach(() => {
  ends.splice(0).forEach((end) => end());
  isBusy.clear();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

/** Whatever runs has ended, and nothing follows from it at once. */
const isBusy = new Set<() => boolean>();
const settled = async () => {
  for (let quiet = 0; quiet < 100; quiet++) {
    if ([...isBusy].some((busy) => busy())) quiet = 0;
    await new Promise((resolve) => setImmediate(resolve));
  }
};

class Browser extends CoverDevice {
  visible = true;
  online = true;
  room: number | null = null;
  private readonly timers = new Set<{ at: number; work: () => void }>();
  private readonly listeners = new Set<(event: PageEvent) => void>();
  readonly jobs = createStore<{ job: unknown }>(() => ({
    job: null,
  })) as unknown as StoreApi<LibraryJobState>;
  sync2!: StoreApi<SyncStoreState>;
  covers!: StoreApi<CoversStoreState>;
  readonly page: AutoSyncPage = {
    isVisible: () => this.visible,
    isOnline: () => this.online,
    watch: (listener) => {
      this.listeners.add(listener);
      return () => void this.listeners.delete(listener);
    },
    later: (ms, work) => {
      const timer = { at: site.now + ms, work };
      this.timers.add(timer);
      return () => void this.timers.delete(timer);
    },
  };

  /** The app is opened, with all that runs by itself. */
  async open(before?: () => Promise<void>) {
    ends.splice(0).forEach((end) => end());
    this.timers.clear();
    this.lib.now = () => site.now;
    this.sync2 = createSyncStore(this.lib, this.jobs);
    // What runs by itself does not say so.
    let runs = 0;
    const { syncItself } = this.sync2.getState();
    this.sync2.setState({
      syncItself: (itself) => {
        const run = syncItself(itself);
        if (run) {
          runs++;
          void run.finally(() => runs--);
        }
        return run;
      },
    });
    await this.sync2.getState().refresh();
    this.sync2.getState().follow(site.accountId);
    ends.push(
      startAutoSync({
        lib: this.lib,
        store: this.sync2,
        jobs: this.jobs,
        page: this.page,
        onAttention: () => undefined,
      }),
    );
    await before?.();
    const { store, stop } = createCoversStore({
      lib: this.lib,
      sync: this.sync2,
      jobs: this.jobs,
      page: this.page,
      roomHere: () => Promise.resolve(this.room),
      check: (bytes) => Promise.resolve(wordOf(bytes)!.startsWith('!') ? null : { blurHash: 'h' }),
    });
    this.covers = store;
    ends.push(stop);
    isBusy.clear();
    isBusy.add(() => runs > 0);
    isBusy.add(() => store.getState().running !== null);
    isBusy.add(() => this.sync2.getState().running !== null);
    await settled();
  }
  tell(event: PageEvent) {
    [...this.listeners].forEach((listener) => listener(event));
    return settled();
  }
  async pass(ms: number) {
    const until = site.now + ms;
    await settled();
    for (;;) {
      const [next] = [...this.timers].filter(({ at }) => at <= until).sort((a, b) => a.at - b.at);
      if (!next) break;
      this.timers.delete(next);
      site.now = Math.max(site.now, next.at);
      next.work();
      await settled();
    }
    site.now = until;
  }
  /** As the app does it: with the event of the library. */
  async found(n: number, word: string | Uint8Array) {
    await this.cover(n, typeof word === 'string' ? picture(word) : word);
    this.lib.events.emit({ kind: 'books', ids: [await this.idOf(n)] });
    await settled();
  }
  async press() {
    await this.sync2.getState().syncNow();
    await settled();
  }
  get status() {
    return this.covers.getState().status!;
  }
}

/** A browser that syncs by itself with its covers, and another device that does so by hand. */
async function pair(books = 3) {
  const a = new Browser(await memoryLibrary(), site.accountId);
  keepAccount({ accountId: site.accountId, email: null });
  for (let n = 1; n <= books; n++) await a.add(n);
  await a.open();
  await a.sync2.getState().start();
  await settled();
  expect(await a.covers.getState().switchOn(a.status.shown)).toEqual({ kind: 'done' });
  await settled();
  const b = await newCoverDevice(site.accountId);
  await b.switchOn();
  await b.round();
  await a.pass(DAY);
  site.requests = [];
  return [a, b] as const;
}
/** As another tab would; resolves when it has it, and what it gives lets go of it. */
async function holdLock(name: string) {
  let free = () => undefined as void;
  let held: Promise<unknown> = Promise.resolve();
  await new Promise<void>((has) => {
    held = navigator.locks.request(name, () => {
      has();
      return new Promise<void>((resolve) => (free = resolve));
    });
  });
  return async () => {
    free();
    await held;
    await settled();
  };
}
const aboutBooks = () => site.requests.filter((request) => !request.includes('covers'));
const aboutCovers = () => site.requests.filter((request) => request.includes('covers'));

describe('by itself', () => {
  test('a cover that changed here goes online after a while, and the books are not asked for', async () => {
    const [a, b] = await pair();
    await a.found(1, 'one');
    await a.pass(MINUTE - 1);
    expect(site.requests).toEqual([]);
    await a.pass(2 * MINUTE);
    expect(site.requests).toEqual(['GET covers', 'PUT covers']);
    site.requests = [];
    await a.pass(3 * DAY);
    expect(site.requests).toEqual([]);
    await b.syncAll();
    expect(await b.word(1)).toBe('one');
  });

  test('one from another device comes after the exchange, wakes nobody, and is not sent back', async () => {
    const [a, b] = await pair();
    await b.find(1, 'one');
    await b.syncAll();
    site.requests = [];
    await a.tell('shown');
    await a.pass(MINUTE);
    expect(await a.word(1)).toBe('one');
    expect(site.requests).toEqual(['GET head', 'GET covers', 'POST covers/fetch']);
    site.requests = [];
    await a.pass(3 * DAY);
    expect(site.requests).toEqual([]);
    // Seen again: once for the books, and nothing about covers.
    await a.tell('shown');
    await a.pass(DAY);
    expect(site.requests).toEqual(['GET head']);
  });

  test('without "Sync automatically" only after "Sync now"', async () => {
    const [a] = await pair();
    keepAutoSync({ ...readAutoSync()!, off: true });
    await a.found(1, 'one');
    await a.pass(DAY);
    await a.open();
    await a.tell('shown');
    await a.pass(DAY);
    expect(site.requests).toEqual([]);
    await a.press();
    expect(site.requests).toEqual(['GET head', 'GET covers', 'PUT covers']);
    await a.found(2, 'two');
    await a.pass(DAY);
    expect(aboutCovers()).toHaveLength(2);
  });

  test('loaded by an exchange that has just ended, it goes on from there', async () => {
    const [a] = await pair();
    keepAutoSync({ ...readAutoSync()!, off: true });
    await a.found(1, 'one');
    await a.open(async () => void (await a.sync2.getState().syncNow()));
    expect(site.requests).toEqual(['GET head', 'GET covers', 'PUT covers']);
  });

  test('no more than 10 MB a day, both ways together, also after a reload; the rest follows', async () => {
    const [a, b] = await pair(20);
    const big = (n: number) => {
      const bytes = new Uint8Array(990_000);
      bytes.set(picture(`big ${n}`));
      return bytes;
    };
    let moved = 0;
    const { fetch } = globalThis;
    vi.stubGlobal('fetch', async (path: string, init: RequestInit) => {
      if (init.body instanceof Uint8Array && path.endsWith('covers')) moved += init.body.length;
      const response = await fetch(path, init);
      if (path.endsWith('fetch')) moved += (await response.clone().arrayBuffer()).byteLength;
      return response;
    });
    for (let n = 1; n <= 6; n++) await b.cover(n, big(n));
    await b.syncAll();
    for (let n = 7; n <= 15; n++) await a.cover(n, big(n));
    moved = 0;
    await a.tell('shown');
    await a.pass(30 * MINUTE);
    expect(a.covers.getState().end).toEqual({ kind: 'enough', whose: 'device' });
    expect(a.covers.getState().found!.left.count).toBe(5);
    await a.open();
    await a.tell('shown');
    await a.pass(30 * MINUTE);
    expect(moved).toBeGreaterThan(BYTES_BY_ITSELF * 0.9);
    // Beside the pictures a bundle has a head of some hundred bytes.
    expect(moved).toBeLessThan(BYTES_BY_ITSELF + 5000);
    expect(a.status.hadEnough?.whose).toBe('device');
    expect(a.covers.getState().found!.left).toEqual({ count: 5, bytes: 5 * 990_000 });
    site.requests = [];
    await a.pass(MINUTE);
    expect(aboutCovers()).toEqual([]);
    await a.pass(DAY);
    expect(a.covers.getState().found!.left.count).toBe(0);
    expect((await a.words()).filter((word) => word !== null)).toHaveLength(15);
  }, 60_000);

  test('where the browser keeps nothing, nothing moves by itself', async () => {
    const [a] = await pair();
    refuses = true;
    await a.found(1, 'one');
    await a.pass(DAY);
    expect(aboutCovers()).toEqual([]);
    // It looks again the next day.
    refuses = false;
    await a.pass(DAY);
    expect(aboutCovers()).toEqual(['GET covers', 'PUT covers']);
  });

  test('devices that get in each other’s way wait longer each time, and nothing is forgotten', async () => {
    const [a, b] = await pair();
    const { fetch } = globalThis;
    let isInTheWay = true;
    vi.stubGlobal('fetch', (path: string, init: RequestInit) =>
      isInTheWay && init.method === 'PUT'
        ? Promise.resolve(Response.json({ error: 'old-list' }, { status: 409 }))
        : fetch(path, init),
    );
    await a.found(1, 'one');
    const lists = () => site.requests.filter((request) => request === 'GET covers').length;
    await a.pass(MINUTE);
    expect(lists()).toBe(1);
    for (const [i, wait] of [1, 5, 15, 60, 60].entries()) {
      await a.pass(wait * MINUTE - 1000);
      expect(lists()).toBe(i + 1);
      await a.pass(1000);
      expect(lists()).toBe(i + 2);
    }
    isInTheWay = false;
    await a.pass(60 * MINUTE);
    await b.syncAll();
    expect(await b.word(1)).toBe('one');
    expect(aboutBooks().filter((request) => request.startsWith('PUT'))).toEqual([]);
  });

  test('once the server has had enough, nobody asks before midnight (UTC), also after a reload', async () => {
    const [a] = await pair();
    site.now = Math.ceil(site.now / DAY) * DAY + 10 * 60 * MINUTE;
    const { fetch } = globalThis;
    vi.stubGlobal('fetch', (path: string, init: RequestInit) => {
      if (!path.includes('covers')) return fetch(path, init);
      site.requests.push('refused');
      return Promise.resolve(
        Response.json({ error: 'covers-limit', what: 'requests' }, { status: 429 }),
      );
    });
    await a.found(1, 'one');
    await a.pass(2 * MINUTE);
    expect(aboutBooks()).toEqual(['refused']);
    await a.open();
    expect(await a.covers.getState().getAll()).toEqual({ kind: 'enough', whose: 'server' });
    await a.found(2, 'two');
    expect(a.status.hadEnough?.whose).toBe('server');
    await a.pass(13 * 60 * MINUTE);
    expect(site.requests.filter((request) => request === 'refused')).toHaveLength(1);
    vi.stubGlobal('fetch', fetch);
    await a.pass(2 * 60 * MINUTE);
    expect((await a.entries()).filter(({ agreed }) => agreed)).toHaveLength(2);
  });

  test('not while the page is hidden, a form is open or something else runs; then it goes on', async () => {
    const [a] = await pair();
    a.visible = false;
    await a.tell('hidden');
    await a.found(1, 'one');
    await a.pass(DAY);
    expect(aboutCovers()).toEqual([]);
    const close = openEditor();
    a.visible = true;
    await a.tell('shown');
    expect(aboutCovers()).toEqual([]);
    a.jobs.setState({ job: {} } as never);
    close();
    await settled();
    expect(aboutCovers()).toEqual([]);
    a.jobs.setState({ job: null } as never);
    await a.pass(MINUTE);
    expect(aboutCovers()).toEqual(['GET covers', 'PUT covers']);
  });

  test('while another tab is at it, this one asks nothing; then it looks for itself', async () => {
    const [a] = await pair();
    await a.found(1, 'one');
    const before = kept.get(COVERS_KEY);
    const free = await holdLock(COVERS_LOCK_NAME);
    await a.pass(3 * MINUTE);
    expect(a.covers.getState().end).toEqual({ kind: 'elsewhere' });
    expect(aboutCovers()).toEqual([]);
    // Nothing of the day is used up by it.
    expect(kept.get(COVERS_KEY)).toBe(before);
    expect(a.covers.getState().waits).toBe('elsewhere');
    await free();
    await a.pass(MINUTE);
    expect(aboutCovers()).toEqual(['GET covers', 'PUT covers']);
    expect(a.covers.getState().waits).toBeNull();
  });

  test('a restore ends a round that is running', async () => {
    const [a, b] = await pair();
    await b.find(1, 'one');
    await b.syncAll();
    site.before = (path) => {
      if (path.endsWith('fetch')) a.jobs.setState({ job: {} } as never);
    };
    await a.press();
    expect(await a.word(1)).toBeNull();
    site.before = () => undefined;
    a.jobs.setState({ job: null } as never);
    await a.pass(MINUTE);
    expect(await a.word(1)).toBe('one');
  });

  test('signed out in the middle: nothing is written, and nothing more is asked', async () => {
    const [a, b] = await pair();
    await b.find(1, 'one');
    await b.syncAll();
    site.before = (path) => void (path.endsWith('fetch') && keepAccount(null));
    await a.press();
    site.requests = [];
    await a.pass(DAY);
    expect(await a.word(1)).toBeNull();
    expect(aboutCovers()).toEqual([]);
  });
});

describe('what the reader does', () => {
  test('"Get all covers now" goes past what moves by itself, and waits for its end', async () => {
    const [a] = await pair(14);
    for (let n = 1; n <= 14; n++) {
      const bytes = new Uint8Array(900_000);
      bytes.set(picture(`big ${n}`));
      await a.cover(n, bytes);
    }
    expect(await a.covers.getState().getAll()).toEqual({ kind: 'done' });
    expect(a.covers.getState()).toMatchObject({ wantsAll: false, running: null });
    expect(a.status).toMatchObject({ covers: 14, online: 14 });
    expect(a.covers.getState().found!.room.count).toBe(14);
    // The day's allowance is as it was.
    await a.found(1, 'small');
    await a.pass(2 * MINUTE);
    expect(a.status.online).toBe(13);
    expect(a.status.pairs).toHaveLength(1);
  }, 60_000);

  test('that can be stopped, and nothing goes on by itself before there is a reason', async () => {
    const [a] = await pair(6);
    for (let n = 1; n <= 6; n++) {
      const bytes = new Uint8Array(900_000);
      bytes.set(picture(`big ${n}`));
      await a.cover(n, bytes);
    }
    const { getAll, stopGetAll } = a.covers.getState();
    let bundles = 0;
    site.before = (path, method) => {
      if (method === 'PUT' && path.endsWith('covers') && ++bundles === 1) stopGetAll();
    };
    expect(await getAll()).toBeNull();
    await settled();
    expect(a.covers.getState()).toMatchObject({ wantsAll: false, running: null, end: null });
    await a.pass(30 * MINUTE);
    expect(bundles).toBe(1);
    expect(a.status.isOn).toBe(true);
    // Before it has begun, too.
    a.online = false;
    const end = getAll();
    await settled();
    stopGetAll();
    expect(await end).toBeNull();
    a.online = true;
    await settled();
    expect(bundles).toBe(1);
    // The next exchange is a reason.
    await a.press();
    await a.pass(MINUTE);
    expect(a.status.online).toBe(6);
  });

  test('asked for without a network, it says so, and begins when there is one', async () => {
    const [a] = await pair();
    await a.found(1, 'one');
    a.online = false;
    const end = a.covers.getState().getAll();
    await settled();
    expect(a.covers.getState()).toMatchObject({ waits: 'offline', wantsAll: true, running: null });
    a.online = true;
    await a.tell('online');
    expect(await end).toEqual({ kind: 'done' });
    expect(a.covers.getState()).toMatchObject({ waits: null, wantsAll: false });
  });

  test('it does not try for ever: three times, then it says so', async () => {
    const [a] = await pair();
    await a.cover(1, picture('one'));
    site.wire = (path) => (path.includes('covers') ? 'lost' : 'ok');
    let end: unknown;
    void a.covers
      .getState()
      .getAll()
      .then((ended) => (end = ended));
    await settled();
    expect(aboutCovers()).toHaveLength(1);
    await a.pass(3 * MINUTE);
    expect(aboutCovers()).toHaveLength(4);
    expect(end).toEqual({ kind: 'unavailable' });
    expect(a.covers.getState().wantsAll).toBe(false);
  });

  test('switched off in the middle it ends, and the switch stays off', async () => {
    const [a, b] = await pair();
    await b.find(1, 'one');
    await b.syncAll();
    let off: Promise<void> | undefined;
    site.before = (path) => {
      if (path.endsWith('fetch')) off = a.covers.getState().switchOff();
    };
    const all = a.covers.getState().getAll();
    await settled();
    expect(await all).toBeNull();
    await off;
    expect(await a.word(1)).toBeNull();
    expect(a.status).toMatchObject({ isOn: false, isDeleted: false });
    site.requests = [];
    await a.press();
    await a.pass(DAY);
    expect(aboutCovers()).toEqual([]);
    expect(await a.covers.getState().getAll()).toEqual({ kind: 'off' });
  });

  test('an exchange ended long before anybody looked at the switch: the first press counts', async () => {
    const a = new Browser(await memoryLibrary(), site.accountId);
    keepAccount({ accountId: site.accountId, email: null });
    await a.add(1);
    await a.open(async () => void (await a.sync2.getState().start()));
    expect(a.status.shown.epoch).toBe(1);
    expect(a.covers.getState().possible).toBe(true);
    expect(await a.covers.getState().switchOn(a.status.shown)).toEqual({ kind: 'done' });
  });
  test('but what was said of another account is not taken for that of this one', async () => {
    const [a, b] = await pair();
    await b.deleteOnline();
    const bob = await site.signIn('bob');
    await site.signIn('ann');
    await a.open(async () => {
      await a.sync2.getState().syncNow();
      expect(a.sync2.getState().covers).toMatchObject({ epoch: 2 });
      // In another tab; this one only reads it.
      await a.moveTo(bob);
      await site.signIn('bob');
      await a.syncBooks();
      await a.sync2.getState().refresh();
    });
    expect(a.status.shown).toMatchObject({ account: bob, epoch: null });
    keepAccount({ accountId: bob, email: null });
    expect(await a.covers.getState().switchOn(a.status.shown)).toEqual({ kind: 'outdated' });
    expect(a.status.shown.epoch).toBe(1);
    expect(await a.covers.getState().switchOn(a.status.shown)).toEqual({ kind: 'done' });
  });

  test('the yes counts only for the library and the account that it was said to', async () => {
    const [a] = await pair();
    const { switchOn, switchOff } = a.covers.getState();
    await switchOff();
    expect(await switchOn({ ...a.status.shown, link: 'another' })).toEqual({ kind: 'outdated' });
    expect(await switchOn({ ...a.status.shown, account: 'another' })).toEqual({ kind: 'outdated' });
    expect(a.status.isOn).toBe(false);
    expect(await switchOn(a.status.shown)).toEqual({ kind: 'done' });
    expect(a.status.isOn).toBe(true);
  });

  test('a server from before the covers: not possible, and the books sync as ever', async () => {
    const [a] = await pair();
    await a.covers.getState().switchOff();
    const { fetch } = globalThis;
    vi.stubGlobal('fetch', async (path: string, init: RequestInit) => {
      const response = await fetch(path, init);
      if (!path.endsWith('head')) return response;
      const { covers, epoch, coversRev, ...old } = (await response.json()) as Record<
        string,
        unknown
      >;
      expect([covers, epoch, coversRev]).not.toContain(undefined);
      return Response.json(old);
    });
    expect(await a.covers.getState().switchOn(a.status.shown)).toEqual({ kind: 'not-possible' });
    expect(a.covers.getState().possible).toBe(false);
    await a.press();
    expect(a.sync2.getState()).toMatchObject({ outcome: { kind: 'done' }, covers: null });
  });

  test('the server has given all its places: not possible, and nothing is switched on', async () => {
    const [a] = await pair();
    await a.covers.getState().switchOff();
    const { fetch } = globalThis;
    vi.stubGlobal('fetch', async (path: string, init: RequestInit) => {
      const response = await fetch(path, init);
      if (!path.endsWith('head')) return response;
      return Response.json({ ...((await response.json()) as object), covers: false });
    });
    expect(await a.covers.getState().switchOn(a.status.shown)).toEqual({ kind: 'not-possible' });
    expect(a.status.isOn).toBe(false);
  });

  test('the question with both pictures, and the answers', async () => {
    const [a, b] = await pair();
    for (const n of [1, 2, 3]) await b.find(n, `b${n}`);
    await b.syncAll();
    for (const n of [1, 2, 3]) await a.cover(n, picture(`a${n}`));
    await a.press();
    const { pairs } = a.status;
    expect(pairs.map(({ title }) => title)).toEqual(['B1', 'B2', 'B3']);
    const both = await a.covers.getState().pictures(pairs);
    if (both === null || both === 'outdated') throw new Error(String(both));
    expect([...both.values()].map(({ mine, online }) => [wordOf(mine), wordOf(online)])).toEqual([
      ['a1', 'b1'],
      ['a2', 'b2'],
      ['a3', 'b3'],
    ]);
    const { answer } = a.covers.getState();
    expect(await answer(pairs.slice(0, 1), 'use-online')).toBe(1);
    expect(await answer(pairs.slice(1, 2), 'use-mine')).toBe(1);
    expect(await answer(pairs.slice(2), 'left')).toBe(1);
    await a.pass(MINUTE);
    await b.syncAll();
    expect(await a.words()).toEqual(['b1', 'a2', 'a3']);
    expect(await b.words()).toEqual(['b1', 'a2', 'b3']);
    expect(a.status).toMatchObject({ pairs: [], left: [{ title: 'B3' }], online: 2 });
    // What was left can be answered later.
    expect(await answer(a.status.left, 'use-online')).toBe(1);
    await a.pass(MINUTE);
    expect(await a.words()).toEqual(['b1', 'a2', 'b3']);
    expect(MAX_BUNDLE_COVERS).toBeGreaterThanOrEqual(3);
  });

  test('what is left as it is, with the reason', async () => {
    const [a, b] = await pair();
    await b.find(3, 'three');
    await b.syncAll();
    await a.press();
    await a.takeAway(3);
    await a.cover(1, picture('!strange'));
    await a.cover(2, new Uint8Array(1_000_001));
    await a.press();
    expect(a.status.exceptions).toEqual([
      { id: await a.idOf(1), title: 'B1', why: 'unsupported' },
      { id: await a.idOf(2), title: 'B2', why: 'too-big' },
      { id: await a.idOf(3), title: 'B3', why: 'removed' },
    ]);
    expect(await a.covers.getState().sizeHere()).toBe(1_000_001 + '!strange'.length);
  });

  test('deleting them online switches off here and elsewhere; stopping forgets the yes', async () => {
    const [a, b] = await pair();
    await a.found(1, 'one');
    await a.pass(2 * MINUTE);
    expect(a.covers.getState().found).toEqual({
      left: { count: 0, bytes: 0 },
      room: { count: 1, bytes: COVER_ROW_BYTES + 3 },
    });
    expect(await a.covers.getState().deleteOnline(a.status.shown)).toEqual({ kind: 'done' });
    expect(a.status).toMatchObject({ isOn: false, isDeleted: true });
    expect(a.covers.getState().found).toBeNull();
    expect(await b.syncAll()).toEqual({ kind: 'off' });
    await a.covers.getState().switchOn(a.status.shown);
    await settled();
    await a.sync2.getState().stop();
    await settled();
    expect(a.status).toBeNull();
    expect(await a.state()).toBeNull();
    expect(await a.word(1)).toBe('one');
  });
});

describe('the histories of the review', () => {
  test('1: the question to delete was open while another device deleted and sent anew: nothing is deleted', async () => {
    const [a, b] = await pair();
    await a.found(1, 'one');
    await a.pass(2 * MINUTE);
    const { shown } = a.status;
    await b.syncAll();
    await b.deleteOnline();
    await b.switchOn();
    await b.syncAll();
    const { deleteOnline, switchOn } = a.covers.getState();
    expect(await deleteOnline(shown)).toEqual({ kind: 'outdated' });
    // What is shown now is new, and so it can be said again.
    expect(a.status).toMatchObject({ isOn: false, isDeleted: true, shown: { epoch: 2 } });
    expect(await switchOn(shown)).toEqual({ kind: 'outdated' });
    expect(a.status.isOn).toBe(false);
    expect(await b.syncAll()).toBeNull();
    expect((await b.state())!.isOn).toBe(true);
    expect(await deleteOnline(a.status.shown)).toEqual({ kind: 'done' });
    expect(await b.syncAll()).toEqual({ kind: 'off' });
  });

  test('1: the switch was looked at before anybody knew of what is online: it asks, and is said again', async () => {
    const [a, b] = await pair();
    await b.deleteOnline();
    await a.sync2.getState().stop();
    await a.sync2.getState().start();
    await a.open();
    // Stored nowhere, and no exchange since the start of the app.
    expect(a.status.shown.epoch).toBeNull();
    const { switchOn, deleteOnline } = a.covers.getState();
    expect(await deleteOnline(a.status.shown)).toEqual({ kind: 'outdated' });
    expect(a.status.shown.epoch).toBe(2);
    expect(await switchOn(a.status.shown)).toEqual({ kind: 'done' });
  });

  test('2: the question of one account is open while syncing goes on with another', async () => {
    const [a, b] = await pair();
    await b.find(1, 'other');
    await b.syncAll();
    await a.cover(1, picture('mine'));
    await a.press();
    const { pairs } = a.status;
    expect(pairs).toHaveLength(1);
    const { pictures, answer } = a.covers.getState();
    expect(await pictures(pairs)).not.toBeNull();
    // Off and on again in another tab: it is another question by then.
    await switchCoversOff(a.lib);
    await a.switchOn();
    site.requests = [];
    expect(await pictures(pairs)).toBe('outdated');
    expect(aboutCovers()).toEqual([]);
    const bob = await site.signIn('bob');
    keepAccount({ accountId: bob, email: null });
    site.requests = [];
    // Signed in as another one already, though the library is still synced with the first.
    expect(await pictures(pairs)).toBe('outdated');
    expect(await answer(pairs, 'use-mine')).toBe(0);
    await a.moveTo(bob);
    expect(await pictures(pairs)).toBe('outdated');
    expect(await answer(pairs, 'use-mine')).toBe(0);
    expect(site.requests).toEqual([]);
  });

  test('4: a round that a restore or a join has overtaken begins again at once', async () => {
    const [a, b] = await pair();
    await b.find(1, 'one');
    await b.syncAll();
    const overtake = () =>
      a.lib.db.batch([
        { sql: "UPDATE web_meta SET value = value + 1 WHERE key = 'covers_library'" },
      ]);
    let times = 0;
    site.before = async (path) => {
      if (path.endsWith('fetch') && times++ === 0) await overtake();
    };
    await a.press();
    expect(times).toBe(2);
    expect(await a.word(1)).toBe('one');
    // But not for ever.
    site.before = () => undefined;
    await b.choose(1, 'two');
    await b.syncAll();
    site.before = async (path) => {
      if (path.endsWith('fetch')) await overtake();
    };
    site.requests = [];
    await a.press();
    expect(aboutCovers().filter((request) => request === 'GET covers')).toHaveLength(4);
  });

  test('8: what may move in a day is of the device, not of the account', () => {
    const limits = new CoversLimits(() => site.now);
    limits.takeBytes(BYTES_BY_ITSELF - 10);
    limits.stopForToday('ann');
    limits.keepFound('ann', { left: { count: 1, bytes: 1 }, room: { count: 1, bytes: 1 } });
    // Another account is asked, in another tab too.
    const other = new CoversLimits(() => site.now);
    expect([other.isStopped('bob'), other.found('bob')]).toEqual([false, null]);
    other.wait('bob');
    expect(other.bytesLeft).toBe(10);
    expect(other.takeBytes(11)).toBe(false);
    other.chargeBytes(100);
    expect(limits.bytesLeft).toBe(0);
    for (let i = 0; i < 15; i++) expect(limits.takeList()).toBe(true);
    expect(other.takeList()).toBe(false);
    other.keepFound('bob', { left: { count: 2, bytes: 2 }, room: { count: 1, bytes: 1 } });
    site.now += DAY;
    expect(other.takeList()).toBe(true);
    // What waits still does.
    expect(limits.found('bob')?.left.count).toBe(2);
    expect(limits.bytesLeft).toBe(BYTES_BY_ITSELF);
  });

  test('9: too little room here: nothing more by itself on that day, and it says why', async () => {
    const [a, b] = await pair();
    await b.find(1, 'one');
    await b.syncAll();
    a.room = 5;
    await a.press();
    expect(a.covers.getState().end).toEqual({ kind: 'no-space' });
    const until = Math.ceil((site.now + 1) / DAY) * DAY;
    expect(a.status.hadEnough).toEqual({ whose: 'space', until });
    expect(a.covers.getState().found!.left).toEqual({ count: 1, bytes: 3 });
    site.requests = [];
    await a.press();
    await a.pass(until - site.now - 1);
    expect(aboutCovers()).toEqual([]);
    // The reader has made room, and asks for it.
    a.room = 1_000_000;
    expect(await a.covers.getState().getAll()).toEqual({ kind: 'done' });
    expect(await a.word(1)).toBe('one');
  });

  test('B and C: the books are synced while covers are on their way, in any tab', async () => {
    const [a] = await pair();
    const free = await holdLock(COVERS_LOCK_NAME);
    await a.press();
    expect(a.sync2.getState().outcome).toMatchObject({ kind: 'done' });
    await free();
  });

  test('E: the picture online is another by now: the question goes, and comes anew with that one', async () => {
    const [a, b] = await pair();
    await b.find(1, 'other');
    await b.syncAll();
    await a.cover(1, picture('mine'));
    await a.press();
    const old = a.status.pairs;
    expect(old).toHaveLength(1);
    await b.choose(1, 'newer');
    await b.syncAll();
    // This one has asked for all the lists that it may by itself.
    const limits = new CoversLimits(() => site.now);
    while (limits.takeList());
    limits.restForToday('device');
    const { pictures, answer } = a.covers.getState();
    expect(await pictures(old)).toBe('outdated');
    expect(a.status.pairs).toEqual([]);
    await settled();
    expect(await answer(old, 'use-mine')).toBe(0);
    const { pairs } = a.status;
    expect(pairs).toHaveLength(1);
    expect(pairs[0]!.rev).toBeGreaterThan(old[0]!.rev);
    const both = await pictures(pairs);
    if (both === null || both === 'outdated') throw new Error(String(both));
    expect(wordOf(both.get(pairs[0]!.id)!.online)).toBe('newer');
    // Deleted online: there is nothing to ask any more.
    await b.deleteOnline();
    expect(await pictures(pairs)).toBe('outdated');
    expect(a.status).toMatchObject({ isOn: false, isDeleted: true, pairs: [] });
  });

  test.each(['this', 'another'])(
    'E: while a round runs whose list is older, in %s tab: the old question does not come back',
    async (tab) => {
      const [a, b] = await pair();
      await b.find(1, 'other');
      await b.syncAll();
      await a.cover(1, picture('mine'));
      await a.press();
      const old = a.status.pairs;
      const second = createCoversStore({
        ...{ lib: a.lib, sync: a.sync2, jobs: a.jobs },
        page: { ...a.page, watch: () => () => undefined, later: () => () => undefined },
      });
      ends.push(second.stop);
      const { pictures } = (tab === 'this' ? a.covers : second.store).getState();
      // Something for the round to do after it has read its list.
      await b.find(2, 'two');
      await b.syncAll();
      let said: unknown;
      const revs = new Set<number>();
      site.before = async (path) => {
        if (!path.endsWith('fetch') || said !== undefined) return;
        said = null;
        await b.choose(1, 'newer');
        await b.syncAll();
        said = await pictures(old);
        const { batch } = a.lib.db;
        a.lib.db.batch = async (statements) => {
          const done = await batch(statements);
          // Under the lock that this is written in.
          const sql = "SELECT note_rev FROM web_cover_sync WHERE note = 'question'";
          for (const row of await a.lib.db.select(sql)) revs.add(Number(row.note_rev));
          return done;
        };
      };
      await a.press();
      await a.pass(MINUTE);
      expect(said).toBe('outdated');
      expect(await a.word(2)).toBe('two');
      await a.covers.getState().refresh();
      const { pairs } = a.status;
      expect(pairs).toHaveLength(1);
      expect(pairs[0]!.rev).toBeGreaterThan(old[0]!.rev);
      expect([...revs]).toEqual([pairs[0]!.rev]);
    },
  );

  test('G: all books are read a few times in a round, however many bundles it has', async () => {
    const [a, b] = await pair(170);
    for (let n = 1; n <= 170; n++) await b.find(n, `p${n}`);
    await b.syncAll();
    const { select } = a.lib.db;
    let reads = 0;
    a.lib.db.select = (sql, bind) => {
      if (sql.includes('LEFT JOIN web_covers') && !sql.includes('json_each')) reads++;
      return select(sql, bind);
    };
    site.requests = [];
    await a.press();
    a.lib.db.select = select;
    expect(site.requests.filter((request) => request.endsWith('fetch')).length).toBeGreaterThan(4);
    expect(a.status.online).toBe(170);
    // After the exchange, for the round, and after it.
    expect(reads).toBe(3);
  });

  test('how many covers are online: by the last list, and what this device has done since', async () => {
    const a = new Browser(await memoryLibrary(), site.accountId);
    keepAccount({ accountId: site.accountId, email: null });
    for (const n of [1, 2, 3]) await a.add(n);
    await a.open();
    await a.sync2.getState().start();
    await settled();
    // No list was read yet.
    expect(a.status.onlineTotal).toBeNull();
    const b = await newCoverDevice(site.accountId);
    await b.switchOn();
    for (const n of [1, 2]) await b.find(n, `of b ${n}`);
    await b.syncAll();
    for (const n of [1, 2]) await a.cover(n, picture(`of a ${n}`));
    await a.covers.getState().switchOn(a.status.shown);
    await settled();
    // All of them differ.
    expect(a.status).toMatchObject({ online: 0, onlineTotal: 2, pairs: [{}, {}] });
    await a.found(3, 'three');
    await a.pass(2 * MINUTE);
    expect(a.status).toMatchObject({ online: 1, onlineTotal: 3 });
    // The server keeps what is taken away here.
    await a.takeAway(3);
    await a.pass(2 * MINUTE);
    expect(a.status).toMatchObject({ online: 0, onlineTotal: 3 });
    await a.open();
    expect(a.status.onlineTotal).toBe(3);
    // Deleted by another device while this one was switched off, and some were sent since.
    await a.covers.getState().switchOff();
    expect(a.status.onlineTotal).toBe(3);
    await b.deleteOnline();
    await a.press();
    expect(a.status).toMatchObject({ isDeleted: false, onlineTotal: null });
    await b.switchOn();
    await b.syncAll();
    await a.covers.getState().switchOn(a.status.shown);
    await settled();
    // This one had the third, and it was taken away here.
    expect(a.status.onlineTotal).toBe(2);
    expect(await a.covers.getState().deleteOnline(a.status.shown)).toEqual({ kind: 'done' });
    expect(a.status).toMatchObject({ isDeleted: true, onlineTotal: 0 });
  });

  test('deleting them got no answer: nobody knows, also after a reload, until it is asked again', async () => {
    const [a] = await pair();
    await a.found(1, 'one');
    await a.pass(2 * MINUTE);
    site.wire = (path) => (path.endsWith('clear') ? 'lost' : 'ok');
    const { shown } = a.status;
    expect(await a.covers.getState().deleteOnline(shown)).toEqual({ kind: 'unavailable' });
    site.wire = () => 'ok';
    await a.open();
    expect(a.status).toMatchObject({ isOn: false, isClearing: true, isDeleted: false });
    expect(await a.covers.getState().deleteOnline(a.status.shown)).toEqual({ kind: 'done' });
    expect(a.status).toMatchObject({ isOn: false, isClearing: false, isDeleted: true });
    // The reader wants them online after all: then it is not open any more.
    await a.covers.getState().switchOn(a.status.shown);
    site.wire = (path) => (path.endsWith('clear') ? 'lost' : 'ok');
    await a.covers.getState().deleteOnline(a.status.shown);
    await a.covers.getState().switchOn(a.status.shown);
    expect(a.status).toMatchObject({ isOn: true, isClearing: false });
    await settled();
    // Where only the answer was lost, the next exchange knows.
    site.wire = (path) => (path.endsWith('clear') ? 'unanswered' : 'ok');
    await a.covers.getState().deleteOnline(a.status.shown);
    expect(a.status).toMatchObject({ isClearing: true, isDeleted: false });
    site.wire = () => 'ok';
    await a.press();
    expect(a.status).toMatchObject({ isClearing: false, isDeleted: true });
  });
});
