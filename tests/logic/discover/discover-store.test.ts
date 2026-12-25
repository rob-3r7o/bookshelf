// The store of the pages: when it gets which file, what it tells the engine, and what it tells the
// pages. With the real engine, a made-up data site, and a clock that the tests move.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createStore } from 'zustand/vanilla';
import type { LibraryState } from '../../../src/logic/cubit/book-cubit';
import type { DiscoverEngine, Reader } from '../../../src/logic/discover/contract';
import { createDataFiles } from '../../../src/logic/discover/data-files';
import { createDiscoverPrefs } from '../../../src/logic/discover/discover-prefs';
import {
  createDiscoverStore,
  discoverStoreOf,
  END_AFTER_MS,
  LOOK_EVERY_MS,
} from '../../../src/logic/discover/discover-store';
import { createEngine } from '../../../src/logic/discover/engine';
import { seedOf } from '../../../src/logic/discover/engine/days';
import type { LanguageState } from '../../../src/logic/language-store';
import { Book } from '../../../src/model/book';
import {
  catalogueOf,
  TEST_BOOKS,
  testCatalogue,
  testCharts,
  testTrending,
} from '../../helpers/discover-data';
import { ALL, memoryCaches, titles } from '../../helpers/discover-reader';

const SITE = 'https://data.example';
const HOUR = 3600_000;
const MORNING = new Date(2026, 11, 25, 10).getTime();

beforeEach(() => {
  vi.useFakeTimers({ now: MORNING });
  vi.spyOn(console, 'warn').mockImplementation(() => undefined);
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});
/** Time goes by, and what is on its way arrives. */
const settle = (ms = 0) => vi.advanceTimersByTimeAsync(ms);
/** Until changes have reached the engine, and the pages. */
const SOON = 1000;

const book = (id: number, title: string, author: string, changes: Partial<Book> = {}): Book =>
  Object.assign(Book.empty(), { id, title, author, rating: 50 }, changes);
const SALT = book(1, 'The Salt Crown', 'Mira Holloway');
const LUND = book(2, 'Murder at Pier Nine', 'Clara Voss');

/** The real engine behind promises, as in a worker, and able to crash. */
function testEngine(onCrash: () => void) {
  const local = createEngine();
  const engine = {
    isEnded: false,
    readers: [] as Reader[],
    loaded: [] as string[],
    crash() {
      engine.isEnded = true;
      onCrash();
    },
  };
  const ask = async <T>(work: () => T): Promise<T> => {
    await Promise.resolve();
    if (engine.isEnded) throw new Error('The engine has ended');
    return work();
  };
  const calls: DiscoverEngine = {
    load(file, bytes) {
      engine.loaded.push(file.kind === 'charts' ? file.country : file.kind);
      return ask(() => local.load(file, bytes));
    },
    forgetCharts: () => ask(() => local.forgetCharts()),
    setReader(reader) {
      engine.readers.push(reader);
      return ask(() => local.setReader(reader));
    },
    dates: () => ask(() => local.dates()),
    feed: (...args) => ask(() => local.feed(...args)),
    shelf: (...args) => ask(() => local.shelf(...args)),
    book: (key) => ask(() => local.book(key)),
    basis: () => ask(() => local.basis()),
    close: () => (engine.isEnded = true),
  };
  return Object.assign(engine, calls);
}

interface Options {
  books?: Book[];
  caches?: ReturnType<typeof memoryCaches> | null;
  status?: LibraryState['status'];
  stalledMs?: number;
}

