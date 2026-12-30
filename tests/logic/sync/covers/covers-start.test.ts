// The code of the covers is loaded only for who has switched them on, and after an exchange.
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { createStore, type StoreApi } from 'zustand/vanilla';
import { keepAccount } from '../../../../src/logic/account/account-device';
import type { LibraryJobState } from '../../../../src/logic/library-job-store';
import { switchCoversOn } from '../../../../src/logic/sync/covers/covers-switch';
import { readNow } from '../../../../src/logic/sync/covers/covers-state';
import { syncStoreOf } from '../../../../src/logic/sync/sync-store';
import { memoryLibrary } from '../../../helpers/library';
import { testSite, type TestSite } from '../site';

const loaded = vi.hoisted(() => vi.fn());
vi.mock('../../../../src/logic/sync/covers/covers-store', () => ({ coversStoreOf: loaded }));

let site: TestSite;
beforeEach(async () => {
  site = await testSite();
  loaded.mockReset();
  const kept = new Map<string, string>();
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => kept.get(key) ?? null,
    setItem: (key: string, value: string) => void kept.set(key, value),
    removeItem: (key: string) => kept.delete(key),
  });
});
afterEach(() => vi.unstubAllGlobals());
const settled = async () => {
  for (let i = 0; i < 30; i++) await new Promise((resolve) => setImmediate(resolve));
};

test('once, and not before the reader has said yes', async () => {
  const lib = await memoryLibrary();
  keepAccount({ accountId: site.accountId, email: null });
  const jobs = createStore(() => ({ job: null })) as unknown as StoreApi<LibraryJobState>;
  const store = syncStoreOf(lib, jobs);
  store.getState().follow(site.accountId);
  await store.getState().start();
  await store.getState().syncNow();
  await settled();
  expect(store.getState()).toMatchObject({
    outcome: { kind: 'done' },
    covers: { possible: true, epoch: 1, coversRev: 0 },
  });
  expect(loaded).not.toHaveBeenCalled();
  const { identity } = (await readNow(lib.db))!;
  expect(await switchCoversOn(lib, { ...identity, epoch: 1 }, 1)).toBe(true);
  for (let i = 0; i < 2; i++) {
    await store.getState().syncNow();
    await vi.waitFor(() => expect(loaded).toHaveBeenCalled());
    await settled();
  }
  expect(loaded).toHaveBeenCalledOnce();
  expect(loaded).toHaveBeenCalledWith(lib, store, jobs);
});
