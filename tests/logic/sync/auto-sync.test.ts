// When the library is synced by itself (src/logic/sync/auto-sync.ts), with a clock of its own, the
// real store and exchange, and the real server code behind them.
import { MAX_SAVES_BEFORE_AUTO_STOPS } from '../../../server/sync-protocol';
import { COPY_SCHEMA } from '../../../src/logic/sync/sync-state';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createStore, type StoreApi } from 'zustand/vanilla';
import { createBackup } from '../../../src/core/helpers/backup/backup-export';
import { restoreBackup } from '../../../src/core/helpers/backup/backup-import';
import { restoredStatement } from '../../../src/database/sync-row';
import { keepAccount } from '../../../src/logic/account/account-device';
import type { LibraryJobState } from '../../../src/logic/library-job-store';
import { openEditor } from '../../../src/logic/open-editors';
import {
  AUTO_SYNC_KEY,
  keepAutoSync,
  readAutoSync,
  type AutoSync,
} from '../../../src/logic/sync/auto-pref';
import {
  ASKS_A_DAY,
  ASKS_BY_LOOKING,
  startAutoSync,
  type PageEvent,
} from '../../../src/logic/sync/auto-sync';
import {
  newSyncState,
  readSyncState,
  writeSyncStateStatement,
} from '../../../src/logic/sync/sync-state';
import {
  createSyncStore,
  SYNC_LOCK_NAME,
  type SyncStoreState,
} from '../../../src/logic/sync/sync-store';
import { memoryLibrary } from '../../helpers/library';
import { webLocks } from '../../helpers/web-locks';
import { Device, forget, newDevice } from './device';
import { testSite, type TestSite } from './site';

/** Whose storage it is at the moment: the listeners are one browser's, as in the app. */
const using = vi.hoisted((): { browser: unknown } => ({ browser: null }));
vi.mock('../../../src/logic/sync/auto-pref', async (original) => {
  const real = await original<typeof import('../../../src/logic/sync/auto-pref')>();
  return {
    ...real,
    watchAutoSync: (listener: () => void) => {
      const { browser } = using;
      return real.watchAutoSync(() => using.browser === browser && listener());
    },
  };
});

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;

let site: TestSite;
beforeEach(async () => {
  site = await testSite();
  vi.spyOn(console, 'warn').mockImplementation(() => undefined);
});
const opened: Browser[] = [];
afterEach(() => {
  opened.splice(0).forEach((one) => one.close());
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

/** A browser: its storage, its page and its timers. The site's clock is everybody's. */
class Browser {
  readonly kept = new Map<string, string>();
  refuses = false;
  /** Not one letter more than there are. */
  full = false;
  visible = true;
  online = true;
  attention = 0;
  readonly jobs = createStore<{ job: LibraryJobState['job'] }>(() => ({ job: null }));
  store!: StoreApi<SyncStoreState>;
  private timer: { at: number; work: () => void } | null = null;
  private tell: (event: PageEvent) => void = () => undefined;
  private leave = () => undefined as void;
  private runs: Promise<unknown>[] = [];

  constructor(readonly device: Device) {
    device.lib.now = () => site.now;
    opened.push(this);
  }

  /** All that this browser does happens with its own storage. */
  async use<T>(work: () => T | Promise<T>): Promise<T> {
    using.browser = this;
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => this.kept.get(key) ?? null,
      setItem: (key: string, value: string) => {
        const longer = value.length > (this.kept.get(key)?.length ?? 0);
        if (this.refuses || (this.full && longer)) throw new Error('full');
        this.kept.set(key, value);
      },
      removeItem: (key: string) => this.kept.delete(key),
    });
    const result = await work();
    await this.settled();
    return result;
  }

  private async settled() {
    for (let quiet = 0; quiet < 3; quiet++) {
      if (this.runs.length > 0) quiet = 0;
      await Promise.all(this.runs.splice(0));
      for (let i = 0; i < 20; i++) await new Promise((resolve) => setImmediate(resolve));
    }
  }

  /** The app is opened (again): what was only in memory is gone. */
  async open() {
    this.leave();
    await this.use(async () => {
      const { lib } = this.device;
      this.store = createSyncStore(lib, this.jobs as never);
      const { syncItself } = this.store.getState();
      this.store.setState({
        syncItself: (itself) => {
          const run = syncItself(itself);
          if (run) this.runs.push(run);
          return run;
        },
      });
      await this.store.getState().refresh();
      const stop = startAutoSync({
        lib,
        store: this.store,
        jobs: this.jobs as never,
        page: {
          isVisible: () => this.visible,
          isOnline: () => this.online,
          watch: (listener) => {
            this.tell = listener;
            return () => (this.tell = () => undefined);
          },
          later: (ms, work) => {
            const timer = { at: site.now + ms, work };
            this.timer = timer;
            return () => {
              if (this.timer === timer) this.timer = null;
            };
          },
        },
        onAttention: () => this.attention++,
      });
      this.leave = () => {
        stop();
        this.timer = null;
      };
    });
  }

  close = () => this.leave();
  get next() {
    return this.timer?.at ?? null;
  }
  async ring() {
    const { work } = this.timer!;
    this.timer = null;
    await this.use(work);
  }
  page(event: PageEvent) {
    return this.use(() => this.tell(event));
  }
  /** In the middle of something. */
  hideNow() {
    this.visible = false;
    this.tell('hidden');
  }
  hide() {
    return this.use(() => this.hideNow());
  }
  show() {
    this.visible = true;
    return this.page('shown');
  }
  /** The reader changes a book, as the app does it. */
  type(notes: string, n = 1) {
    return this.use(async () => {
      await this.device.set(n, 'notes', notes);
      this.device.lib.events.emit({ kind: 'books' });
    });
  }
  /** The switch on the account page. */
  turn(on: boolean) {
    return this.use(() => keepAutoSync({ ...readAutoSync()!, off: on ? undefined : true }));
  }
  /** "Sync now" on the account page, which says who is signed in. */
  press() {
    return this.use(() => {
      this.store.getState().follow(site.accountId);
      return this.store.getState().syncNow();
    });
  }
  /** What the storage has: also what this page would find after a reload. */
  get stored(): AutoSync | null {
    return JSON.parse(this.kept.get(AUTO_SYNC_KEY) ?? 'null') as AutoSync | null;
  }
  /** Another tab changes it: without a word, or with the browser's event. */
  otherTab(auto: AutoSync | null, tells = true) {
    if (auto) this.kept.set(AUTO_SYNC_KEY, JSON.stringify(auto));
    else this.kept.delete(AUTO_SYNC_KEY);
    if (tells) this.tell('kept');
  }
  auto(): Promise<AutoSync | null> {
    return this.use(readAutoSync);
  }
  notes = async () => (await this.device.books()).map((one) => one.notes);
}

/** So much time goes by, with every timer in its turn. */
async function pass(ms: number, browsers: readonly Browser[]) {
  const until = site.now + ms;
  for (;;) {
    const next = browsers
      .filter((one) => one.next !== null && one.next <= until)
      .sort((a, b) => a.next! - b.next!)[0];
    if (!next) break;
    site.now = Math.max(site.now, next.next!);
    await next.ring();
  }
  site.now = until;
}