function setup({
  books = [SALT],
  caches = memoryCaches(),
  status = 'ready',
  stalledMs = 20_000,
}: Options = {}) {
  const site = {
    files: {
      '/v1/books.json': testCatalogue(),
      '/v1/charts/it.json': testCharts('it'),
      '/v1/charts/fr.json': { ...testCharts('fr'), updated: '2026-12-24' },
      '/v1/trending.json': testTrending(),
    } as Record<string, unknown>,
    asked: [] as string[],
    isOffline: false,
    /** Answers wait until this resolves, and those for a path in `slow` so many milliseconds. */
    gate: Promise.resolve(),
    slow: {} as Record<string, number>,
  };
  const engines: ReturnType<typeof testEngine>[] = [];
  const library = createStore<LibraryState>(
    () => ({ status, books, committedLoadId: 1 }) as unknown as LibraryState,
  );
  const prefs = createDiscoverPrefs({ storage: null, warn: () => undefined });
  const language = createStore<LanguageState>(
    () => ({ active: 'en-US' }) as unknown as LanguageState,
  );
  const trashed = vi.fn(() => Promise.resolve<Reader['trashed']>([]));
  let returns = () => {};
  const parts = {
    library,
    prefs,
    language,
    trashed,
    files: createDataFiles({
      url: SITE,
      stalledMs,
      caches: caches ?? undefined,
      async fetch(url, { method, signal }) {
        const path = url.slice(SITE.length);
        site.asked.push(`${method} ${path}`);
        const isGivenUp = new Promise((_, reject) =>
          signal!.addEventListener('abort', () => reject(signal!.reason as Error)),
        );
        const { [path]: ms } = site.slow;
        const arrives = ms === undefined ? site.gate : new Promise((then) => setTimeout(then, ms));
        await Promise.race([arrives, isGivenUp]);
        if (site.isOffline) throw new TypeError('Failed to fetch');
        const content = JSON.stringify(site.files[path]);
        if (content === undefined) return new Response('no', { status: 404 });
        const etag = `"${seedOf(content)}"`;
        return new Response(method === 'HEAD' ? null : content, { headers: { etag } });
      },
    }),
    createEngine(onCrash: () => void) {
      engines.push(testEngine(onCrash));
      return engines.at(-1)!;
    },
    browserLanguages: () => ['it-IT'],
    onReturn(listener: () => void) {
      returns = listener;
      return () => (returns = () => {});
    },
  };
  const store = createDiscoverStore(parts);
  /** The same again: the app was opened anew on the same device. */
  const reopen = () => createDiscoverStore(parts);
  /** The library was loaded again after a change. */
  const setBooks = (next: readonly Book[]) =>
    library.setState(({ committedLoadId }) => ({
      books: next,
      committedLoadId: committedLoadId + 1,
    }));
  return {
    store,
    reopen,
    site,
    engines,
    library,
    setBooks,
    prefs,
    language,
    trashed,
    returnToPage: () => returns(),
  };
}
type Setup = ReturnType<typeof setup>;
const stateOf = ({ store }: Setup) => {
  const { catalogue, charts, version } = store.getState();
  return { catalogue, charts, version };
};
const firstTitles = async ({ store }: Pick<Setup, 'store'>, id: 'foryou' | 'charts' = 'foryou') =>
  titles((await store.getState().shelf(id, ALL, 20)).books);

