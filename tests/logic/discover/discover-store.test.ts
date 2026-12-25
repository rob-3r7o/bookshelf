import { afterEach, describe, expect, it, vi } from 'vitest';
import { createStore } from 'zustand/vanilla';
import { createDataFiles } from '../../../src/logic/discover/data-files';
import { createDiscoverPrefs } from '../../../src/logic/discover/discover-prefs';
import { createDiscoverStore } from '../../../src/logic/discover/discover-store';
import type { LibraryState } from '../../../src/logic/cubit/book-cubit';
import type { LanguageState } from '../../../src/logic/language-store';
import { testCatalogue, testCharts, testTrending } from '../../helpers/discover-data';
import { ALL } from '../../helpers/discover-reader';

afterEach(() => vi.restoreAllMocks());

describe('the store of Discover', () => {
  it('gets the files and answers from them', async () => {
    const files: Record<string, unknown> = {
      'https://data.example/v1/books.json': testCatalogue(),
      'https://data.example/v1/charts/it.json': testCharts('it'),
      'https://data.example/v1/trending.json': testTrending(),
    };
    const fetch = vi.fn((url: string) =>
      Promise.resolve(files[url] ? Response.json(files[url]) : new Response('no', { status: 404 })),
    );
    const store = createDiscoverStore({
      library: createStore<LibraryState>(
        () => ({ status: 'ready', books: [], committedLoadId: 1 }) as unknown as LibraryState,
      ),
      prefs: createDiscoverPrefs({ storage: null, warn: () => undefined }),
      language: createStore<LanguageState>(() => ({ active: 'it-IT' }) as unknown as LanguageState),
      trashed: () => Promise.resolve([]),
      files: createDataFiles({ url: 'https://data.example', fetch, caches: undefined }),
      browserLanguages: () => ['it-IT'],
    });
    expect(store.getState()).toMatchObject({
      catalogue: 'loading',
      charts: 'loading',
      country: 'it',
    });
    const stop = store.getState().start();
    const { shelves } = await store.getState().feed(ALL, 10);
    expect(shelves.map(({ id }) => id)).toContain('foryou');
    await vi.waitFor(() => expect(store.getState().charts).toBe('ready'));
    expect(store.getState().catalogue).toBe('ready');
    expect((await store.getState().feed(ALL, 10)).shelves.map(({ id }) => id)).toContain('charts');
    stop();
  });
});
