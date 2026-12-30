// When the library is synced by itself (src/logic/sync/auto-sync.ts), with a clock of its own, the
// real store and exchange, and the real server code behind them.
import { WEB_SCHEMA_VERSION } from '../../../src/database/web-migrations';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createStore, type StoreApi } from 'zustand/vanilla';
import { createBackup } from '../../../src/core/helpers/backup/backup-export';
import { restoreBackup } from '../../../src/core/helpers/backup/backup-import';
import { keepAccount } from '../../../src/logic/account/account-device';
import type { LibraryJobState } from '../../../src/logic/library-job-store';
import { openEditor } from '../../../src/logic/open-editors';
import {
  AUTO_SYNC_KEY,
  keepAutoSync,
  readAutoSync,
  type AutoSync,
} from '../../../src/logic/sync/auto-pref';
import { LOOKS_A_DAY, startAutoSync, type PageEvent } from '../../../src/logic/sync/auto-sync';
import { readSyncState } from '../../../src/logic/sync/sync-state';
import { createSyncStore, type SyncStoreState } from '../../../src/logic/sync/sync-store';
import { memoryLibrary } from '../../helpers/library';
import { Device, forget, newDevice } from './device';
import { testSite, type TestSite } from './site';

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
  /** "Sync now" on the account page, which says who is signed in. */
  /** The switch on the account page. */
  turn(on: boolean) {
    return this.use(() => keepAutoSync({ ...readAutoSync()!, off: on ? undefined : true }));
  }
  press() {
    return this.use(() => {
      this.store.getState().follow(site.accountId);
      return this.store.getState().syncNow();
    });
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
      looks: { day: Math.floor(site.now / DAY), count: 3, wait: 1, next: 1 },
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
    expect(await a.auto()).toMatchObject({ off: true, joined: kept.joined, looks: kept.looks });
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
        looks: { day: Math.floor(site.now / DAY), count: LOOKS_A_DAY, wait: 1, next: 1 },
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
    expect(await a.auto()).toMatchObject({ attention: 'signed-out', looks: { count: 1 } });
  });

  it('storage that refuses from one moment to the next: it holds, and is said', async () => {
    const [a, b] = await pair();
    for (const [answer, auto] of [
      [() => Response.json({ error: 'signed-out' }, { status: 401 }), { attention: 'signed-out' }],
      [() => new Response('', { status: 503 }), { fails: 1 }],
    ] as const) {
      const one = auto === undefined ? b : 'fails' in auto ? b : a;
      let asked = 0;
      vi.stubGlobal('fetch', () => {
        asked++;
        one.refuses = true;
        return Promise.resolve(answer());
      });
      site.now += 10 * MINUTE;
      await one.show();
      expect(asked).toBe(1);
      expect(await one.auto()).toMatchObject(auto);
      expect(one.attention).toBe('attention' in auto ? 1 : 0);
      await one.type('typed');
      await pass(DAY, [one]);
      await one.show();
      expect(asked).toBe(1);
      one.close();
      one.refuses = false;
      await one.use(() => keepAutoSync(null));
    }
  });

  it('switched off in a browser that refuses to keep it: off as long as it is open', async () => {
    const [a] = await pair();
    a.refuses = true;
    expect(await a.turn(false)).toBe(false);
    a.refuses = false;
    await a.type('typed');
    await pass(DAY, [a]);
    expect(site.requests).toEqual([]);
    await a.turn(true);
    expect(saves()).toBe(1);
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

  it('without a change here it looks after longer and longer waits, and not often a day', async () => {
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
    await until(200);
    expect(looked).toEqual([0, 5, 15, 35, 75, 155]);
    // When another device is in use, it looks again soon.
    site.before = () => undefined;
    await b.type('from b');
    await b.press();
    site.before = (path) =>
      void (path.includes('head') && looked.push((site.now - start) / MINUTE));
    await until(DAY / MINUTE - 1);
    expect(looked.slice(6)).toEqual([275, 280, 290, 310]);
    expect(looked).toHaveLength(LOOKS_A_DAY);
    // A change goes online all the same, and brings what is there.
    await a.type('typed');
    await pass(MINUTE, [a]);
    expect(saves()).toBe(2);
    await until((2 * DAY) / MINUTE - 1);
    expect(looked).toHaveLength(2 * LOOKS_A_DAY + 1);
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

  it('a new cover makes it look, and sends nothing', async () => {
    const [a] = await pair();
    await a.use(async () => {
      await a.device.set(1, 'has_cover', 1);
      a.device.lib.events.emit({ kind: 'covers' });
    });
    await pass(DAY, [a]);
    expect(site.requests).toEqual(['GET head']);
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

it('ten devices all day long: 40 saves by themselves, and "Sync now" still works', async () => {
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
  expect((await number()) - before).toBe(40);
  // server/sync-protocol.ts counts on it: saves, looks, and a refused save of each device.
  expect(site.objects).toBe(2 * site.requests.length);
  expect(site.objects).toBeLessThanOrEqual(40 * 6 + 10 * LOOKS_A_DAY * 4 + 10 * 6);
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

describe('an online copy of a newer app', () => {
  it('holds syncing back until this app is newer too, without the reader', async () => {
    const [a] = await pair();
    const wait = (schema?: number) =>
      a.use(() => {
        keepAutoSync({ ...readAutoSync()!, attention: 'newer', schema });
        return Promise.resolve();
      });
    await wait(WEB_SCHEMA_VERSION);
    await a.open();
    expect(await a.auto()).toMatchObject({ attention: 'newer' });
    for (const before of [WEB_SCHEMA_VERSION - 1, undefined]) {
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
    // Nothing to choose from: the account page says what to press.
    expect(a.store.getState().outcome).toBeNull();
    await a.press();
    expect(saves()).toBe(1);
    expect(a.store.getState().outcome).toMatchObject({ kind: 'done', sent: true });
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
