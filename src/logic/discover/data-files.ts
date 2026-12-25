// The files of the data site (plans/phase-10.md contracts 1 and 5): fetched by the page and kept on
// the device, so that Discover opens at once and works without a connection. No Dart counterpart.
import type { DataFile } from './contract';

/** Also in the README: the only thing Discover keeps besides its preferences. */
export const DATA_CACHE = 'bookshelf-discover';

const DATA_URL = import.meta.env.VITE_DISCOVER_DATA_URL ?? 'https://data.bookshelf-1ep.pages.dev';

/**
 * The catalogue changes once a month and is 1.4 MB: it is only downloaded when its ETag is another
 * one, or, when the site does not say, once a week.
 */
const DOWNLOAD_EVERY_MS = 7 * 24 * 3600_000;
/** A connection that brings nothing for so long is given up; a slow one is not. */
const STALLED_MS = 20_000;
/** The charts of so many countries are kept: the last ones that were looked at. */
const KEPT_COUNTRIES = 3;

/** What is known about a copy, stored next to it. */
interface Look {
  /** When the site was last asked, and when the copy was downloaded; milliseconds. */
  looked: number;
  downloaded: number;
  etag: string | null;
}

export interface KeptFile {
  bytes: ArrayBuffer;
  /** When the site was last asked for a newer one, in milliseconds; 0 when that is not known. */
  looked: number;
}

export interface DownloadedFile {
  bytes: ArrayBuffer;
  /** Keeps it on the device in place of the old copy; false where nothing can be kept. */
  keep(): Promise<boolean>;
}

export interface DataFiles {
  /** The copy on the device; null when there is none, or none can be read. */
  kept(file: DataFile): Promise<KeptFile | null>;
  /** Null when the kept copy is still the latest. Rejects when the site cannot be reached or has no such file. */
  download(file: DataFile): Promise<DownloadedFile | null>;
  /** Removes a copy that is no longer valid. */
  drop(file: DataFile): Promise<void>;
}

export interface DataFilesOptions {
  url?: string;
  fetch?: (url: string, init: RequestInit) => Promise<Response>;
  /** Undefined where Cache Storage does not exist. */
  caches?: Pick<CacheStorage, 'open'> | undefined;
  now?: () => number;
  stalledMs?: number;
}

const pathOf = (file: DataFile): string => {
  if (file.kind === 'catalogue') return 'books.json';
  return file.kind === 'trending' ? 'trending.json' : `charts/${file.country}.json`;
};

