// Who calls the syncing (src/logic/sync/sync-store.ts), with the real exchange and the real server
// code behind it.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { StoreApi } from 'zustand/vanilla';
import { createBackup } from '../../../src/core/helpers/backup/backup-export';
import { restoreBackup } from '../../../src/core/helpers/backup/backup-import';
import { ACCOUNT_KEY, keepAccount } from '../../../src/logic/account/account-device';
import type { LibraryJobState } from '../../../src/logic/library-job-store';
import { readSyncState } from '../../../src/logic/sync/sync-state';
import {
  createSyncStore,
  SYNC_LOCK_NAME,
  SYNCED_KEY,
  type SyncOutcome,
  type SyncStoreState,
} from '../../../src/logic/sync/sync-store';
import { memoryLibrary } from '../../helpers/library';
import { Device, newDevice } from './device';
import { testSite, type TestSite } from './site';

let site: TestSite;
/** The page's own events: this runs in Node, whose streams the packing needs. */
let page: EventTarget;
beforeEach(async () => {
  page = new EventTarget();
  vi.stubGlobal('addEventListener', page.addEventListener.bind(page));
  vi.stubGlobal('removeEventListener', page.removeEventListener.bind(page));
  const kept = new Map<string, string>();
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => kept.get(key) ?? null,
    setItem: (key: string, value: string) => kept.set(key, value),
    removeItem: (key: string) => kept.delete(key),
  });
  site = await testSite();
  vi.spyOn(console, 'warn').mockImplementation(() => undefined);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const stored = (key: string) => page.dispatchEvent(Object.assign(new Event('storage'), { key }));

interface Reader {
  device: Device;
  store: StoreApi<SyncStoreState>;
  now: () => SyncStoreState;
  /** A restore or an import that runs, or null. */
  job: { kind: 'restore' } | null;
}
async function reader(): Promise<Reader> {
  const lib = await memoryLibrary();
  lib.now = () => site.now;
  const one: Omit<Reader, 'store' | 'now'> = { device: new Device(lib, site.accountId), job: null };
  const store = createSyncStore(lib, {
    getState: () => ({ job: one.job }) as unknown as LibraryJobState,
  });
  store.getState().follow(site.accountId);
  await store.getState().refresh();
  return Object.assign(one, { store, now: () => store.getState() });
}
type OfKind<K, O = SyncOutcome> = O extends { kind: infer Kinds }
  ? K extends Kinds
    ? O
    : never
  : never;
/** The outcome, which must be of this kind. */
function outcome<K extends SyncOutcome['kind']>(one: Reader, kind: K) {
  const found = one.now().outcome;
  expect(found?.kind).toBe(kind);
  return found as OfKind<K>;
}
const titles = async ({ device }: Reader) =>
  (await device.books()).filter((b) => !b.deleted).map((b) => b.title);
/** Two readers with the same library of `n` books, both in step. */
async function pair(n = 1) {
  const [a, b] = [await reader(), await reader()];
  for (let i = 1; i <= n; i++) await a.device.add(i);
  await a.now().start();
  await b.now().start();
  expect([a.now().outcome?.kind, b.now().outcome?.kind]).toEqual(['done', 'done']);
  return [a, b] as const;
}