describe('the data', () => {
  it('is there after the first visit, and announced once', async () => {
    const all = setup();
    const { store, site } = all;
    expect(store.getState()).toMatchObject({
      catalogue: 'loading',
      charts: 'loading',
      country: 'it',
      version: 0,
      dates: { catalogue: null, charts: null, trending: null },
    });
    const versions: number[] = [];
    store.subscribe(({ version }) => versions.push(version));
    store.getState().start();
    // Asked before anything is there: it waits.
    const feed = store.getState().feed(ALL, 10);
    await settle();
    expect((await feed).shelves.map(({ id }) => id)).toEqual(
      expect.arrayContaining(['foryou', 'series']),
    );
    expect(stateOf(all)).toEqual({ catalogue: 'ready', charts: 'ready', version: 1 });
    expect(Math.max(...versions)).toBe(1);
    expect(store.getState().dates).toEqual({
      catalogue: '2026-12-25',
      charts: '2026-12-25',
      trending: '2026-12-25',
    });
    expect(site.asked.sort()).toEqual([
      'GET /v1/books.json',
      'GET /v1/charts/it.json',
      'GET /v1/trending.json',
    ]);
  });

  it('is shown when the catalogue is there: a slow chart comes later, a fast one waits', async () => {
    const all = setup();
    all.site.slow['/v1/charts/it.json'] = 5000;
    all.site.slow['/v1/trending.json'] = 6000;
    all.store.getState().start();
    const feed = all.store.getState().feed(ALL, 10);
    await settle(100);
    expect((await feed).shelves.length).toBeGreaterThan(0);
    expect(stateOf(all)).toEqual({ catalogue: 'ready', charts: 'loading', version: 1 });
    await settle(5400);
    expect(stateOf(all)).toEqual({ catalogue: 'ready', charts: 'ready', version: 2 });
    await settle(1000);
    expect(stateOf(all).version).toBe(3);
    // Each was asked for once, although it was missing for a while.
    expect(all.site.asked).toHaveLength(3);

    const other = setup();
    other.site.slow['/v1/books.json'] = 5000;
    other.store.getState().start();
    await settle(1000);
    expect(stateOf(other)).toEqual({ catalogue: 'loading', charts: 'loading', version: 0 });
    await settle(4000);
    expect(stateOf(other)).toEqual({ catalogue: 'ready', charts: 'ready', version: 1 });
  });

  it('that arrives together is announced together', async () => {
    const all = setup();
    all.site.slow['/v1/charts/it.json'] = 40;
    all.site.slow['/v1/trending.json'] = 90;
    all.store.getState().start();
    await settle(30);
    expect(stateOf(all)).toEqual({ catalogue: 'ready', charts: 'loading', version: 1 });
    await settle(SOON);
    expect(stateOf(all)).toEqual({ catalogue: 'ready', charts: 'ready', version: 2 });
    expect(all.store.getState().dates.trending).toBe('2026-12-25');
  });

  it('is not needed before a page is open', async () => {
    const { site, engines } = setup();
    await settle(LOOK_EVERY_MS);
    expect(site.asked).toEqual([]);
    expect(engines).toEqual([]);
  });

  it('is taken from the device the next time, and the site is asked every three hours', async () => {
    const all = setup();
    all.store.getState().start();
    await settle();
    all.site.asked.length = 0;
    const store = all.reopen();
    store.getState().start();
    await settle();
    expect(store.getState()).toMatchObject({ catalogue: 'ready', charts: 'ready', version: 1 });
    expect(await firstTitles({ store })).toContain('Thornwood');
    expect(all.site.asked).toEqual([]);
    await settle(LOOK_EVERY_MS - 1);
    expect(all.site.asked).toEqual([]);
    await settle(1);
    // Two stores are open: each looks, neither downloads the catalogue or the chart again.
    expect(new Set(all.site.asked)).toEqual(
      new Set(['HEAD /v1/books.json', 'HEAD /v1/charts/it.json', 'GET /v1/trending.json']),
    );
    expect(store.getState().version).toBe(1);
  });

  it('on the device is shown while the site is asked, and without a connection', async () => {
    const all = setup();
    all.store.getState().start();
    await settle();
    await settle(LOOK_EVERY_MS);
    all.site.gate = new Promise(() => undefined);
    const store = all.reopen();
    vi.setSystemTime(MORNING + 9 * HOUR);
    store.getState().start();
    await settle();
    expect(await firstTitles({ store })).toContain('Thornwood');
    expect(store.getState().catalogue).toBe('ready');
    // The site never answers: given up after a while, and nothing has changed for the pages.
    const { version } = store.getState();
    await settle(60_000);
    expect(store.getState()).toMatchObject({ catalogue: 'ready', charts: 'ready', version });
  });

  it('that is newer replaces the old, and the pages are told', async () => {
    const all = setup();
    all.store.getState().start();
    await settle();
    const newer = catalogueOf([
      ...TEST_BOOKS,
      { work: 77, title: 'Just Out', author: 'New Name', readers: 99, like: [[1, 35]] },
    ]);
    all.site.files['/v1/books.json'] = { ...newer, made: '2027-01-05' };
    expect(await firstTitles(all)).not.toContain('Just Out');
    await settle(LOOK_EVERY_MS + SOON);
    expect(stateOf(all).version).toBe(2);
    expect(all.store.getState().dates.catalogue).toBe('2027-01-05');
    expect(await firstTitles(all)).toContain('Just Out');
  });

  it('that was made again on the same day is announced too', async () => {
    const all = setup();
    all.store.getState().start();
    await settle();
    const chart = testCharts('it');
    all.site.files['/v1/charts/it.json'] = {
      ...chart,
      books: chart.books.map((each) => ({ ...each, title: each.title.toUpperCase() })),
    };
    await settle(LOOK_EVERY_MS + SOON);
    expect(stateOf(all).version).toBe(2);
    expect(await firstTitles(all, 'charts')).toContain('PAPER BOATS');
  });

  it('is asked for again after the clock was set back', async () => {
    const all = setup();
    all.store.getState().start();
    await settle();
    all.site.asked.length = 0;
    vi.setSystemTime(MORNING - 48 * HOUR);
    all.reopen().getState().start();
    await settle();
    expect(all.site.asked).toContain('HEAD /v1/books.json');
  });

  it('is looked for when the reader comes back to the page, if it is time', async () => {
    const all = setup();
    all.store.getState().start();
    await settle();
    all.site.asked.length = 0;
    // The page was in the background, where timers may stand still.
    vi.setSystemTime(MORNING + HOUR);
    all.returnToPage();
    await settle();
    expect(all.site.asked).toEqual([]);
    vi.setSystemTime(MORNING + 4 * HOUR);
    all.returnToPage();
    await settle();
    expect(all.site.asked).toContain('HEAD /v1/books.json');
  });

  it.each([
    ['of another format', { ...testCatalogue(), format: 2 }],
    ['damaged', 'no catalogue'],
  ])('on the device that is %s counts as none', async (_, content) => {
    const caches = memoryCaches();
    const cache = await caches.open('bookshelf-discover');
    const address = `${SITE}/v1/books.json`;
    await cache.put(address, new Response(JSON.stringify(content)));
    const look = { looked: MORNING - 1000, downloaded: MORNING - 1000, etag: null };
    await cache.put(`${address}?look`, new Response(JSON.stringify(look)));
    const all = setup({ caches });
    all.store.getState().start();
    await settle();
    expect(all.site.asked).toContain('GET /v1/books.json');
    expect(stateOf(all)).toMatchObject({ catalogue: 'ready' });
    expect(await firstTitles(all)).toContain('Thornwood');
  });

  it('of the site that is not valid does not replace what there is', async () => {
    const all = setup();
    all.store.getState().start();
    await settle();
    all.site.files['/v1/books.json'] = { format: 9 };
    await settle(LOOK_EVERY_MS);
    expect(stateOf(all)).toEqual({ catalogue: 'ready', charts: 'ready', version: 1 });
    const store = all.reopen();
    store.getState().start();
    await settle();
    expect(await firstTitles({ store })).toContain('Thornwood');
  });

  it('works where nothing can be kept', async () => {
    const all = setup({ caches: null });
    all.store.getState().start();
    await settle();
    expect(stateOf(all)).toEqual({ catalogue: 'ready', charts: 'ready', version: 1 });
    expect(await firstTitles(all)).toContain('Thornwood');
  });
});