async function browser() {
  const lib = await memoryLibrary();
  const one = new Browser(new Device(lib, site.accountId));
  await one.use(() => keepAccount({ accountId: site.accountId, email: null }));
  await one.open();
  return one;
}
/** Who has started syncing, and has agreed to it. */
async function started(books = 1) {
  const one = await browser();
  one.device.lib.now = () => site.now;
  for (let i = 1; i <= books; i++) await one.device.add(i);
  await one.use(async () => {
    one.store.getState().follow(site.accountId);
    await one.store.getState().start();
  });
  expect(one.store.getState().outcome?.kind).toBe('done');
  return one;
}
async function pair(books = 1) {
  const a = await started(books);
  const b = await started(0);
  site.requests = [];
  return [a, b] as const;
}
/** The server says nothing else. */
const answersOnly = (error: string, status: number) =>
  vi.stubGlobal('fetch', () => Promise.resolve(Response.json({ error }, { status })));
const saves = () => site.requests.filter((request) => request === 'PUT copy').length;

describe('what the reader has agreed to', () => {
  it('starting switches it on; whoever started before stays by hand', async () => {
    const a = await started();
    const { link } = (await readSyncState(a.device.lib.db))!;
    expect(await a.auto()).toEqual({ link, account: site.accountId });
    a.kept.delete(AUTO_SYNC_KEY);
    site.requests = [];
    await a.open();
    await a.type('typed');
    await pass(2 * DAY, [a]);
    expect(site.requests).toEqual([]);
  });

  it('is of one start of syncing: another one inherits nothing', async () => {
    const a = await started();
    await a.use(() => keepAutoSync({ link: 'an-older-one', account: site.accountId }));
    site.requests = [];
    await a.open();
    await pass(DAY, [a]);
    expect(site.requests).toEqual([]);
    expect(await a.auto()).toBeNull();
  });

  it('what another start of syncing asks for is not said of this one', async () => {
    const [a] = await pair();
    await a.use(() => keepAutoSync({ link: 'an-older-one', account: site.accountId }));
    vi.stubGlobal('fetch', () =>
      Promise.resolve(Response.json({ error: 'signed-out' }, { status: 401 })),
    );
    await a.press();
    expect(a.store.getState().outcome?.kind).toBe('signed-out');
    expect(await a.auto()).toEqual({ link: 'an-older-one', account: site.accountId });
  });

  it('ends with stopping, also when that itself fails, and with the account', async () => {
    const [a, b] = await pair();
    a.device.lib.db.batch = () => Promise.reject(new Error('disk full'));
    await a.use(() => a.store.getState().stop());
    expect(await a.auto()).toBeNull();
    await b.use(() => b.store.getState().stop('somebody-else'));
    expect(await b.auto()).not.toBeNull();
    await b.use(() => b.store.getState().stop(site.accountId));
    expect(await b.auto()).toBeNull();
  });

  describe.each([['instead of another account'], ['for the first time']])('starting %s', (how) => {
    it.each(['before it is written', 'as it is written', 'join', 'head', 'copy'])(
      'and stopped at once (%s): nothing is ever sent by itself',
      async (when) => {
        const a = await browser();
        await a.device.add(1);
        let before: string | undefined;
        if (how !== 'for the first time') {
          const old = newSyncState('somebody-else');
          before = old.link;
          await a.device.lib.db.batch([writeSyncStateStatement(old)]);
          await a.use(() => keepAutoSync({ link: old.link, account: 'somebody-else' }));
          await a.open();
        }
        site.requests = [];
        let stopped: Promise<boolean> | undefined;
        const stop = () => void (stopped ??= a.store.getState().stop());
        site.before = (path) => {
          if (path.endsWith(when)) stop();
        };
        const { db } = a.device.lib;
        const batch = db.batch.bind(db);
        db.batch = async (statements) => {
          const isLink = statements.some(({ sql }) => sql.includes('INTO web_sync'));
          if (isLink && when === 'before it is written') stop();
          const result = await batch(statements);
          if (isLink && when === 'as it is written') stop();
          return result;
        };
        await a.use(async () => {
          a.store.getState().follow(site.accountId);
          await a.store.getState().start(before);
          await stopped;
        });
        db.batch = batch;
        expect(stopped).toBeDefined();
        expect(a.stored).toBeNull();
        expect(await readSyncState(db)).toBeNull();
        expect(a.store.getState()).toMatchObject({ synced: null, running: null });
        site.before = () => undefined;
        site.requests = [];
        await a.type('typed');
        await pass(2 * DAY, [a]);
        await a.open();
        await a.show();
        await pass(2 * DAY, [a]);
        expect(site.requests).toEqual([]);
      },
    );
  });

  it('nothing while signed out, or signed in as somebody else; it goes on afterwards', async () => {
    const [a] = await pair();
    for (const who of [null, { accountId: 'somebody-else', email: null }]) {
      await a.use(() => keepAccount(who));
      await a.open();
      await a.type(`typed by ${who?.accountId ?? 'nobody'}`);
      await pass(2 * DAY, [a]);
    }
    expect(site.requests).toEqual([]);
    await a.use(() => {
      keepAccount({ accountId: site.accountId, email: null });
      a.store.getState().follow(site.accountId);
    });
    expect(saves()).toBe(1);
  });

  it('switching off, or signing out, ends what is under way', async () => {
    for (const end of [
      () => void keepAutoSync(null),
      () => void keepAutoSync({ ...readAutoSync()!, off: true }),
      (one: Browser) => one.store.getState().follow(null),
    ]) {
      const [a, b] = await pair();
      await b.type('from b');
      await b.press();
      const before = await a.notes();
      site.before = (path) => {
        if (path.includes('copy?')) end(a);
      };
      site.now += 10 * MINUTE;
      await a.show();
      expect(site.requests.at(-1)).toMatch('GET copy');
      expect(await a.notes()).toEqual(before);
      site.before = () => undefined;
      a.close();
      b.close();
      site = await testSite();
    }
  });

  it('nothing is written after somebody signed out, though the account page is closed', async () => {
    for (const who of [null, { accountId: 'somebody-else', email: null }])
      for (const byHand of [false, true]) {
        const [a, b] = await pair();
        await b.type('from b');
        await b.press();
        const before = await a.device.say();
        site.before = (path) => {
          // The sign-out that was under way gets its answer: nobody tells the store of it.
          if (path.includes('copy?')) keepAccount(who);
        };
        site.now += 10 * MINUTE;
        await (byHand ? a.press() : a.show());
        expect(site.requests.at(-1)).toMatch('GET copy');
        expect(await a.device.say()).toBe(before);
        expect(a.store.getState().running).toBeNull();
        a.close();
        b.close();
        site = await testSite();
      }
  });

  it('switched off and on again, neither what waits nor a limit is forgotten', async () => {
    const [a] = await pair();
    const kept = {
      ...(await a.auto())!,
      attention: 'ask-leaving',
      next: site.now + 9 * MINUTE,
      fails: 2,
      joined: Math.floor(site.now / DAY),
      asked: { day: Math.floor(site.now / DAY), count: 3 },
    };
    await a.use(() => keepAutoSync(kept));
    await a.type('typed');
    await a.turn(false);
    await pass(5 * MINUTE, [a]);
    await a.turn(true);
    expect(await a.auto()).toEqual(kept);
    await pass(DAY, [a]);
    expect(site.requests).toEqual([]);
    // Off, but the reader syncs by hand and that goes well: it does not wait any more.
    await a.turn(false);
    await a.press();
    expect(await a.auto()).toMatchObject({ off: true, joined: kept.joined, asked: kept.asked });
    expect(await a.auto()).not.toHaveProperty('attention');
    site.requests = [];
    await a.type('typed again');
    await pass(DAY, [a]);
    expect(site.requests).toEqual([]);
  });

  it('what was changed while it was off, or just before the app was closed, is sent', async () => {
    const [a] = await pair();
    await a.press();
    site.requests = [];
    await a.turn(false);
    a.close();
    await a.type('while it was off');
    await a.turn(true);
    await a.open();
    await pass(MINUTE, [a]);
    expect(saves()).toBe(1);
    await a.type('just before');
    a.close();
    site.now += 11 * MINUTE;
    // It has looked as often as it may today, but this is no look.
    await a.use(() =>
      keepAutoSync({
        ...readAutoSync()!,
        asked: { day: Math.floor(site.now / DAY), count: ASKS_BY_LOOKING },
      }),
    );
    await a.open();
    expect(saves()).toBe(2);
  });

  it('what is left of another start of syncing goes when the app is opened, with its dot', async () => {
    const [a] = await pair();
    await a.use(() =>
      keepAutoSync({ link: 'older', account: site.accountId, attention: 'ask-goals' }),
    );
    await a.open();
    expect(await a.auto()).toBeNull();
  });

  it('in a full storage: what a run finds has room, so it holds after a reload', async () => {
    const [a] = await pair();
    await a.open();
    a.full = true;
    vi.stubGlobal('fetch', () =>
      Promise.resolve(Response.json({ error: 'signed-out' }, { status: 401 })),
    );
    site.now += 10 * MINUTE;
    await a.show();
    expect(a.attention).toBe(1);
    await a.open();
    expect(await a.auto()).toMatchObject({ attention: 'signed-out', asked: { count: 1 } });
  });

  it.each([
    ['signed out', () => Response.json({ error: 'signed-out' }, { status: 401 })],
    ['enough for today', () => Response.json({ error: 'too-many' }, { status: 429 })],
    ['unavailable', () => new Response('', { status: 503 })],
  ])(
    'the storage refuses in the middle of an attempt (%s): it stays open, and has failed',
    async (_, answer) => {
      const [a] = await pair();
      const { fetch } = globalThis;
      const asked: number[] = [];
      vi.stubGlobal('fetch', () => {
        asked.push(site.now);
        a.refuses = true;
        return Promise.resolve(answer());
      });
      site.now += 10 * MINUTE;
      const begun = site.now;
      await a.show();
      expect(a.stored).toMatchObject({ open: begun });
      expect(await a.auto()).toEqual(a.stored);
      // As long as nothing can be written down, nothing is asked.
      await a.type('typed');
      await pass(2 * MINUTE, [a]);
      await a.show();
      await pass(2 * MINUTE, [a]);
      expect(asked).toEqual([begun]);
      // Loaded again, and the storage works: as after any failure.
      a.refuses = false;
      await a.open();
      expect(a.stored).toMatchObject({ fails: 1, next: begun + 5 * MINUTE });
      expect(a.stored).not.toHaveProperty('open');
      await pass(MINUTE - 1, [a]);
      expect(asked).toEqual([begun]);
      vi.stubGlobal('fetch', fetch);
      await pass(1, [a]);
      expect(saves()).toBe(1);
      expect(a.stored).toMatchObject({ fails: 0 });
    },
  );

  /** `last`: the question after which it is known. */
  it.each<{
    kind: string;
    last: string;
    books?: number;
    make: (a: Browser, b: Browser) => unknown;
  }>([
    {
      kind: 'ask-goals',
      last: 'copy?',
      make: async (a, b) => {
        await a.device.lib.challenges.change(2026, 12, null);
        await b.device.lib.challenges.change(2026, 20, null);
        await b.press();
      },
    },
    {
      kind: 'ask-leaving',
      last: 'copy?',
      books: 30,
      make: async (_, b) => {
        for (let n = 2; n <= 30; n++) await b.device.delete(n);
        await b.press();
      },
    },
    {
      kind: 'after-restore',
      last: 'head',
      make: (a) => a.device.lib.db.batch([restoredStatement]),
    },
    { kind: 'signed-out', last: 'head', make: () => answersOnly('signed-out', 401) },
    { kind: 'too-many', last: 'head', make: () => answersOnly('too-many', 429) },
  ])(
    'what holds it back could not be written down ($kind): asked again after a reload, nothing sent',
    async ({ kind, last, books, make }) => {
      const [a, b] = await pair(books);
      await b.press();
      await make(a, b);
      const { fetch } = globalThis;
      const asked: string[] = [];
      vi.stubGlobal('fetch', (path: string, init?: RequestInit) => {
        asked.push(init?.method ?? 'GET');
        if (path.includes(last)) a.refuses = true;
        return fetch(path, init);
      });
      const outcomes: unknown[] = [];
      const watched = () => {
        const { syncItself } = a.store.getState();
        a.store.setState({
          syncItself: (itself) => {
            const run = syncItself(itself);
            void run?.then((outcome) => outcomes.push(outcome?.kind));
            return run;
          },
        });
      };
      watched();
      const before = await a.device.say();
      site.now += 10 * MINUTE;
      await a.show();
      expect(outcomes).toEqual([kind]);
      expect(a.stored).toHaveProperty('open');
      expect(a.stored).not.toHaveProperty('attention');

      a.refuses = false;
      last = 'nothing any more';
      asked.splice(0);
      await a.open();
      watched();
      await pass(5 * MINUTE, [a]);
      expect(outcomes).toEqual([kind, kind]);
      // Now it is written down.
      expect(a.stored).toMatchObject(
        kind === 'too-many'
          ? { next: (Math.floor(site.now / DAY) + 1) * DAY }
          : { attention: kind },
      );
      expect(await a.device.say()).toBe(before);
      await a.type('typed');
      await pass(2 * DAY, [a]);
      expect(asked.length).toBeGreaterThan(0);
      expect(asked).not.toContain('PUT');
    },
  );

  it('the page is closed in the middle, again and again: each time counts as a failure', async () => {
    const [a] = await pair();
    await a.type('typed');
    const tried: number[] = [];
    const begun = site.now;
    // Never answered.
    vi.stubGlobal('fetch', (_: string, { signal }: RequestInit) => {
      tried.push((site.now - begun) / MINUTE);
      return new Promise((_resolve, reject) =>
        signal!.addEventListener('abort', () => reject(new Error('closed'))),
      );
    });
    for (let minute = 0; minute < 100; minute++) {
      site.now += MINUTE;
      if (a.next === null || a.next > site.now) continue;
      const rung = a.ring();
      while (tried.at(-1) !== minute + 1) await new Promise((resolve) => setImmediate(resolve));
      // Killed: what still ends in this test wrote nothing in truth.
      const kept = a.kept.get(AUTO_SYNC_KEY)!;
      a.close();
      await rung;
      a.kept.set(AUTO_SYNC_KEY, kept);
      await a.open();
    }
    expect(tried).toEqual([1, 6, 21, 81]);
  });

  it('switched off in another tab: nothing that this one remembers brings it back', async () => {
    const [a] = await pair();
    // How an attempt ended cannot be written down, and then the storage recovers.
    site.before = () => void (a.refuses = true);
    site.now += 10 * MINUTE;
    await a.show();
    site.before = () => undefined;
    a.refuses = false;
    const off = { ...a.stored!, off: true, attention: 'ask-goals' };
    a.otherTab(off, false);
    site.requests = [];
    await a.type('typed');
    await a.hide();
    await a.show();
    await pass(2 * DAY, [a]);
    expect(site.requests).toEqual([]);
    expect(a.stored).toEqual(off);
    // Switched on there: heard here.
    await a.use(() => a.otherTab({ ...off, off: undefined, attention: undefined }));
    await pass(5 * MINUTE, [a]);
    expect(saves()).toBe(1);
  });

  it('switched off in another tab after the last question: nothing is written any more', async () => {
    const [a, b] = await pair();
    await b.type('from b');
    await b.press();
    const before = await a.device.say();
    site.now += 10 * MINUTE;
    site.before = (path) => {
      if (path.includes('copy?')) a.otherTab({ ...a.stored!, off: true });
    };
    await a.show();
    expect(site.requests.at(-1)).toMatch('GET copy');
    expect(await a.device.say()).toBe(before);
  });

  it.each([
    ['switched off', true, true],
    ['switched off, unheard', true, false],
    ['forgotten', false, true],
    ['forgotten, unheard', false, false],
  ])('in the middle of an exchange, in another tab: %s', async (_, isKept, tells) => {
    const [a, b] = await pair();
    await b.type('from b');
    await b.press();
    const before = await a.device.say();
    site.now += 10 * MINUTE;
    site.before = () => a.otherTab(isKept ? { ...a.stored!, off: true } : null, tells);
    await a.show();
    // Not the copy, which would be the next question.
    expect(site.requests.at(-1)).toBe('GET head');
    expect(await a.device.say()).toBe(before);
    expect(a.stored?.off).toBe(isKept ? true : undefined);
    expect(a.stored?.fails ?? 0).toBe(0);
    expect(a.stored?.open).toBeUndefined();
  });

  it('nothing runs that the browser cannot write down', async () => {
    const [a] = await pair();
    await a.open();
    site.requests = [];
    a.refuses = true;
    site.now += DAY;
    await a.show();
    await a.type('typed');
    await pass(DAY, [a]);
    expect(site.requests).toEqual([]);
  });
});