describe('starting and stopping', () => {
  it('knows whether this library is synced, and since when it is up to date', async () => {
    const a = await reader();
    expect(a.now()).toMatchObject({ synced: null, lastAt: null, running: null, outcome: null });
    await a.device.add(1);
    const started = a.now().start();
    expect(a.now().running).toBe('start');
    expect(await started).toBe(true);
    expect(a.now()).toMatchObject({
      synced: { account: site.accountId, mode: 'ok' },
      running: null,
      lastAt: site.now,
      outcome: { kind: 'done', sent: true },
    });
    // After a reload.
    const again = createSyncStore(a.device.lib, { getState: () => ({ job: null }) as never });
    await again.getState().refresh();
    expect(again.getState()).toMatchObject({ lastAt: site.now, outcome: null });
    // A date of another library, or of an earlier time, is none.
    localStorage.setItem(SYNCED_KEY, JSON.stringify({ link: 'other', at: 5 }));
    const third = createSyncStore(a.device.lib, { getState: () => ({ job: null }) as never });
    await third.getState().refresh();
    expect(third.getState().lastAt).toBeNull();
  });

  it('nothing runs without an account, or beside a restore', async () => {
    const a = await reader();
    a.job = { kind: 'restore' };
    expect(await a.now().start()).toBe(false);
    a.job = null;
    a.now().follow(null);
    expect(await a.now().start()).toBe(false);
    expect(await a.now().syncNow()).toBe(false);
    expect(site.requests).toEqual([]);
    expect(await readSyncState(a.device.lib.db)).toBeNull();
  });

  it('two presses make one exchange', async () => {
    const [a] = await pair();
    site.requests = [];
    expect(await Promise.all([a.now().syncNow(), a.now().syncNow()])).toEqual([true, false]);
    expect(site.requests).toEqual(['GET head']);
  });

  it('stopping ends an exchange under way and leaves the books', async () => {
    const [a, b] = await pair();
    await b.device.add(2);
    await b.now().syncNow();
    let stopped: Promise<boolean> | undefined;
    site.before = (path) => {
      if (path.includes('copy?')) stopped ??= a.now().stop();
    };
    expect(await a.now().syncNow()).toBe(false);
    expect(await stopped).toBe(true);
    expect(a.now()).toMatchObject({
      synced: null,
      lastAt: null,
      running: null,
      outcome: { kind: 'stopped' },
    });
    expect(await titles(a)).toEqual(['B1']);
    expect(localStorage.getItem(SYNCED_KEY)).toBeNull();
    // Beside a restore too: it only waits for its turn.
    b.job = { kind: 'restore' };
    expect(await b.now().stop()).toBe(true);
    expect(b.now()).toMatchObject({ synced: null, running: null });
  });

  it('a start is shown before the server has said anything, so that it can be ended', async () => {
    const one = await reader();
    let seen: SyncStoreState | undefined;
    site.before = () => void (seen ??= one.now());
    await one.now().start();
    const { link } = (await readSyncState(one.device.lib.db))!;
    expect(seen).toMatchObject({ running: 'start', synced: { link, mode: 'joining' } });
  });

  it('stops only what is shown, not what another tab has started since', async () => {
    const [a] = await pair();
    const otherTab = createSyncStore(a.device.lib, { getState: () => ({ job: null }) as never });
    otherTab.getState().follow(site.accountId);
    await otherTab.getState().refresh();
    await otherTab.getState().stop();
    await otherTab.getState().start();
    const { link } = (await readSyncState(a.device.lib.db))!;
    await a.now().stop();
    expect((await readSyncState(a.device.lib.db))?.link).toBe(link);
    expect(a.now()).toMatchObject({ synced: { link }, outcome: null });
  });

  it('a deleted account: its syncing stops, also when another tab started it, and no other', async () => {
    const [a, b] = await pair();
    await a.now().stop('somebody-else');
    expect(await readSyncState(a.device.lib.db)).not.toBeNull();
    const old = createSyncStore(b.device.lib, { getState: () => ({ job: null }) as never });
    await old.getState().stop(site.accountId);
    expect(await readSyncState(b.device.lib.db)).toBeNull();
  });

  it('leaves another account only when that was asked', async () => {
    const [a] = await pair();
    const { link } = a.now().synced!;
    const requests = site.requests.length;
    a.now().follow('somebody-else');
    await a.now().start();
    expect(a.now()).toMatchObject({ synced: { link }, outcome: { kind: 'another-account' } });
    expect(site.requests).toHaveLength(requests);
    await a.now().start('an-older-link');
    expect(a.now().synced?.link).toBe(link);
    await a.now().start(link);
    expect(a.now().synced).toMatchObject({ account: 'somebody-else', mode: 'joining' });
    expect(a.now().synced?.link).not.toBe(link);
  });
});

