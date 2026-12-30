// A page that has gone away (Safari runs some of its code on) does not take the lock of the syncing: it
// would belong to the next page, which then could never sync (as tests/core/library-lock-gone.test.ts).
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { Library } from '../../../src/core/helpers/backup/backup-general';
import { testSite, type TestSite } from './site';

let site: TestSite;
let leave: () => void;
/** The names of the locks that were asked for, and what the browser does with that of the syncing. */
let asked: string[];
let grant: (work: () => unknown) => unknown;

beforeEach(async () => {
  // What knows that the page is gone knows it for good.
  vi.resetModules();
  const page = new EventTarget();
  vi.stubGlobal('addEventListener', page.addEventListener.bind(page));
  vi.stubGlobal('removeEventListener', page.removeEventListener.bind(page));
  leave = () => void page.dispatchEvent(Object.assign(new Event('pagehide'), { persisted: false }));
  const kept = new Map<string, string>();
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => kept.get(key) ?? null,
    setItem: (key: string, value: string) => kept.set(key, value),
    removeItem: (key: string) => kept.delete(key),
  });
  asked = [];
  grant = (work) => work();
  const request = (name: string, _: LockOptions, work: (lock: Lock) => unknown) => {
    asked.push(name);
    const given = () => work({} as Lock);
    return Promise.resolve(name === 'bookshelf:sync' ? grant(given) : given());
  };
  vi.stubGlobal('navigator', { locks: { request } });
  site = await testSite();
});
afterEach(() => vi.unstubAllGlobals());

async function reader() {
  const { memoryLibrary } = await import('../../helpers/library');
  const { createSyncStore, SYNC_LOCK_NAME } = await import('../../../src/logic/sync/sync-store');
  expect(SYNC_LOCK_NAME).toBe('bookshelf:sync');
  const lib: Library = await memoryLibrary();
  const store = createSyncStore(lib, { getState: () => ({ job: null }) as never });
  store.getState().follow(site.accountId);
  await store.getState().refresh();
  asked = [];
  site.requests = [];
  return { lib, store };
}
const aWhile = () => new Promise((resolve) => setTimeout(resolve, 30));

it('left while a start is still writing and reading: it does not ask for the lock', async () => {
  const { lib, store } = await reader();
  const { batch, select } = lib.db;
  let isWritten = false;
  lib.db.batch = async (statements) => {
    const done = await batch(statements);
    isWritten = true;
    return done;
  };
  lib.db.select = async (sql, bind) => {
    const rows = await select(sql, bind);
    // What is shown is read after that, for the last time by the page that goes.
    if (isWritten) leave();
    return rows;
  };
  void store.getState().start();
  await aWhile();
  expect(isWritten).toBe(true);
  expect(asked).not.toContain('bookshelf:sync');
  expect(site.requests).toEqual([]);
});

it('left between asking and getting it: it is given back, and nothing is read or sent', async () => {
  const { lib, store } = await reader();
  let give!: () => void;
  let given: Promise<unknown> | undefined;
  grant = (work) =>
    new Promise((resolve, reject) => {
      give = () => void (given = Promise.resolve(work())).then(resolve, reject);
    });
  void store.getState().start();
  await vi.waitFor(() => expect(asked).toContain('bookshelf:sync'));
  const select = vi.spyOn(lib.db, 'select');
  leave();
  give();
  await expect(given).rejects.toThrow('gone');
  await aWhile();
  expect(select).not.toHaveBeenCalled();
  expect(site.requests).toEqual([]);
});

it('a page that stays syncs', async () => {
  const { store } = await reader();
  await store.getState().start();
  expect(asked).toContain('bookshelf:sync');
  expect(store.getState().outcome).toMatchObject({ kind: 'done' });
});
