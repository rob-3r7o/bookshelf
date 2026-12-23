// P5A-7: which files a font has, the cache that keeps it offline, and what happens without one.
import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  createFontLoader,
  FONT_CACHE,
  fontFiles,
  type FontEnv,
  type FontFile,
} from '../../../src/core/themes/font-loader';
import { fontStatus } from '../../../src/core/themes/font-status';
import { APP_FONTS } from '../../../src/core/themes/fonts';

const font = () => new Uint8Array([0x77, 0x4f, 0x46, 0x32, 1, 2]);
const path = (url: string) => new URL(url, 'http://x').pathname;

/** Cache Storage, as far as the loader uses it. */
function fakeCaches() {
  const entries = new Map<string, Uint8Array>();
  const cache = {
    match: (key: string | Request) => {
      const bytes = entries.get(path(typeof key === 'string' ? key : key.url));
      return Promise.resolve(bytes && new Response(bytes.slice()));
    },
    put: async (url: string, response: Response) => {
      entries.set(path(url), new Uint8Array(await response.arrayBuffer()));
    },
    keys: () => Promise.resolve([...entries.keys()].map((p) => ({ url: `http://x${p}` }))),
    delete: (key: Request) => Promise.resolve(entries.delete(path(key.url))),
  };
  return {
    entries,
    cache,
    caches: { open: () => Promise.resolve(cache) } as never as CacheStorage,
  };
}

const files = (hash: string, name = 'inter'): FontFile[] =>
  (['400', '700'] as const).map((weight) => ({
    url: `/assets/${name}-latin-${weight}-normal-${hash}.woff2`,
    weight,
    unicodeRange: 'U+0000-00FF',
  }));

function setup(hash = 'aaaaaaaa', store = fakeCaches()) {
  const net = { up: true };
  const fetch = vi.fn((url: string) => {
    void url;
    return net.up
      ? Promise.resolve(new Response(font()))
      : Promise.reject(new TypeError('offline'));
  });
  const added: string[] = [];
  const env: FontEnv = {
    files: (id) => files(hash, id.toLowerCase()),
    fetch,
    caches: store.caches,
    register: (family, _bytes, { weight }) =>
      Promise.resolve(() => added.push(`${family} ${weight}`)),
  };
  const { entries, cache, caches } = store;
  return { ensure: createFontLoader(env), env, net, fetch, added, entries, cache, caches };
}

beforeEach(() => fontStatus.setState({}, true));

describe('font files', () => {
  it('lists every woff2 of both weights, with the characters of each', () => {
    for (const { id, css } of APP_FONTS) {
      const list = fontFiles(id);
      expect(list.filter((f) => f.weight === '400').length, id).toBeGreaterThan(0);
      expect(list.length, id).toBe(2 * list.filter((f) => f.weight === '700').length);
      expect(
        list.every((f) => f.url.endsWith('-normal.woff2')),
        id,
      ).toBe(true);
      // OpenDyslexic comes in one file; every other font needs a range per subset.
      if (css !== 'OpenDyslexic')
        expect(
          list.every((f) => f.unicodeRange),
          id,
        ).toBe(true);
    }
    expect(fontFiles('Inter')).toHaveLength(14);
    expect(fontFiles('Comic')).toEqual([]);
  });

  it('uses the same cache name as the service worker', () => {
    expect(readFileSync('vite.config.ts', 'utf8')).toContain(`cacheName: '${FONT_CACHE}'`);
  });
});

describe('font loader', () => {
  it('stores every file and registers both weights', async () => {
    const t = setup();
    await t.ensure('Inter');
    expect(fontStatus.getState().Inter).toBe('ready');
    expect(t.added).toEqual(['Inter 400', 'Inter 700']);
    expect(t.entries.size).toBe(2);
    await t.ensure('Inter');
    expect(t.fetch).toHaveBeenCalledTimes(2);
    expect(t.added).toHaveLength(2);
  });

  it('refills after an app update and drops the old files and other fonts', async () => {
    const before = setup('aaaaaaaa');
    await before.ensure('Inter');
    before.entries.set('/assets/lato-latin-400-normal-zzzzzzzz.woff2', font());
    const after = setup('b-b_bbbb', before);
    await after.ensure('Inter');
    expect([...after.entries.keys()]).toEqual(files('b-b_bbbb').map((f) => f.url));
    expect(fontStatus.getState().Inter).toBe('ready');
  });

  it("uses the previous version's files offline, and keeps them until the new ones arrive", async () => {
    const before = setup('aaaaaaaa');
    await before.ensure('Inter');
    const after = setup('bbbbbbbb', before);
    after.net.up = false;
    await after.ensure('Inter');
    expect(after.added).toHaveLength(2);
    expect(fontStatus.getState().Inter).toBe('ready');
    expect([...after.entries.keys()]).toEqual(files('aaaaaaaa').map((f) => f.url));
    after.net.up = true;
    await after.ensure('Inter');
    expect([...after.entries.keys()]).toEqual(files('bbbbbbbb').map((f) => f.url));
  });

  it('reports a font that cannot be fetched, and loads it on a later try', async () => {
    const t = setup();
    t.net.up = false;
    await t.ensure('Inter');
    expect(fontStatus.getState().Inter).toBe('failed');
    t.net.up = true;
    await t.ensure('Inter');
    expect(fontStatus.getState().Inter).toBe('ready');
  });

  it('never stores a page served in place of a removed file', async () => {
    const t = setup();
    t.fetch.mockImplementation(() => Promise.resolve(new Response('<!doctype html>')));
    await t.ensure('Inter');
    expect(fontStatus.getState().Inter).toBe('failed');
    expect(t.entries.size).toBe(0);
  });

  it('shows the font, but not as offline, when it cannot be stored', async () => {
    const full = setup();
    full.cache.put = () => Promise.reject(new DOMException('full', 'QuotaExceededError'));
    await full.ensure('Inter');
    expect(fontStatus.getState().Inter).toBe('online-only');
    expect(full.added).toHaveLength(2);

    fontStatus.setState({}, true);
    const t = setup();
    const none = createFontLoader({ ...t.env, caches: undefined });
    await none('Inter');
    expect(fontStatus.getState().Inter).toBe('online-only');
  });

  it('stores a font chosen again from memory, without the network', async () => {
    const t = setup();
    await t.ensure('Inter');
    await t.ensure('Lato');
    expect([...t.entries.keys()].every((k) => k.includes('lato'))).toBe(true);
    t.net.up = false;
    await t.ensure('Inter');
    expect(fontStatus.getState().Inter).toBe('ready');
    expect([...t.entries.keys()].every((k) => k.includes('inter'))).toBe(true);
  });

  it('only the last choice tidies the cache', async () => {
    const t = setup();
    await Promise.all([t.ensure('Inter'), t.ensure('Lato')]);
    expect([...t.entries.keys()].filter((k) => k.includes('lato'))).toHaveLength(2);
  });
});
