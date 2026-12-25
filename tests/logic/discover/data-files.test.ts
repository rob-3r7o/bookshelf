import { describe, expect, it } from 'vitest';
import type { DataFile } from '../../../src/logic/discover/contract';
import { createDataFiles, DATA_CACHE } from '../../../src/logic/discover/data-files';
import { memoryCaches } from '../../helpers/discover-reader';

const SITE = 'https://data.example';
const CATALOGUE: DataFile = { kind: 'catalogue' };
const TRENDING: DataFile = { kind: 'trending' };
const HOUR = 3600_000;
const DAY = 24 * HOUR;

interface Setup {
  files?: Record<string, string>;
  showsEtag?: boolean;
  /** Null: a browser without Cache Storage. */
  caches?: Pick<CacheStorage, 'open'> | null;
}

/** A data site with these files, what it was asked, and files on the device that read from it. */
function setup({
  files = { '/v1/books.json': 'one' },
  showsEtag = true,
  caches = memoryCaches(),
}: Setup = {}) {
  const site = { files, asked: [] as string[], isOffline: false, now: 1_000_000, weak: 'W/' };
  const data = createDataFiles({
    url: SITE,
    caches: caches ?? undefined,
    now: () => site.now,
    fetch(url, { method }) {
      const path = url.slice(SITE.length);
      site.asked.push(`${method} ${path}`);
      if (site.isOffline) return Promise.reject(new TypeError('Failed to fetch'));
      const content = site.files[path];
      if (content === undefined) return Promise.resolve(new Response('no', { status: 404 }));
      return Promise.resolve(
        new Response(method === 'HEAD' ? null : content, {
          headers: showsEtag ? { etag: `${site.weak}"${content}"` } : {},
        }),
      );
    },
  });
  const load = async (file: DataFile) => {
    const got = await data.download(file);
    if (got === null) return null;
    await got.keep();
    return new TextDecoder().decode(got.bytes);
  };
  const kept = async (file: DataFile) => {
    const copy = await data.kept(file);
    return copy && new TextDecoder().decode(copy.bytes);
  };
  return { site, data, load, kept };
}

describe('the data files', () => {
  it('are downloaded and kept on the device', async () => {
    const { data, load, kept } = setup();
    expect(await kept(CATALOGUE)).toBeNull();
    expect(await load(CATALOGUE)).toBe('one');
    expect(await kept(CATALOGUE)).toBe('one');
    expect((await data.kept(CATALOGUE))!.looked).toBe(1_000_000);
  });

  it('are kept only when the engine has accepted them', async () => {
    const { data, kept } = setup();
    await data.download(CATALOGUE);
    expect(await kept(CATALOGUE)).toBeNull();
  });

  it('are the same whether or not the site sends them compressed', async () => {
    const { site, load } = setup();
    await load(CATALOGUE);
    site.asked.length = 0;
    // Only what is compressed on the way has a weak tag.
    site.weak = '';
    expect(await load(CATALOGUE)).toBeNull();
    expect(site.asked).toEqual(['HEAD /v1/books.json']);
  });

  it('are not downloaded again as long as the site has the same', async () => {
    const { site, load, kept, data } = setup();
    await load(CATALOGUE);
    site.asked.length = 0;
    site.now += 40 * DAY;
    expect(await load(CATALOGUE)).toBeNull();
    expect(site.asked).toEqual(['HEAD /v1/books.json']);
    expect((await data.kept(CATALOGUE))!.looked).toBe(site.now);
    site.files['/v1/books.json'] = 'two';
    expect(await load(CATALOGUE)).toBe('two');
    expect(await kept(CATALOGUE)).toBe('two');
  });

  it('are downloaded once a week when the site does not say whether they changed', async () => {
    const { site, load } = setup({ showsEtag: false });
    await load(CATALOGUE);
    site.files['/v1/books.json'] = 'two';
    site.now += 6 * DAY;
    expect(await load(CATALOGUE)).toBeNull();
    site.now += 2 * DAY;
    expect(await load(CATALOGUE)).toBe('two');
  });

  it('count as nothing new when the same content comes again', async () => {
    const { site, load, data } = setup({ files: { '/v1/trending.json': 'week' } });
    await load(TRENDING);
    site.now += DAY;
    expect(await load(TRENDING)).toBeNull();
    expect((await data.kept(TRENDING))!.looked).toBe(site.now);
  });

  it('stay as they were without a connection or when the site has no such file', async () => {
    const { site, load, kept } = setup();
    await load(CATALOGUE);
    site.isOffline = true;
    site.now += DAY;
    await expect(load(CATALOGUE)).rejects.toThrow('Failed to fetch');
    expect(await kept(CATALOGUE)).toBe('one');
    site.isOffline = false;
    await expect(load(TRENDING)).rejects.toThrow('404');
  });

  it('are given up when the site stops sending', async () => {
    const data = createDataFiles({
      url: SITE,
      caches: undefined,
      fetch: (_, { signal }) =>
        new Promise((_resolve, reject) => {
          signal!.addEventListener('abort', () => reject(signal!.reason as Error));
        }),
      stalledMs: 5,
    });
    await expect(data.download(CATALOGUE)).rejects.toThrow('does not answer');
  });

  it('are removed when they are not valid any more', async () => {
    const { load, data, kept } = setup();
    await load(CATALOGUE);
    await data.drop(CATALOGUE);
    expect(await kept(CATALOGUE)).toBeNull();
    expect(await load(CATALOGUE)).toBe('one');
  });

  it('keep the charts of the last three countries, and nothing of another site', async () => {
    const caches = memoryCaches();
    const old = await caches.open(DATA_CACHE);
    await old.put('https://old.example/v1/books.json', new Response('old'));
    const countries = ['it', 'us', 'de', 'fr'] as const;
    const files = Object.fromEntries(countries.map((c) => [`/v1/charts/${c}.json`, c]));
    const { site, load, kept } = setup({ files, caches });
    for (const country of countries) {
      await load({ kind: 'charts', country });
      site.now += HOUR;
    }
    expect(await kept({ kind: 'charts', country: 'it' })).toBeNull();
    for (const country of countries.slice(1))
      expect(await kept({ kind: 'charts', country })).toBe(country);
    expect((await old.keys()).some(({ url }) => url.startsWith('https://old.example'))).toBe(false);
  });

  it('work without anywhere to keep them', async () => {
    const refusing = { open: () => Promise.reject(new DOMException('No', 'SecurityError')) };
    for (const caches of [null, refusing]) {
      const { data, load, kept } = setup({ caches });
      expect(await load(CATALOGUE)).toBe('one');
      expect(await kept(CATALOGUE)).toBeNull();
      expect(await (await data.download(CATALOGUE))!.keep()).toBe(false);
      await data.drop(CATALOGUE);
    }
  });

  it('are used although the storage is full', async () => {
    const caches = memoryCaches();
    caches.isFull = true;
    const { data } = setup({ caches });
    const got = (await data.download(CATALOGUE))!;
    expect(new TextDecoder().decode(got.bytes)).toBe('one');
    expect(await got.keep()).toBe(false);
  });
});