describe('what ends an exchange', () => {
  const whileWaiting = async (happens: (one: Reader) => void) => {
    const [a, b] = await pair();
    await b.device.add(2);
    await b.now().syncNow();
    site.before = (path) => {
      if (path.includes('copy?')) happens(a);
    };
    const ran = await a.now().syncNow();
    return { a, ran };
  };

  it('signing out in this tab', async () => {
    const { a, ran } = await whileWaiting((one) => one.now().follow(null));
    expect(ran).toBe(false);
    expect(a.now()).toMatchObject({ running: null, outcome: null, synced: { mode: 'ok' } });
    expect(await titles(a)).toEqual(['B1']);
  });

  it('another account in another tab', async () => {
    keepAccount({ accountId: site.accountId, email: null });
    const { a, ran } = await whileWaiting(() => {
      // Something else that is kept there changes nothing.
      stored('bookshelf:other');
      keepAccount({ accountId: 'somebody-else', email: null });
      stored(ACCOUNT_KEY);
    });
    expect(ran).toBe(false);
    expect(await titles(a)).toEqual(['B1']);
  });

  it('an error is told, and the next press works', async () => {
    const [a] = await pair();
    await a.device.add(2);
    const batch = a.device.lib.db.batch;
    a.device.lib.db.batch = () => Promise.reject(new Error('disk full'));
    expect(await a.now().syncNow()).toBe(true);
    expect(outcome(a, 'failed').error).toMatchObject({ message: 'disk full' });
    a.device.lib.db.batch = batch;
    await a.now().syncNow();
    outcome(a, 'done');
  });

  it('another tab that is at it', async () => {
    const [a] = await pair();
    const asked: unknown[] = [];
    const locks = {
      request: (name: string, options: LockOptions, work: (lock: Lock | null) => unknown) => {
        asked.push([name, options]);
        return Promise.resolve(work(name === SYNC_LOCK_NAME ? null : ({} as Lock)));
      },
    };
    vi.stubGlobal('navigator', { locks });
    site.requests = [];
    await a.now().syncNow();
    outcome(a, 'elsewhere');
    expect(asked[0]).toEqual([SYNC_LOCK_NAME, { ifAvailable: true }]);
    expect(site.requests).toEqual([]);
  });
});

describe('questions', () => {
  /** A restores a backup of `n` books. */
  async function restored(n = 1) {
    const [a, b] = await pair();
    const { bytes } = await createBackup((await other(n)).lib);
    await restoreBackup(a.device.lib, bytes, { skipSafetyCopy: true });
    return [a, b] as const;
  }
  async function other(n: number) {
    const one = await newDevice('nobody');
    for (let i = 1; i <= n; i++) await one.add(50 + i);
    return one;
  }

  it('after a restore: the answer goes with the question that was shown', async () => {
    const [a, b] = await restored();
    await a.now().refresh();
    expect(a.now()).toMatchObject({ synced: { mode: 'after-restore' }, outcome: null });
    await a.now().syncNow();
    const shown = outcome(a, 'after-restore').question;
    // Typed since: the answer was about another library.
    await a.device.set(51, 'notes', 'typed');
    await a.now().syncNow({ choice: { question: shown, take: 'online' } });
    const next = outcome(a, 'after-restore').question;
    expect(next).not.toEqual(shown);
    expect(a.now().askedAgain).toBe(true);
    expect(await titles(a)).toEqual(['B51']);
    await a.now().syncNow({ choice: { question: next, take: 'mine' } });
    expect(outcome(a, 'done').sent).toBe(true);
    expect(a.now().askedAgain).toBe(false);
    await b.now().syncNow();
    expect(await titles(b)).toEqual(['B51']);
  });

  it('a question from before a restore is gone when the page is opened again', async () => {
    const [a] = await restored();
    a.store.setState({ outcome: { kind: 'too-big' } });
    await a.now().refresh();
    expect(a.now().outcome).toBeNull();
  });

  it('one answer after the other: goals, after a library that was replaced', async () => {
    const [a, b] = await restored();
    await b.device.lib.challenges.change(2026, 7, null);
    await a.device.lib.challenges.change(2026, 9, null);
    await a.now().syncNow();
    const { question } = outcome(a, 'after-restore');
    await a.now().syncNow({ choice: { question, take: 'mine' } });
    await b.now().syncNow();
    const replaced = outcome(b, 'ask-generation').question;
    await b.now().syncNow({ choice: { question: replaced, take: 'add' } });
    const { questions } = outcome(b, 'ask-goals');
    expect(questions).toHaveLength(1);
    // The first answer still counts: nothing was written yet.
    await b.now().syncNow({ goals: { prefer: 'mine', questions } });
    outcome(b, 'done');
    expect(await b.device.lib.challenges.load()).toContain('"books":7');
  });

  it('an answer does not count for a later exchange', async () => {
    const [a, b] = await restored();
    void b;
    await a.now().syncNow();
    const { question } = outcome(a, 'after-restore');
    site.wire = () => 'lost';
    await a.now().syncNow({ choice: { question, take: 'online' } });
    outcome(a, 'unavailable');
    site.wire = () => 'ok';
    await a.now().syncNow();
    outcome(a, 'after-restore');
    expect(await titles(a)).toEqual(['B51']);
  });

  it('many books that would leave: only what was listed, and "not now" leaves all', async () => {
    const [a, b] = await pair(30);
    for (let i = 1; i <= 25; i++) await b.device.set(i, 'deleted', 1);
    await b.now().syncNow();
    await a.now().syncNow();
    const { books } = outcome(a, 'ask-leaving');
    expect(books).toHaveLength(25);
    a.now().dismissOutcome();
    expect(a.now().outcome).toBeNull();
    expect(await titles(a)).toHaveLength(30);
    await b.device.set(26, 'deleted', 1);
    await b.now().syncNow();
    await a.now().syncNow({ mayLeave: books });
    expect(outcome(a, 'ask-leaving').books).toHaveLength(26);
    await a.now().syncNow({ mayLeave: outcome(a, 'ask-leaving').books });
    outcome(a, 'done');
    expect(await titles(a)).toHaveLength(4);
  });
});