describe('when', () => {
  it('a minute after the last change, and ten after the first at the latest', async () => {
    const [a] = await pair();
    await a.type('one');
    await pass(50_000, [a]);
    await a.type('two');
    await pass(59_000, [a]);
    expect(site.requests).toEqual([]);
    await pass(1000, [a]);
    expect(site.requests).toEqual(['GET head', 'PUT copy']);
    // Ten minutes between two attempts after one that saved.
    site.requests = [];
    await a.type('three');
    await pass(10 * MINUTE - 1, [a]);
    expect(site.requests).toEqual([]);
    await pass(1, [a]);
    expect(saves()).toBe(1);
    site.requests = [];
    await pass(10 * MINUTE, [a]);
    const first = site.now;
    while (saves() === 0) {
      await a.type(`at ${site.now}`);
      await pass(30_000, [a]);
    }
    expect(site.now - first).toBe(10 * MINUTE);
  });

  it('while another page is at it, every five minutes, until it can', async () => {
    const [a] = await pair();
    const locks = webLocks();
    vi.stubGlobal('navigator', { locks });
    let free = () => undefined as void;
    void locks.request(SYNC_LOCK_NAME, () => new Promise<void>((resolve) => (free = resolve)));
    await a.type('typed');
    await pass(12 * MINUTE, [a]);
    expect(site.requests).toEqual([]);
    // The other one has failed: nothing else happens here that would be a reason.
    await a.use(() => free());
    await pass(5 * MINUTE, [a]);
    expect(saves()).toBe(1);
    site.requests = [];
    await pass(DAY, [a]);
    expect(saves()).toBe(0);
  });

  it('when the app is opened, seen again or online again, five minutes apart in all', async () => {
    const [a] = await pair();
    site.now += 5 * MINUTE;
    await a.open();
    expect(site.requests).toEqual(['GET head']);
    site.requests = [];
    await a.hide();
    await a.show();
    await a.open();
    await a.page('online');
    await pass(5 * MINUTE - 1, [a]);
    expect(site.requests).toEqual([]);
    await pass(1, [a]);
    expect(site.requests).toEqual(['GET head']);
    // Nothing more without a reason: nobody asks round the clock.
    await pass(3 * DAY, [a]);
    expect(site.requests).toEqual(['GET head']);
  });

  it('opened soon after both said the same: it still looks, without anything else happening', async () => {
    const [a, b] = await pair();
    await a.press();
    await b.type('from b');
    await b.press();
    site.now += 2 * MINUTE;
    await a.open();
    expect(await a.notes()).toEqual([null]);
    await pass(3 * MINUTE - 1, [a]);
    expect(await a.notes()).toEqual([null]);
    await pass(1, [a]);
    expect(await a.notes()).toEqual(['from b']);
  });

  it('the more it has asked the longer it waits, and something is left for a change', async () => {
    const [a, b] = await pair();
    site.now = (Math.floor(site.now / DAY) + 1) * DAY;
    const start = site.now;
    const looked: number[] = [];
    site.before = () => void looked.push((site.now - start) / MINUTE);
    /** The reader looks at the app every minute. */
    const until = async (minute: number) => {
      while (site.now < start + minute * MINUTE) {
        await a.show();
        await pass(MINUTE, [a]);
      }
    };
    await until(DAY / MINUTE - 5);
    expect(looked.slice(0, 7)).toEqual([0, 5, 15, 30, 50, 75, 105]);
    expect(looked).toHaveLength(ASKS_BY_LOOKING - 2);
    // A change goes online all the same, and brings what is there.
    site.before = () => undefined;
    await b.type('from b');
    await b.press();
    site.requests = [];
    await a.device.add(2);
    await a.type('typed', 2);
    await pass(MINUTE, [a]);
    expect(site.requests).toEqual(['GET head', 'GET copy?number=2', 'PUT copy']);
    // The next day it looks again: after what is left of that wait, and then soon.
    site.before = () => void looked.push((site.now - start) / MINUTE);
    await until(DAY / MINUTE + 60);
    expect(looked.slice(ASKS_BY_LOOKING - 2).map((at) => at - DAY / MINUTE)).toEqual([47.5, 52.5]);
  });

  it('a change made while the clock was wrong is sent a minute after it is right again', async () => {
    const [a] = await pair();
    const right = site.now + 6 * MINUTE;
    site.now += 90 * DAY;
    await a.type('typed');
    site.now = right;
    // Anything makes it look at its timer again.
    await a.use(openEditor());
    expect(a.next).toBe(right + MINUTE);
    await pass(MINUTE, [a]);
    expect(saves()).toBe(1);
  });

  it('a restore or an import that begins ends what is under way, wherever it is', async () => {
    const begins = (a: Browser) => a.jobs.setState({ job: { kind: 'csv-import' } });
    for (const where of ['download', 'safety copy', 'upload'] as const) {
      const [a, b] = await pair();
      await (where === 'upload' ? a : b).type('typed');
      if (where !== 'upload') await b.press();
      if (where === 'safety copy') {
        // Replaced on the other device: this one saves a copy before it takes it.
        const other = await newDevice('nobody');
        await other.add(9);
        await b.use(async () => {
          await restoreBackup(b.device.lib, (await createBackup(other.lib)).bytes, {
            skipSafetyCopy: true,
          });
        });
        await b.press();
        const { outcome } = b.store.getState();
        if (outcome?.kind !== 'after-restore') throw new Error(outcome?.kind);
        await b.use(() =>
          b.store.getState().syncNow({ choice: { question: outcome.question, take: 'mine' } }),
        );
      }
      const before = await a.device.say();
      let begun = false;
      const begin = () => {
        if (!begun) begins(a);
        begun = true;
      };
      const { safetyCopies } = a.device.lib;
      if (where === 'safety copy') safetyCopies.beforeWrite = begin;
      site.before = (path, method) => {
        if (where === 'download' && path.includes('copy?')) begin();
        if (where === 'upload' && method === 'PUT') begin();
      };
      site.now += 10 * MINUTE;
      await a.show();
      expect(begun).toBe(true);
      expect(await a.device.say()).toBe(before);
      expect(safetyCopies.files.size).toBe(0);
      await pass(DAY, [a]);
      expect(await a.device.say()).toBe(before);
      expect((await a.auto())?.fails ?? 0).toBe(0);
      // Afterwards it goes on.
      await a.use(() => a.jobs.setState({ job: null }));
      await pass(10 * MINUTE, [a]);
      await b.press();
      expect(await a.device.say()).toBe(await b.device.say());
      a.close();
      b.close();
      site = await testSite();
    }
  });

  it('not while hidden or offline, or beside a restore', async () => {
    const [a] = await pair();
    await a.type('typed');
    await a.hide();
    await pass(DAY, [a]);
    a.online = false;
    await a.show();
    await pass(DAY, [a]);
    await a.use(() => a.jobs.setState({ job: { kind: 'restore' } }));
    a.online = true;
    await a.page('online');
    await pass(DAY, [a]);
    expect(site.requests).toEqual([]);
    await a.use(() => a.jobs.setState({ job: null }));
    expect(saves()).toBe(1);
  });

  it('"Sync now" neither waits nor is counted, and leaves nothing to do', async () => {
    const [a] = await pair();
    await a.type('typed');
    await a.press();
    await a.press();
    expect(site.requests).toEqual(['GET head', 'PUT copy', 'GET head']);
    expect((await a.auto())?.next).toBeUndefined();
    await pass(DAY, [a]);
    expect(site.requests).toHaveLength(3);
  });

  it('what is under way gives way to "Sync now", which finishes it', async () => {
    const [a, b] = await pair();
    await a.type('typed');
    let pressed: Promise<boolean> | undefined;
    site.before = (_, method) => {
      if (method !== 'PUT') return;
      pressed ??= a.store.getState().syncNow();
      expect(a.store.getState().running).toBe('sync');
    };
    await pass(MINUTE, [a]);
    expect(await a.use(() => pressed)).toBe(true);
    expect(a.store.getState()).toMatchObject({ running: null, outcome: { kind: 'done' } });
    await b.press();
    expect(await b.notes()).toEqual(['typed']);
  });

  it('a change during the upload is sent later, and one here is no change of its own', async () => {
    const [a, b] = await pair();
    await a.type('one');
    let typed = false;
    site.before = async (_, method) => {
      if (method !== 'PUT' || typed) return;
      typed = true;
      await a.device.set(1, 'notes', 'two');
      a.device.lib.events.emit({ kind: 'books' });
    };
    await pass(MINUTE, [a]);
    expect(saves()).toBe(1);
    expect(a.store.getState().same?.revision).not.toBeNull();
    await pass(10 * MINUTE, [a]);
    expect(saves()).toBe(2);
    // What B takes over raises the revision of its library, and is not sent back.
    site.requests = [];
    await b.show();
    expect(await b.notes()).toEqual(['two']);
    await pass(3 * DAY, [a, b]);
    expect(site.requests).toEqual(['GET head', 'GET copy?number=3']);
  });

  it('a new cover is not in the copy: nothing is asked for it', async () => {
    const [a] = await pair();
    await a.use(async () => {
      await a.device.set(1, 'has_cover', 1);
      a.device.lib.events.emit({ kind: 'covers' });
    });
    await pass(DAY, [a]);
    expect(site.requests).toEqual([]);
    await a.type('a word');
    await pass(DAY, [a]);
    expect(site.requests).toEqual(['GET head', 'PUT copy']);
  });
});

