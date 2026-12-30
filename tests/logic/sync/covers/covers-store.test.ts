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
import { BYTES_BY_ITSELF } from '../../../../src/logic/sync/covers/covers-limits';
import {
  COVERS_LOCK_NAME,
  createCoversStore,
  type CoversStoreState,
} from '../../../../src/logic/sync/covers/covers-store';
import { createSyncStore, type SyncStoreState } from '../../../../src/logic/sync/sync-store';
import { memoryLibrary } from '../../../helpers/library';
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
  expect(await a.covers.getState().switchOn(a.status)).toEqual({ kind: 'done' });
  await settled();
  const b = await newCoverDevice(site.accountId);
  await b.switchOn();
  await b.round();
  await a.pass(DAY);
  site.requests = [];
  return [a, b] as const;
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
    expect(a.status.hadEnough).toBe('device');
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
    expect(a.status.hadEnough).toBe('server');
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

  test('while another tab is at it, this one asks nothing; seen again, it looks once more', async () => {
    const [a] = await pair();
    await a.found(1, 'one');
    let isTheirs = true;
    vi.stubGlobal('navigator', {
      locks: {
        request: (name: string, options: LockOptions, work: (lock: Lock | null) => unknown) =>
          Promise.resolve(work(name === COVERS_LOCK_NAME && isTheirs ? null : ({} as Lock))),
      },
    });
    await a.pass(3 * MINUTE);
    expect(a.covers.getState().end).toEqual({ kind: 'elsewhere' });
    expect(aboutCovers()).toEqual([]);
    isTheirs = false;
    await a.tell('shown');
    await a.pass(MINUTE);
    expect(aboutCovers()).toEqual(['GET covers', 'PUT covers']);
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

  test('the yes counts only for the library and the account that it was said to', async () => {
    const [a] = await pair();
    const { status, switchOn, switchOff } = a.covers.getState();
    await switchOff();
    expect(await switchOn({ ...status!, link: 'another' })).toEqual({ kind: 'outdated' });
    expect(await switchOn({ ...status!, account: 'another' })).toEqual({ kind: 'outdated' });
    expect(a.status.isOn).toBe(false);
    expect(await switchOn(status!)).toEqual({ kind: 'done' });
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
    expect(await a.covers.getState().switchOn(a.status)).toEqual({ kind: 'not-possible' });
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
    expect(await a.covers.getState().switchOn(a.status)).toEqual({ kind: 'not-possible' });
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
    const both = (await a.covers.getState().pictures(pairs))!;
    expect([...both.values()].map(({ mine, online }) => [wordOf(mine), wordOf(online)])).toEqual([
      ['a1', 'b1'],
      ['a2', 'b2'],
      ['a3', 'b3'],
    ]);
    const other = pairs.map((pair, i) => ({ ...pair, rev: pair.rev + (i === 0 ? 1 : 0) }));
    const shown = [...(await a.covers.getState().pictures(other))!.values()];
    expect(shown.map(({ online }) => online && wordOf(online))).toEqual([null, 'b2', 'b3']);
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
    expect(await a.covers.getState().deleteOnline(a.status)).toEqual({ kind: 'done' });
    expect(a.status).toMatchObject({ isOn: false, isDeleted: true });
    expect(a.covers.getState().found).toBeNull();
    expect(await b.syncAll()).toEqual({ kind: 'off' });
    await a.covers.getState().switchOn(a.status);
    await settled();
    await a.sync2.getState().stop();
    await settled();
    expect(a.status).toBeNull();
    expect(await a.state()).toBeNull();
    expect(await a.word(1)).toBe('one');
  });
});