describe('two libraries that both have books', () => {
  async function apart() {
    const [a, b] = [await reader(), await reader()];
    await a.device.add(1, { title: 'Same', author: 'One', notes: 'here' });
    await b.device.add(2, { title: 'Same', author: 'One', tags: 'there' });
    await b.device.add(3);
    await a.now().start();
    outcome(a, 'done');
    await b.now().start();
    outcome(b, 'joining');
    return [a, b] as const;
  }

  it('are compared first, and become one as the reader says', async () => {
    const [a, b] = await apart();
    expect(b.now().synced?.mode).toBe('joining');
    expect(await b.now().join()).toBe(false);
    expect(await b.now().compare()).toBe(true);
    const preview = b.now().preview!;
    expect(preview.again).toBe(false);
    expect(preview.prepared.merge.matches.questions).toHaveLength(1);
    outcome(b, 'joining');
    b.now().closePreview();
    expect(await titles(b)).toEqual(['Same', 'B3']);
    await b.now().compare();
    const { choices } = b.now().preview!;
    b.now().choose({ ...choices, answers: new Map() });
    expect(b.now().preview!.choices.answers.size).toBe(0);
    b.now().choose(choices);
    const joined = b.now().join();
    expect(b.now()).toMatchObject({ running: 'join', preview: null });
    expect(await joined).toBe(true);
    expect(b.now()).toMatchObject({ report: { changed: 1 }, synced: { mode: 'ok' } });
    expect(outcome(b, 'done').sent).toBe(true);
    await a.now().syncNow();
    expect(await a.device.say()).toBe(await b.device.say());
    expect(await titles(a)).toEqual(['Same', 'B3']);
    b.now().dismissReport();
    expect(b.now().report).toBeNull();
  });

  it('somebody else signs in while the safety copy is written: nothing arrives here', async () => {
    const [, b] = await apart();
    await b.now().compare();
    const before = await b.device.say();
    b.device.lib.safetyCopies.beforeWrite = () => b.now().follow('somebody-else');
    expect(await b.now().join()).toBe(false);
    expect(await b.device.say()).toBe(before);
    expect(await readSyncState(b.device.lib.db)).toMatchObject({ state: 'joining' });
    expect(b.device.lib.safetyCopies.files.size).toBe(0);
  });

  it('a new preview, said as one, when a book was typed meanwhile', async () => {
    const [, b] = await apart();
    await b.now().compare();
    await b.device.add(4, { title: 'Typed' });
    await b.now().join();
    expect(b.now()).toMatchObject({ report: null, preview: { again: true } });
    expect(await titles(b)).toHaveLength(3);
    await b.now().join();
    outcome(b, 'done');
  });

  it('a new preview when the question itself is over', async () => {
    const [, b] = await apart();
    await b.now().compare();
    // Restored and answered with "both" in the meantime, say: another round of joining.
    await b.device.lib.db.batch([{ sql: 'UPDATE web_sync SET rev = rev + 1' }]);
    await b.now().join();
    expect(b.now().preview?.again).toBe(true);
    await b.now().join();
    outcome(b, 'done');
  });

  it('without a safety copy only after it failed, and after another yes', async () => {
    const [, b] = await apart();
    b.device.lib.safetyCopies.beforeWrite = () => {
      throw new Error('full');
    };
    await b.now().compare();
    await b.now().join();
    expect(outcome(b, 'failed').error).toMatchObject({ code: 'safety-copy-failed' });
    expect(await titles(b)).toEqual(['Same', 'B3']);
    b.now().withoutCopy();
    expect(b.now()).toMatchObject({
      preview: { skipSafetyCopy: true },
      outcome: { kind: 'joining' },
    });
    await b.now().join();
    outcome(b, 'done');
  });

  it('a copy that cannot be read is said', async () => {
    const [, b] = await apart();
    const asked = outcome(b, 'joining');
    const online = { ...asked.online, bytes: new Uint8Array([1, 2, 3]) };
    b.store.setState({ outcome: { ...asked, online } });
    await b.now().compare();
    outcome(b, 'damaged');
  });
});