describe('when it does not get through', () => {
  it('tries again after 5, 15 and 60 minutes, then with a new reason; a reload changes nothing', async () => {
    const [a] = await pair();
    site.wire = () => 'lost';
    const tried: number[] = [];
    site.before = () => void tried.push(site.now);
    await a.type('typed');
    const begun = site.now;
    await pass(MINUTE, [a]);
    await a.open();
    await pass(3 * MINUTE, [a]);
    await a.open();
    await pass(DAY, [a]);
    expect(tried.map((at) => (at - begun) / MINUTE)).toEqual([1, 6, 21, 81]);
    await a.show();
    expect(tried).toHaveLength(5);
    site.wire = () => 'ok';
    await pass(2 * DAY, [a]);
    expect(saves()).toBe(0);
    await a.show();
    expect(saves()).toBe(1);
    expect(await a.auto()).toMatchObject({ fails: 0 });
  });

  it('a look that fails is tried again as soon as a change, however often it has looked', async () => {
    const [a] = await pair();
    await a.use(() =>
      keepAutoSync({ ...readAutoSync()!, asked: { day: Math.floor(site.now / DAY), count: 16 } }),
    );
    // As long as this one waits after so many.
    site.now += 80 * MINUTE;
    const begun = site.now;
    site.wire = () => 'lost';
    const tried: number[] = [];
    site.before = () => void tried.push((site.now - begun) / MINUTE);
    await a.show();
    await pass(3 * 60 * MINUTE, [a]);
    expect(tried).toEqual([0, 5, 20, 80]);
  });

  it('begins no exchange that it may not finish today', async () => {
    const [a] = await pair();
    const day = Math.floor(site.now / DAY);
    await a.use(() => keepAutoSync({ ...readAutoSync()!, asked: { day, count: ASKS_A_DAY - 2 } }));
    await a.type('typed');
    await pass((day + 1) * DAY - 1 - site.now, [a]);
    expect(site.requests).toEqual([]);
    await pass(1, [a]);
    expect(site.requests).toEqual(['GET head', 'PUT copy']);
  });

  it('an exchange that has to begin again and again stops at what is left for the day', async () => {
    const [a, b] = await pair();
    await a.use(() =>
      keepAutoSync({
        ...readAutoSync()!,
        asked: { day: Math.floor(site.now / DAY), count: ASKS_A_DAY - 3 },
      }),
    );
    await a.type('typed');
    // The other device is faster each time.
    let i = 0;
    site.before = async (_, method) => {
      if (method !== 'PUT' || !site.requests.at(-1)) return;
      const { before } = site;
      site.before = () => undefined;
      await b.device.set(1, 'pages', 100 + ++i);
      await b.device.sync();
      site.before = before;
    };
    site.requests = [];
    await pass(MINUTE, [a]);
    site.before = () => undefined;
    expect(a.stored).toMatchObject({ asked: { count: ASKS_A_DAY }, fails: 0 });
    expect(a.stored!.next! % DAY).toBe(0);
    const { length } = site.requests;
    await a.type('more');
    await a.show();
    await pass(12 * 60 * MINUTE, [a]);
    expect(site.requests).toHaveLength(length);
    // By hand at any time.
    await a.press();
    expect(a.store.getState().outcome?.kind).toBe('done');
    await b.press();
    expect(await b.notes()).toEqual(['more']);
  });

  it('after the last save of a day it asks no more before midnight (UTC)', async () => {
    const [a, b] = await pair();
    site.now = (Math.floor(site.now / DAY) + 1) * DAY + 6 * 60 * MINUTE;
    for (let i = 0; i < 40; i++) {
      await b.type(`text ${i}`);
      await b.press();
    }
    // Those by hand count for what is left to what runs by itself.
    await a.show();
    await a.type('typed');
    site.requests = [];
    await pass(DAY, [a]);
    // Refused once, and sent after midnight: no more than that in between.
    expect(saves()).toBe(2);
    expect((await readSyncState(a.device.lib.db))?.number).toBe(42);
    await b.press();
    expect(await b.notes()).toEqual(['typed']);
  });

  it('a clock that was wrong does not stop it for ever', async () => {
    const [a] = await pair();
    await a.use(() => keepAutoSync({ ...readAutoSync()!, next: site.now + 400 * DAY }));
    site.now += 6 * MINUTE;
    await a.show();
    expect(site.requests).toEqual(['GET head']);
  });

  it('hidden in the middle is no failure: the next time goes on, and nothing is sent twice', async () => {
    const [a, b] = await pair();
    for (const [i, where] of ['GET head', 'PUT copy', 'answer'].entries()) {
      await a.type(`text ${i}`);
      let hidden = false;
      const hide = () => {
        if (hidden) return;
        hidden = true;
        a.hideNow();
      };
      site.before = (path, method) => {
        if (`${method} ${path}`.replace('/api/sync/', '') === where) hide();
      };
      site.wire = (_, method) => {
        if (where !== 'answer' || method !== 'PUT' || hidden) return 'ok';
        hide();
        return 'unanswered';
      };
      await pass(10 * MINUTE, [a]);
      expect(hidden).toBe(true);
      expect((await a.auto())?.fails ?? 0).toBe(0);
      await pass(10 * MINUTE, [a]);
      site.before = () => undefined;
      await a.show();
      await pass(10 * MINUTE, [a]);
      await b.press();
      expect(await b.notes()).toEqual([`text ${i}`]);
      expect((await readSyncState(a.device.lib.db))?.pending).toBeNull();
    }
    expect((await readSyncState(b.device.lib.db))?.number).toBe(4);
  });

  it('cut off after the books were written here: goes on, and nothing twice', async () => {
    const [a, b] = await pair();
    await b.type('from b');
    await b.device.add(2);
    await b.press();
    const { db } = a.device.lib;
    const batch = db.batch.bind(db);
    db.batch = async (statements) => {
      const result = await batch(statements);
      if (statements.length > 1) {
        db.batch = batch;
        throw new Error('the worker died');
      }
      return result;
    };
    site.now += 10 * MINUTE;
    await a.show();
    await a.open();
    await pass(DAY, [a]);
    expect(await a.notes()).toEqual(['from b', null]);
    expect(await a.device.say()).toBe(await b.device.say());
  });

  it('a device that was forgotten joins again by itself once a day', async () => {
    const [a] = await pair();
    const joins = () => site.requests.filter((request) => request === 'POST join').length;
    await forget(a.device);
    site.now += 10 * MINUTE;
    await a.show();
    expect(joins()).toBe(1);
    await forget(a.device);
    await a.type('typed');
    await pass(10 * MINUTE, [a]);
    expect(joins()).toBe(1);
    expect(saves()).toBe(0);
    await pass(DAY, [a]);
    expect(joins()).toBe(2);
    expect(saves()).toBe(1);
    // By hand it does at once.
    await forget(a.device);
    await a.press();
    expect(joins()).toBe(3);
  });
});

