// As long as syncing by itself is not released, nothing can switch it on (logic/sync/auto-pref.ts).
import { afterEach, describe, expect, it, vi } from 'vitest';

const kept = new Map<string, string>();
const auto = { link: 'l', account: 'a1' };

async function load(ready: string) {
  vi.resetModules();
  vi.stubEnv('VITE_AUTO_SYNC', ready);
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => kept.get(key) ?? null,
    setItem: (key: string, value: string) => void kept.set(key, value),
    removeItem: (key: string) => void kept.delete(key),
  });
  return import('../../../src/logic/sync/auto-pref');
}

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  kept.clear();
});

describe('syncing by itself before it is released', () => {
  it('cannot be agreed to, and what another build has kept does not count', async () => {
    const held = await load('');
    expect(held.keepAutoSync(auto)).toBe(false);
    expect([kept.size, held.readAutoSync()]).toEqual([0, null]);
    kept.set(held.AUTO_SYNC_KEY, JSON.stringify(auto));
    expect(held.readAutoSync()).toBeNull();
    expect(held.keepAutoSync(null)).toBe(true);
    expect(kept.size).toBe(0);
  });

  it('can in a build made to try it', async () => {
    const tried = await load('1');
    expect(tried.keepAutoSync(auto)).toBe(true);
    expect(tried.readAutoSync()).toEqual(auto);
  });
});