/** The weak and the strong form name the same file: which one is sent depends on the compression. */
const plainTag = (etag: string | null) => etag?.replace(/^W\//, '') ?? null;

const sameBytes = (a: Uint8Array, b: Uint8Array) =>
  a.length === b.length && a.every((byte, i) => byte === b[i]);

export function createDataFiles({
  url = DATA_URL,
  fetch: get = (address, init) => fetch(address, init),
  caches = globalThis.caches,
  now = Date.now,
  stalledMs = STALLED_MS,
}: DataFilesOptions = {}): DataFiles {
  const root = `${url.replace(/\/$/, '')}/v1/`;
  const addressOf = (file: DataFile) => root + pathOf(file);
  const lookOf = (address: string) => `${address}?look`;

  /** Null wherever nothing can be kept, such as in some private windows. */
  const openCache = async (): Promise<Cache | null> => {
    try {
      return (await caches?.open(DATA_CACHE)) ?? null;
    } catch {
      return null;
    }
  };
  const readLook = async (cache: Cache, address: string): Promise<Look | null> => {
    const look = (await (await cache.match(lookOf(address)))?.json()) as Look | undefined;
    return typeof look?.looked === 'number' ? look : null;
  };
  const writeLook = (cache: Cache, address: string, look: Look) =>
    cache.put(lookOf(address), new Response(JSON.stringify(look)));

  /** Copies of other countries, of an older version and of another site do not pile up. */
  async function tidy(cache: Cache): Promise<void> {
    const charts: { address: string; looked: number }[] = [];
    for (const { url: address } of await cache.keys()) {
      if (!address.startsWith(root)) await cache.delete(address);
      else if (address.startsWith(`${root}charts/`) && !address.endsWith('?look'))
        charts.push({ address, looked: (await readLook(cache, address))?.looked ?? 0 });
    }
    charts.sort((a, b) => b.looked - a.looked);
    for (const { address } of charts.slice(KEPT_COUNTRIES)) {
      await cache.delete(address);
      await cache.delete(lookOf(address));
    }
  }

  /** The whole body; gives up when nothing more arrives. */
  async function fetchWhole(address: string, method: 'GET' | 'HEAD') {
    const stop = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const wait = () => {
      clearTimeout(timer);
      timer = setTimeout(() => stop.abort(new Error('The data site does not answer')), stalledMs);
    };
    try {
      wait();
      // The copy is kept here: a second one in the browser's own cache would be of no use.
      const response = await get(address, { method, cache: 'no-store', signal: stop.signal });
      const parts: Uint8Array[] = [];
      const reader = method === 'GET' && response.ok ? response.body?.getReader() : undefined;
      for (;;) {
        wait();
        const part = await reader?.read();
        if (part === undefined || part.done) break;
        parts.push(part.value);
      }
      const bytes = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
      let at = 0;
      for (const part of parts) {
        bytes.set(part, at);
        at += part.length;
      }
      return {
        ok: response.ok,
        status: response.status,
        etag: plainTag(response.headers.get('etag')),
        bytes,
      };
    } finally {
      clearTimeout(timer);
    }
  }

  /** Whether the site still has the file that was kept. */
  async function isLatest(file: DataFile, address: string, look: Look): Promise<boolean> {
    // The other files are small, or new every day.
    if (file.kind === 'trending') return false;
    const { ok, etag } = await fetchWhole(address, 'HEAD');
    if (ok && etag !== null && look.etag !== null) return etag === look.etag;
    return file.kind === 'catalogue' && now() - look.downloaded < DOWNLOAD_EVERY_MS;
  }

  return {
    async kept(file) {
      const cache = await openCache();
      const address = addressOf(file);
      try {
        const bytes = await (await cache?.match(address))?.arrayBuffer();
        if (!cache || bytes === undefined) return null;
        return { bytes, looked: (await readLook(cache, address))?.looked ?? 0 };
      } catch {
        return null;
      }
    },

    async download(file) {
      const cache = await openCache();
      const address = addressOf(file);
      const look = cache && (await readLook(cache, address).catch(() => null));
      const copyThere = look ? await cache.match(address).catch(() => undefined) : undefined;
      if (look && copyThere && (await isLatest(file, address, look))) {
        await writeLook(cache, address, { ...look, looked: now() }).catch(() => undefined);
        return null;
      }
      const { ok, status, etag, bytes } = await fetchWhole(address, 'GET');
      if (!ok) throw new Error(`The data site answered ${status} for ${pathOf(file)}`);
      // The same again: neither the engine nor the pages have to be told.
      if (cache && copyThere) {
        const old = new Uint8Array(await copyThere.arrayBuffer().catch(() => new ArrayBuffer()));
        if (sameBytes(old, bytes)) {
          const latest = { looked: now(), downloaded: now(), etag };
          await writeLook(cache, address, latest).catch(() => undefined);
          return null;
        }
      }
      // The engine takes the bytes away.
      const copy = bytes.slice();
      return {
        bytes: bytes.buffer,
        async keep() {
          if (!cache) return false;
          try {
            await cache.put(address, new Response(copy));
            await writeLook(cache, address, { looked: now(), downloaded: now(), etag });
            await tidy(cache);
            return true;
          } catch {
            return false; // full storage
          }
        },
      };
    },

    async drop(file) {
      const cache = await openCache();
      const address = addressOf(file);
      try {
        await cache?.delete(address);
        await cache?.delete(lookOf(address));
      } catch {
        // It is refused again the next time.
      }
    },
  };
}