it('one device that changes all day long does not come near the saves of a day', async () => {
  const a = await started();
  site.now = (Math.floor(site.now / DAY) + 1) * DAY;
  const end = site.now + DAY;
  site.requests = [];
  for (let i = 0; site.now + 2 * MINUTE < end; i++) {
    await a.type(`text ${i}`);
    await a.show();
    await pass(2 * MINUTE, [a]);
  }
  // server/sync-protocol.ts counts on it.
  expect(saves()).toBeGreaterThan(10);
  expect(saves()).toBeLessThanOrEqual(19);
  expect(MAX_SAVES_BEFORE_AUTO_STOPS).toBeGreaterThan(19);
}, 120_000);

it('ten devices all day long: so many saves by themselves, and "Sync now" still works', async () => {
  const all = [await started()];
  for (let i = 1; i < 10; i++) all.push(await started(0));
  site.now = (Math.floor(site.now / DAY) + 1) * DAY;
  site.requests = [];
  site.objects = 0;
  const start = site.now;
  const number = async () =>
    Math.max(
      ...(await Promise.all(
        all.map(async (one) => (await readSyncState(one.device.lib.db))!.number),
      )),
    );
  const before = await number();
  for (let i = 0; site.now < start + DAY - 60 * MINUTE; i++) {
    const one = all[i % 10]!;
    await one.type(`text ${i}`);
    await one.show();
    await pass(7 * MINUTE, all);
  }
  expect((await number()) - before).toBe(MAX_SAVES_BEFORE_AUTO_STOPS);
  // server/sync-protocol.ts counts on it.
  expect(site.objects).toBe(2 * site.requests.length);
  expect(site.objects).toBeLessThanOrEqual(10 * ASKS_A_DAY * 2);
  for (const one of all.slice(0, 5)) {
    await one.type(`by hand ${all.indexOf(one)}`);
    await one.press();
    expect(one.store.getState().outcome?.kind).toBe('done');
  }
  // The next day it goes on by itself, and at the end all have the same and are quiet.
  await pass(3 * DAY, all);
  for (let round = 0; round < 2; round++)
    for (const one of all) {
      site.now += 30 * MINUTE;
      await one.show();
      await pass(20 * MINUTE, all);
    }
  const says = await Promise.all(all.map((one) => one.device.say()));
  expect(new Set(says).size).toBe(1);
  site.requests = [];
  await pass(3 * DAY, all);
  expect(site.requests).toEqual([]);
}, 120_000);