describe('without a connection', () => {
  it('and without a copy the page is told, and can try again', async () => {
    const all = setup();
    all.site.isOffline = true;
    all.store.getState().start();
    const feed = all.store.getState().feed(ALL, 10);
    await settle();
    // There may be something to say without the files: the reader's own list. Here there is not.
    expect(await feed).toEqual({ shelves: [] });
    expect(stateOf(all)).toMatchObject({ catalogue: 'failed', charts: 'failed' });
    all.site.isOffline = false;
    all.store.getState().retry();
    expect(stateOf(all)).toMatchObject({ catalogue: 'loading', charts: 'loading' });
    const again = all.store.getState().feed(ALL, 10);
    await settle();
    expect(stateOf(all)).toMatchObject({ catalogue: 'ready', charts: 'ready' });
    expect((await again).shelves.length).toBeGreaterThan(0);
  });

  it('another page or the connection tries again by itself', async () => {
    const all = setup();
    all.site.isOffline = true;
    const stop = all.store.getState().start();
    await settle();
    expect(stateOf(all).catalogue).toBe('failed');
    all.site.isOffline = false;
    all.returnToPage();
    await settle(SOON);
    expect(stateOf(all)).toMatchObject({ catalogue: 'ready', charts: 'ready' });
    stop();
  });

  it('a page that is opened again tries again, and its first question waits for it', async () => {
    const all = setup();
    all.site.isOffline = true;
    const stop = all.store.getState().start();
    await settle();
    stop();
    all.site.isOffline = false;
    all.store.getState().start();
    const feed = all.store.getState().feed(ALL, 10);
    await settle();
    expect((await feed).shelves.length).toBeGreaterThan(0);
  });

  it('to the chart only, the rest works', async () => {
    const all = setup();
    const chart = all.site.files['/v1/charts/it.json'];
    delete all.site.files['/v1/charts/it.json'];
    delete all.site.files['/v1/trending.json'];
    all.store.getState().start();
    await settle();
    expect(stateOf(all)).toMatchObject({ catalogue: 'ready', charts: 'failed' });
    expect(await firstTitles(all)).toContain('Thornwood');
    const { version } = stateOf(all);
    all.site.files['/v1/charts/it.json'] = chart;
    all.site.asked.length = 0;
    all.store.getState().retry();
    await settle(SOON);
    expect(stateOf(all)).toMatchObject({ catalogue: 'ready', charts: 'ready' });
    expect(stateOf(all).version).toBeGreaterThan(version);
    // What is there is neither asked for nor read again.
    expect(all.site.asked).not.toContain('GET /v1/books.json');
    expect(all.engines[0]!.loaded.filter((file) => file === 'catalogue')).toHaveLength(1);
    expect(await firstTitles(all, 'charts')).toContain('Paper Boats');
  });
});

