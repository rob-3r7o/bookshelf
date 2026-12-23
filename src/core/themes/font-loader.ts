// The web side of Constants.fonts: Openreads bundles its fonts, the web app fetches the chosen one
// (plans/phase-5a.md, contract 3). All subsets in weights 400 and 700 go into one Cache Storage
// cache, filled from the page so that it works before the service worker takes control (the worker
// serves fonts from the same cache, vite.config.ts), and are registered from their bytes, so bold
// and accented text needs no later request. Fonts are never precached.
import { appFont } from './fonts';
import { fontStatus, isFontLoaded } from './font-status';

/** Also named in vite.config.ts. */
export const FONT_CACHE = 'bookshelf-fonts';

const URLS = import.meta.glob<string>(
  '/node_modules/@fontsource/*/files/*-{400,700}-normal.woff2',
  { eager: true, query: '?url', import: 'default' },
);
const RANGES = import.meta.glob<Record<string, string>>(
  '/node_modules/@fontsource/*/unicode.json',
  { eager: true, import: 'default' },
);

export interface FontFile {
  url: string;
  weight: '400' | '700';
  /** Which characters the file holds; absent when the font comes in one file. */
  unicodeRange: string | undefined;
}

export function fontFiles(id: string): FontFile[] {
  const font = appFont(id);
  if (!font) return [];
  const name = font.css.toLowerCase().replaceAll(' ', '-'); // the package's name
  const dir = `/node_modules/@fontsource/${name}/`;
  const ranges = RANGES[`${dir}unicode.json`] ?? {};
  return Object.entries(URLS).flatMap(([path, url]) => {
    const match = path.startsWith(dir) && /-(400|700)-normal\.woff2$/.exec(path);
    if (!match) return [];
    const subset = path.slice(`${dir}files/${name}-`.length, match.index);
    return [{ url, weight: match[1] as FontFile['weight'], unicodeRange: ranges[subset] }];
  });
}

/** A file's URL without the build's hash, the same before and after an app update. */
const stem = (url: string) => /[^/]*-normal/.exec(url)?.[0];

/** A removed file is answered with the app's HTML page, so the content is checked, not the status. */
const isWoff2 = (bytes: ArrayBuffer) =>
  bytes.byteLength > 4 && new DataView(bytes).getUint32(0) === 0x774f4632; // 'wOF2'

export interface FontEnv {
  files: (id: string) => FontFile[];
  fetch: (url: string) => Promise<Response>;
  /** Undefined where Cache Storage does not exist. */
  caches: CacheStorage | undefined;
  /** Parses the bytes and makes the face usable by CSS. */
  register: (family: string, bytes: ArrayBuffer, file: FontFile) => Promise<() => void>;
}

export function createFontLoader(env: FontEnv) {
  /** Kept so that a font chosen again can be stored again without the network. */
  const memory = new Map<string, ArrayBuffer>();
  const registered = new Set<string>();
  const running = new Map<string, Promise<void>>();
  let wanted = '';

  async function stored(cache: Cache, key: string | Request) {
    const bytes = await (await cache.match(key, { ignoreVary: true }))?.arrayBuffer();
    return bytes && isWoff2(bytes) ? bytes : undefined;
  }

  /** The file's bytes; `offline`: they are in the cache; `current`: of this version of the app. */
  async function get({ url }: FontFile, cache: Cache | undefined) {
    try {
      const hit = cache && (await stored(cache, url));
      if (hit) return { bytes: hit, offline: true, current: true };
      let bytes = memory.get(url);
      if (!bytes) {
        const response = await env.fetch(url);
        if (!response.ok) throw new Error(`Font request answered ${response.status}`);
        bytes = await response.arrayBuffer();
        if (!isWoff2(bytes)) throw new Error('Not a font');
      }
      try {
        const headers = { 'content-type': 'font/woff2' };
        await cache?.put(url, new Response(bytes.slice(0), { headers }));
        return { bytes, offline: !!cache, current: true };
      } catch {
        return { bytes, offline: false, current: true }; // full storage
      }
    } catch {
      // Offline right after an app update: the previous version's file still does.
      try {
        for (const key of (await cache?.keys()) ?? []) {
          if (stem(key.url) !== stem(url)) continue;
          const bytes = await stored(cache!, key);
          if (bytes) return { bytes, offline: true, current: false };
        }
      } catch {
        // Unreadable cache: the file is missing.
      }
      return null;
    }
  }

  async function load(id: string): Promise<void> {
    const font = appFont(id);
    if (!font) return;
    if (!isFontLoaded(fontStatus.getState()[id])) fontStatus.setState({ [id]: 'loading' });
    const cache = await env.caches?.open(FONT_CACHE).catch(() => undefined);
    const files = env.files(id);
    const results = await Promise.all(
      files.map(async (file) => {
        const result = await get(file, cache);
        if (!result) return null;
        if (result.current) memory.set(file.url, result.bytes);
        if (registered.has(file.url)) return { ...result, add: null };
        try {
          return { ...result, add: await env.register(font.css, result.bytes, file) };
        } catch {
          return null;
        }
      }),
    );
    // All at once, so that the text changes once.
    results.forEach((result, i) => {
      if (!result?.add) return;
      result.add();
      if (result.current) registered.add(files[i]!.url);
    });
    const loaded = results.filter((r) => r !== null);
    const complete = files.length > 0 && loaded.length === files.length;
    fontStatus.setState({
      [id]:
        loaded.length === 0
          ? 'failed'
          : complete && loaded.every((r) => r.offline)
            ? 'ready'
            : 'online-only',
    });
    // Only once the new files are all there: drop other versions and other fonts.
    if (cache && wanted === id && complete && loaded.every((r) => r.offline && r.current)) {
      const keep = new Set(files.map((f) => new URL(f.url, 'http://x').pathname));
      try {
        for (const key of await cache.keys())
          if (!keep.has(new URL(key.url).pathname)) await cache.delete(key);
      } catch {
        // Left for the next start.
      }
    }
  }

  return function ensureFont(id: string): Promise<void> {
    wanted = id;
    let promise = running.get(id);
    if (!promise) {
      promise = load(id).finally(() => running.delete(id));
      running.set(id, promise);
    }
    return promise;
  };
}

export const ensureFont = createFontLoader({
  files: fontFiles,
  fetch: (url) => fetch(url),
  caches: globalThis.caches,
  register: async (family, bytes, { weight, unicodeRange }) => {
    const face = new FontFace(family, bytes, {
      weight,
      style: 'normal',
      ...(unicodeRange && { unicodeRange }),
    });
    await face.load();
    return () => document.fonts.add(face);
  },
});