describe('what the free plan gives in a day (server/sync-protocol.ts)', () => {
  const FREE = 100_000;
  const ACCOUNTS = 200;
  const DEVICES = 4;
  /** Every five minutes of a day something happens on each of the four. */
  async function oneDay(what: (one: Browser, i: number) => Promise<unknown>) {
    const all = [await started()];
    while (all.length < DEVICES) all.push(await started(0));
    site.now = (Math.floor(site.now / DAY) + 1) * DAY;
    const end = site.now + DAY;
    site.objects = 0;
    site.requests = [];
    for (let i = 0; site.now + 5 * MINUTE < end; i++) {
      for (const one of all) await what(one, i);
      await pass(5 * MINUTE, all);
    }
    expect(site.objects).toBeLessThanOrEqual(2 * site.requests.length);
    for (const one of all) expect(one.stored!.asked!.count).toBeLessThanOrEqual(ASKS_A_DAY);
    return site.objects;
  }
  const cover = (one: Browser, i: number) =>
    one.use(async () => {
      await one.device.set(1, 'has_cover', i % 2);
      one.device.lib.events.emit({ kind: 'covers' });
    });

  it.each<[string, (one: Browser, i: number) => Promise<unknown>]>([
    ['they are only looked at', (one) => one.show()],
    ['all of them type all day', (one, i) => one.type(`${opened.indexOf(one)} ${i}`)],
    [
      'nothing goes well',
      async (one, i) => {
        // Lost, or answered and the answer lost; the others save meanwhile; the page is closed.
        site.wire = () => (i % 4 === 1 ? 'lost' : i % 4 === 3 ? 'unanswered' : 'ok');
        if (i === 150) await forget(one.device);
        if (i % 5 === 0) await one.open();
        if (i % 3 === 0) await one.hide();
        await one.type(`${opened.indexOf(one)} ${i}`);
        await cover(one, i);
        await one.show();
      },
    ],
    [
      'it is an ordinary day: seen every two hours, and something typed on one of them each time',
      async (one, i) => {
        if (i % 24 !== 0) return;
        if (opened.indexOf(one) % DEVICES === (i / 24) % DEVICES) await one.type(`typed ${i}`);
        await one.show();
      },
    ],
  ])(
    '200 accounts with four devices leave a third of it, also when %s',
    async (_, what) => {
      const most = DEVICES * ASKS_A_DAY * 2;
      expect(ACCOUNTS * most).toBeLessThanOrEqual(FREE * (2 / 3));
      const objects = await oneDay(what);
      expect(objects).toBeGreaterThan(0);
      expect(objects).toBeLessThanOrEqual(most);
    },
    120_000,
  );
});