describe('the reader', () => {
  const open = async () => {
    const all = setup();
    all.store.getState().start();
    await settle();
    await settle(SOON);
    return all;
  };

  it('is passed on as soon as the library is loaded', async () => {
    const all = setup({ status: 'loading', books: [] });
    all.store.getState().start();
    const feed = all.store.getState().shelf('series', ALL, 10);
    await settle();
    expect(all.engines[0]!.readers).toEqual([]);
    all.library.setState({ status: 'ready', books: [SALT] });
    await settle();
    expect(titles((await feed).books)).toEqual(['The Glass Harbour']);
    expect(all.engines[0]!.readers).toHaveLength(1);
  });

  it('is followed: books, hidden books, language', async () => {
    const all = await open();
    expect(await firstTitles(all)).toContain('Thornwood');
    const next = async (change: () => void) => {
      const { version } = stateOf(all);
      change();
      await settle(SOON);
      return stateOf(all).version - version;
    };
    expect(await next(() => all.setBooks([SALT, LUND]))).toBe(1);
    expect(titles((await all.store.getState().shelf('series', ALL, 9)).books)).toContain(
      'The Silent Ferry',
    );
    const hidden = { key: 'OL4W', title: 'Thornwood', author: 'Edwin Marsh' };
    expect(await next(() => all.prefs.getState().hide(hidden))).toBe(1);
    expect(await firstTitles(all)).not.toContain('Thornwood');
    expect(await next(() => all.prefs.getState().unhide('OL4W'))).toBe(1);
    expect(await firstTitles(all)).toContain('Thornwood');
    expect(await next(() => all.language.setState({ active: 'it-IT' }))).toBe(1);
    expect(await firstTitles(all)).toContain('Una mappa di fiumi silenziosi');
  });

  it('is passed on soon also after the clock was set back', async () => {
    const all = await open();
    vi.setSystemTime(MORNING - 5 * HOUR);
    all.setBooks([SALT, LUND]);
    await settle(SOON);
    expect(all.engines[0]!.readers.at(-1)!.books).toHaveLength(2);
  });

  it('is the same after a change that says nothing about them', async () => {
    const all = await open();
    all.setBooks([
      Object.assign(Book.empty(), SALT, { hasCover: true, notes: 'lent to a friend' }),
    ]);
    await settle(SOON);
    all.prefs.getState().setStartPage(true);
    await settle(SOON);
    expect(stateOf(all).version).toBe(1);
    expect(all.engines[0]!.readers).toHaveLength(1);
  });

  it('is passed on a few times only while an import adds two thousand books', async () => {
    const all = await open();
    const books = [SALT];
    for (let i = 0; i < 2000; i++) {
      books.push(book(100 + i, `Imported ${i}`, 'Somebody'));
      all.setBooks([...books]);
      await settle(1);
    }
    await settle(SOON);
    const { readers } = all.engines[0]!;
    // In two seconds.
    expect(readers.length).toBeLessThanOrEqual(7);
    expect(readers.at(-1)!.books).toHaveLength(2001);
  });

  it('is up to date in every answer, also right after a change', async () => {
    const all = await open();
    const hidden = { key: 'OL4W', title: 'Thornwood', author: 'Edwin Marsh' };
    all.prefs.getState().hide(hidden);
    const answer = firstTitles(all);
    await settle();
    expect(await answer).not.toContain('Thornwood');
    all.language.setState({ active: 'it-IT' });
    const inItalian = firstTitles(all);
    await settle();
    expect(await inItalian).toContain('Una mappa di fiumi silenziosi');
  });

  it('is looked at once more after a change that was taken back, not with every question', async () => {
    const all = await open();
    all.prefs.getState().hide({ key: 'OL4W', title: 'Thornwood', author: 'Edwin Marsh' });
    all.prefs.getState().unhide('OL4W');
    await firstTitles(all);
    expect(all.engines[0]!.readers).toHaveLength(1);
    const looks = all.trashed.mock.calls.length;
    // Whenever the reader is put together, that begins with the day.
    const day = vi.spyOn(Date.prototype, 'getFullYear');
    await firstTitles(all);
    await firstTitles(all);
    expect(day).not.toHaveBeenCalled();
    expect(all.trashed).toHaveBeenCalledTimes(looks);
  });

  it('has a trash, which is read once for each load of the library', async () => {
    const all = await open();
    expect(all.trashed).toHaveBeenCalledTimes(1);
    all.language.setState({ active: 'de-DE' });
    await settle(SOON);
    expect(all.trashed).toHaveBeenCalledTimes(1);
    all.trashed.mockResolvedValue([{ title: 'Thornwood', author: 'Edwin Marsh', olid: null }]);
    all.setBooks([SALT]);
    await settle(SOON);
    expect(all.trashed).toHaveBeenCalledTimes(2);
    expect(await firstTitles(all)).not.toContain('Thornwood');
    // It cannot be read: better than no page, and it is tried again the next time.
    all.trashed.mockRejectedValueOnce(new Error('locked'));
    all.setBooks([SALT, LUND]);
    await settle(SOON);
    expect(await firstTitles(all)).toContain('Thornwood');
    all.language.setState({ active: 'it-IT' });
    await settle(SOON);
    expect(await firstTitles(all)).not.toContain('Thornwood');
  });

  it('gets the suggestions of the new day after midnight', async () => {
    const all = await open();
    expect(all.engines[0]!.readers.at(-1)!.today).toBe('2026-12-25');
    await settle(14 * HOUR - 2 * SOON);
    const { version } = stateOf(all);
    expect(all.engines[0]!.readers.at(-1)!.today).toBe('2026-12-25');
    await settle(3 * SOON);
    expect(all.engines[0]!.readers.at(-1)!.today).toBe('2026-12-26');
    expect(stateOf(all).version).toBe(version + 1);
  });
});

describe('the country', () => {
  const open = async () => {
    const all = setup();
    all.store.getState().start();
    await settle();
    return all;
  };

  it('is the chosen one, else the browser’s', async () => {
    const all = setup();
    all.prefs.getState().setCountry('fr');
    const store = all.reopen();
    expect(store.getState().country).toBe('fr');
    store.getState().start();
    await settle();
    expect(all.site.asked).toContain('GET /v1/charts/fr.json');
    // One that has no chart any more.
    all.prefs.getState().setCountry('zz');
    expect(all.reopen().getState().country).toBe('it');
  });

  it('changes the chart, and shows none of the old one meanwhile', async () => {
    const all = await open();
    let release = () => {};
    all.site.gate = new Promise((resolve) => (release = resolve));
    all.prefs.getState().setCountry('fr');
    expect(all.store.getState()).toMatchObject({ country: 'fr', charts: 'loading' });
    await settle();
    // The pages keep what they show until there is something new.
    expect(stateOf(all).version).toBe(1);
    release();
    await settle(SOON);
    expect(stateOf(all)).toEqual({ catalogue: 'ready', charts: 'ready', version: 2 });
    expect(all.store.getState().dates.charts).toBe('2026-12-24');
    // Back again: from the device.
    all.site.asked.length = 0;
    all.prefs.getState().setCountry('it');
    await settle();
    expect(stateOf(all)).toEqual({ catalogue: 'ready', charts: 'ready', version: 3 });
    expect(all.site.asked).toEqual([]);
  });

  it('that has no chart takes the old one off the page', async () => {
    const all = await open();
    all.prefs.getState().setCountry('es');
    await settle();
    expect(stateOf(all)).toEqual({ catalogue: 'ready', charts: 'failed', version: 2 });
    expect(await firstTitles(all, 'charts')).toEqual([]);
  });

  it('that was changed while no page was open is the one that is shown', async () => {
    const all = setup();
    const close = all.store.getState().start();
    await settle();
    close();
    // Settings were restored from a backup, and the engine still lives.
    all.prefs.getState().setCountry('fr');
    all.store.getState().start();
    await settle(SOON);
    expect(all.store.getState()).toMatchObject({ country: 'fr', charts: 'ready' });
    expect(all.store.getState().dates.charts).toBe('2026-12-24');
  });

  it('that was changed and changed back while its chart was read has it all the same', async () => {
    const all = setup();
    const { store, prefs, site } = all;
    site.slow['/v1/charts/it.json'] = 5000;
    store.getState().start();
    await settle(4999);
    // The engine takes a while to read it: both changes come before it has answered.
    const engine = all.engines[0]!;
    const { load } = engine;
    engine.load = async (file, bytes) => {
      const isValid = await load(file, bytes);
      await new Promise((then) => setTimeout(then, 100));
      return isValid;
    };
    await settle(1);
    await settle(50);
    prefs.getState().setCountry('fr');
    prefs.getState().setCountry('it');
    await settle(20_000);
    expect(store.getState()).toMatchObject({ country: 'it', charts: 'ready' });
    expect(store.getState().dates.charts).toBe('2026-12-25');
  });

  it('that was changed again does not get the chart of the one before', async () => {
    const all = await open();
    let release = () => {};
    all.site.gate = new Promise((resolve) => (release = resolve));
    all.prefs.getState().setCountry('fr');
    await settle();
    all.prefs.getState().setCountry('it');
    await settle();
    release();
    await settle();
    expect(all.store.getState()).toMatchObject({ country: 'it', charts: 'ready' });
    expect(all.store.getState().dates.charts).toBe('2026-12-25');
    expect(all.engines[0]!.loaded).not.toContain('fr');
  });
});