describe('an online copy of a newer app', () => {
  it('holds syncing back until this app is newer too, without the reader', async () => {
    const [a] = await pair();
    const wait = (schema?: number) =>
      a.use(() => {
        keepAutoSync({ ...readAutoSync()!, attention: 'newer', schema });
        return Promise.resolve();
      });
    await wait(COPY_SCHEMA);
    await a.open();
    expect(await a.auto()).toMatchObject({ attention: 'newer' });
    for (const before of [COPY_SCHEMA - 1, undefined]) {
      await wait(before);
      await a.open();
      expect((await a.auto())?.attention).toBeUndefined();
    }
  });
});

describe('what the reader has to decide', () => {
  async function restored() {
    const [a, b] = await pair();
    const other = await newDevice('nobody');
    await other.add(50);
    const { bytes } = await createBackup(other.lib);
    await a.use(() => restoreBackup(a.device.lib, bytes, { skipSafetyCopy: true }));
    return [a, b] as const;
  }

  it('is said once and kept; nothing runs by itself until it is done', async () => {
    const [a] = await restored();
    await pass(10 * MINUTE, [a]);
    expect(a.attention).toBe(1);
    expect(await a.auto()).toMatchObject({ attention: 'after-restore' });
    // In memory for the account page, which asks as after "Sync now".
    expect(a.store.getState()).toMatchObject({
      running: null,
      outcome: { kind: 'after-restore' },
    });
    site.requests = [];
    await a.type('typed', 50);
    await a.open();
    await pass(2 * DAY, [a]);
    expect(site.requests).toEqual([]);
    expect(a.attention).toBe(1);

    // By hand, but it does not get through, or is not answered: it stays.
    site.wire = () => 'lost';
    await a.press();
    site.wire = () => 'ok';
    expect(await a.auto()).toHaveProperty('attention');
    await a.press();
    const { outcome } = a.store.getState();
    if (outcome?.kind !== 'after-restore') throw new Error(outcome?.kind);
    expect(await a.auto()).toHaveProperty('attention');
    await a.use(() =>
      a.store.getState().syncNow({ choice: { question: outcome.question, take: 'mine' } }),
    );
    expect(await a.auto()).not.toHaveProperty('attention');
    site.requests = [];
    await a.type('goes on', 50);
    await pass(DAY, [a]);
    expect(saves()).toBe(1);
  });

  it('a restored library waits for the reader also when nothing is online yet', async () => {
    const a = await started(0);
    expect((await readSyncState(a.device.lib.db))?.number).toBe(0);
    const other = await newDevice('nobody');
    await other.add(50);
    const { bytes } = await createBackup(other.lib);
    await a.use(() => restoreBackup(a.device.lib, bytes, { skipSafetyCopy: true }));
    await a.open();
    await pass(DAY, [a]);
    expect(saves()).toBe(0);
    expect(a.attention).toBe(1);
    expect(await a.auto()).toMatchObject({ attention: 'after-restore' });
    // By hand it is asked too: nothing goes online before the reader has said so.
    expect(a.store.getState().outcome).toMatchObject({ kind: 'after-restore' });
    await a.press();
    await a.press();
    expect(saves()).toBe(0);
    const { outcome } = a.store.getState();
    if (outcome?.kind !== 'after-restore') throw new Error(outcome?.kind);
    const { question } = outcome;
    for (const take of ['online', 'mine'] as const) {
      await a.use(() => a.store.getState().syncNow({ choice: { question, take } }));
      expect(saves()).toBe(0);
    }
    expect(await a.device.books()).toHaveLength(1);
    await a.use(() => a.store.getState().syncNow({ choice: { question, take: 'add' } }));
    expect(saves()).toBe(1);
    expect(a.store.getState().outcome).toMatchObject({ kind: 'done', sent: true });
    expect(await a.auto()).not.toHaveProperty('attention');
  });

  it('what one account has to decide is not replaced by what another meets', async () => {
    const [a] = await pair();
    await a.use(() => keepAutoSync({ ...readAutoSync()!, attention: 'ask-goals' }));
    await a.use(() => {
      keepAccount({ accountId: 'somebody-else', email: null });
      a.store.getState().follow('somebody-else');
      return a.store.getState().syncNow();
    });
    expect(a.store.getState().outcome?.kind).toBe('another-account');
    expect(await a.auto()).toMatchObject({ attention: 'ask-goals' });
  });

  it('the server does not know who it is any more', async () => {
    const [a] = await pair();
    vi.stubGlobal('fetch', () =>
      Promise.resolve(Response.json({ error: 'signed-out' }, { status: 401 })),
    );
    site.now += 10 * MINUTE;
    await a.show();
    expect(await a.auto()).toMatchObject({ attention: 'signed-out' });
  });

  it('that all is well is not said, and takes the place of nothing', async () => {
    const [a, b] = await pair();
    await b.type('from b');
    await b.press();
    const told: unknown[] = [];
    await a.press();
    const { outcome, lastAt } = a.store.getState();
    a.store.subscribe(({ running }) => told.push(running));
    await a.type('typed');
    await pass(10 * MINUTE, [a]);
    expect(saves()).toBe(2);
    expect(new Set(told)).toEqual(new Set([null]));
    expect(a.store.getState().outcome).toBe(outcome);
    expect(a.store.getState().lastAt).toBeGreaterThan(lastAt!);
    expect(a.attention).toBe(0);
  });
});