describe('the engine', () => {
  it('ends a while after the last page has closed, and comes back without a word', async () => {
    const all = setup();
    const { store, engines } = all;
    const [one, other] = [store.getState().start(), store.getState().start()];
    await settle();
    one();
    one();
    await settle(2 * END_AFTER_MS);
    expect(engines[0]!.isEnded).toBe(false);
    other();
    await settle(END_AFTER_MS - 1);
    expect(engines[0]!.isEnded).toBe(false);
    // A page that opens in time finds it as it was.
    const again = store.getState().start();
    await settle(END_AFTER_MS);
    expect(engines).toHaveLength(1);
    again();
    await settle(END_AFTER_MS);
    expect(engines[0]!.isEnded).toBe(true);
    const before = stateOf(all);
    all.site.asked.length = 0;
    store.getState().start();
    expect(await Promise.all([firstTitles(all), settle()])).toBeTruthy();
    expect(engines).toHaveLength(2);
    expect(stateOf(all)).toEqual(before);
    expect(all.site.asked).toEqual([]);
  });

  it('follows the library as long as one of several pages is open', async () => {
    const all = setup();
    const subscribe = vi.spyOn(all.library, 'subscribe');
    const [one, other] = [all.store.getState().start(), all.store.getState().start()];
    await settle();
    expect(subscribe).toHaveBeenCalledTimes(1);
    one();
    all.setBooks([SALT, LUND]);
    await settle(SOON);
    expect(stateOf(all).version).toBe(2);
    other();
    all.setBooks([SALT]);
    await settle(SOON);
    expect(stateOf(all).version).toBe(2);
  });

  it('does not end while the catalogue is still on its way', async () => {
    const all = setup({ stalledMs: 10 * END_AFTER_MS });
    all.site.slow['/v1/books.json'] = 1.5 * END_AFTER_MS;
    const stop = all.store.getState().start();
    await settle(1000);
    stop();
    await settle(1.5 * END_AFTER_MS);
    expect(all.engines[0]!.isEnded).toBe(false);
    expect(stateOf(all).catalogue).toBe('ready');
    await settle(END_AFTER_MS);
    expect(all.engines[0]!.isEnded).toBe(true);
  });

  it('does not end where the catalogue would have to be downloaded again', async () => {
    const all = setup({ caches: null });
    const stop = all.store.getState().start();
    await settle();
    stop();
    await settle(5 * END_AFTER_MS);
    expect(all.engines[0]!.isEnded).toBe(false);
  });

  it('knows what has changed while no page was open', async () => {
    const all = setup();
    const stop = all.store.getState().start();
    await settle();
    stop();
    all.setBooks([SALT, LUND]);
    await settle(SOON);
    expect(all.engines[0]!.readers).toHaveLength(1);
    all.store.getState().start();
    const answer = all.store.getState().shelf('series', ALL, 9);
    await settle();
    expect(titles((await answer).books)).toContain('The Silent Ferry');
    expect(all.engines[0]!.readers).toHaveLength(2);
  });

  it('that crashes after it worked is replaced, and the questions are answered', async () => {
    const all = setup();
    all.store.getState().start();
    await settle();
    await firstTitles(all);
    const before = stateOf(all);
    const asked = firstTitles(all);
    all.engines[0]!.crash();
    await settle();
    expect(await asked).toContain('Thornwood');
    expect(all.engines).toHaveLength(2);
    expect(stateOf(all)).toEqual(before);
  });

  it('that crashes at once is not tried for ever: the page is told and can try again', async () => {
    const all = setup();
    all.site.gate = new Promise(() => undefined);
    all.store.getState().start();
    const onRefused = vi.fn();
    all.store.getState().feed(ALL, 9).catch(onRefused);
    await settle();
    all.engines[0]!.crash();
    // At once, not when the download that nobody needs any more has ended.
    await settle();
    expect(onRefused).toHaveBeenCalledTimes(1);
    await settle(60_000);
    expect(all.engines).toHaveLength(1);
    expect(stateOf(all)).toMatchObject({ catalogue: 'failed', charts: 'failed' });
    await expect(all.store.getState().feed(ALL, 9)).rejects.toThrow('stopped');
    expect(all.engines).toHaveLength(1);
    all.site.gate = Promise.resolve();
    all.store.getState().retry();
    await settle();
    expect(all.engines).toHaveLength(2);
    expect(stateOf(all)).toMatchObject({ catalogue: 'ready', charts: 'ready' });
    expect(await firstTitles(all)).toContain('Thornwood');
  });
});

describe('discoverStoreOf', () => {
  it('gives an open library one store', () => {
    const { library, prefs, language } = setup();
    const lib = { db: {} } as Parameters<typeof discoverStoreOf>[1];
    const app = { library, discoverPrefs: prefs };
    const store = discoverStoreOf(app, lib, language);
    expect(discoverStoreOf(app, lib, language)).toBe(store);
    expect(discoverStoreOf({ ...app }, lib, language)).not.toBe(store);
  });
});