describe('while a form or a dialog is open', () => {
  /** What arrives from the other device: another status, or the book is gone. */
  const ARRIVES = [
    ['another status', (one: Device) => one.set(1, 'status', 3)],
    ['a deletion', (one: Device) => one.delete(1)],
  ] as const;

  it('none starts; what was left over runs when it is closed', async () => {
    const [a] = await pair();
    const close = openEditor();
    await a.type('typed');
    await pass(DAY, [a]);
    expect(site.requests).toEqual([]);
    await a.use(close);
    expect(saves()).toBe(1);
  });

  for (const [what, change] of ARRIVES)
    it(`opened between the answer and the write (${what}): the book stays until it is closed`, async () => {
      const [a, b] = await pair();
      await change(b.device);
      await b.press();
      const before = await a.device.say();
      let close: (() => void) | undefined;
      const { fetch } = globalThis;
      vi.stubGlobal('fetch', async (path: string, init: RequestInit) => {
        const response = await fetch(path, init);
        if (path.includes('copy?')) {
          // Handed over whole, and then the dialog opens.
          const bytes = await response.arrayBuffer();
          close = openEditor();
          return new Response(bytes, { headers: response.headers });
        }
        return response;
      });
      site.now += 10 * MINUTE;
      await a.show();
      expect(close).toBeDefined();
      expect(await a.device.say()).toBe(before);
      expect((await a.auto())?.fails ?? 0).toBe(0);
      vi.stubGlobal('fetch', fetch);
      await a.use(close!);
      await pass(5 * MINUTE, [a]);
      expect(await a.device.say()).toBe(await b.device.say());
    });

  for (const [what, change] of ARRIVES)
    it(`"Sync now" that goes on after the page was left waits with ${what}`, async () => {
      const [a, b] = await pair();
      await change(b.device);
      await b.press();
      const before = await a.device.say();
      let close: (() => void) | undefined;
      site.before = (path) => {
        if (path.includes('copy?')) close ??= openEditor();
      };
      await a.use(async () => {
        const ran = a.store.getState().syncNow();
        while (!close) await new Promise((resolve) => setImmediate(resolve));
        await new Promise((resolve) => setTimeout(resolve, 50));
        expect(a.store.getState().running).toBe('sync');
        expect(await a.device.say()).toBe(before);
        // Saved in the dialog meanwhile, which needs the library.
        await a.device.set(1, 'notes', 'written in the dialog');
        close();
        expect(await ran).toBe(true);
      });
      expect(a.store.getState().outcome).toMatchObject({ kind: 'done', received: true });
      expect(await a.notes()).toEqual(['written in the dialog']);
      await b.press();
      expect(await a.device.say()).toBe(await b.device.say());
    });

  it('opened while the safety copy is written: "Sync now" waits, and leaves no copy behind', async () => {
    const [a, b] = await pair(30);
    for (let i = 1; i <= 25; i++) await b.device.set(i, 'deleted', 1);
    await b.press();
    await a.press();
    const { outcome } = a.store.getState();
    if (outcome?.kind !== 'ask-leaving') throw new Error(outcome?.kind);
    const { safetyCopies } = a.device.lib;
    let close: (() => void) | undefined;
    safetyCopies.beforeWrite = () => void (close ??= openEditor());
    await a.use(async () => {
      const ran = a.store.getState().syncNow({ mayLeave: outcome.books });
      while (!close || safetyCopies.files.size > 0)
        await new Promise((resolve) => setImmediate(resolve));
      expect((await a.device.books()).filter((one) => one.deleted)).toEqual([]);
      close();
      await ran;
    });
    expect((await a.device.books()).filter((one) => one.deleted)).toHaveLength(25);
    expect(safetyCopies.files.size).toBe(1);
  });

  it('and so does what brings two libraries together', async () => {
    const [a] = await pair();
    const c = await browser();
    await c.device.add(7);
    await c.use(async () => {
      c.store.getState().follow(site.accountId);
      await c.store.getState().start();
      await c.store.getState().compare();
    });
    expect(await c.auto()).toMatchObject({ attention: 'joining' });
    const { safetyCopies } = c.device.lib;
    let close: (() => void) | undefined;
    safetyCopies.beforeWrite = () => void (close ??= openEditor());
    await c.use(async () => {
      const ran = c.store.getState().join();
      while (!close || safetyCopies.files.size > 0)
        await new Promise((resolve) => setImmediate(resolve));
      expect(await c.device.books()).toHaveLength(1);
      close();
      expect(await ran).toBe(true);
    });
    expect(await c.device.books()).toHaveLength(2);
    expect(await c.auto()).not.toHaveProperty('attention');
    await a.press();
    expect(await a.device.say()).toBe(await c.device.say());
  });

  it('stopping, or somebody else signing in, does not wait for it', async () => {
    const [a, b] = await pair();
    await b.type('from b');
    await b.press();
    let close: (() => void) | undefined;
    site.before = (path) => {
      if (path.includes('copy?')) close ??= openEditor();
    };
    await a.use(async () => {
      const ran = a.store.getState().syncNow();
      while (!close) await new Promise((resolve) => setImmediate(resolve));
      expect(await a.store.getState().stop()).toBe(true);
      expect(await ran).toBe(false);
    });
    expect(await a.notes()).toEqual([null]);
    close!();
  });
});
