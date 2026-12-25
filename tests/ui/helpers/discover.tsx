// The pages of Discover as the app shows them, with the real store and engine, over a library in
// memory and the made-up files of tests/helpers/discover-data.ts. Nothing reaches the network.
import { act, render, screen } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { vi } from 'vitest';
import { createThemeBloc } from '../../../src/logic/bloc/theme-bloc/theme-bloc';
import { createDataFiles } from '../../../src/logic/discover/data-files';
import { createDiscoverStore } from '../../../src/logic/discover/discover-store';
import { createLanguageStore } from '../../../src/logic/language-store';
import type { BookInit } from '../../../src/model/book';
import { Repository } from '../../../src/resources/repository';
import { trashedBooks } from '../../../src/resources/trashed-books';
import { appRoutes } from '../../../src/ui/app-shell/app-routes';
import { AppLibraryContext, AppStoresContext } from '../../../src/ui/app-shell/app-stores';
import { ShortcutsProvider } from '../../../src/ui/app-shell/shortcuts-provider';
import { SnackbarProvider } from '../../../src/ui/app-shell/snackbar-provider';
import { DiscoverStoreContext } from '../../../src/ui/discover-screen/use-discover';
import { ThemeStoreContext } from '../../../src/ui/theme-context';
import {
  DATA_DAY,
  testCatalogue,
  testCharts,
  testTrending,
  TEST_BOOKS,
} from '../../helpers/discover-data';
import { memoryLibrary } from '../../helpers/library';
import { stubStores } from './app-harness';
import { BookStatus, makeBook } from './books';

// Loaded first, so that no test waits for a cold import.
await import('../../../src/ui/discover-screen/discover-pages');
await import('../../../src/logic/discover/engine');

const SITE = 'https://data.example/v1/';

/** The book of this work in the made-up catalogue, finished, as the reader's own. */
export function own(work: number, extra: Partial<BookInit> = {}): Partial<BookInit> {
  const { title, author } = TEST_BOOKS.find((each) => each.work === work)!;
  return {
    title,
    author: Array.isArray(author) ? author.join(', ') : author,
    status: BookStatus.read,
    ...extra,
  };
}
/** Somebody who loves The Salt Crown. */
export const FANTASY_READER = [own(1, { rating: 50 })];

export interface Site {
  /** What the data site has; a file that is not here is answered with 404, a promise is waited for. */
  files: Record<string, unknown>;
  /** Nothing can be reached: neither the data site nor Open Library or Apple. */
  isDown: boolean;
  /** Descriptions, by the address that is asked for them; an `Error` is answered with 500. */
  others: Record<string, unknown>;
  /** No answer comes before this. */
  wait: Promise<void>;
  asked: string[];
}

export async function openDiscover(
  path: string,
  {
    books = FANTASY_READER,
    hidden = [],
    isDown = false,
    files = {},
    others = {},
    wait = Promise.resolve(),
  }: {
    books?: Partial<BookInit>[];
    hidden?: { key: string; title: string; author: string }[];
  } & Partial<Omit<Site, 'asked'>> = {},
) {
  const site: Site = {
    files: {
      'books.json': testCatalogue(),
      'charts/it.json': testCharts('it'),
      'trending.json': testTrending(),
      ...files,
    },
    others,
    isDown,
    wait,
    asked: [],
  };
  const fetch = vi.fn(async (input: string | URL | Request) => {
    const url = input instanceof Request ? input.url : String(input);
    site.asked.push(url);
    await site.wait;
    if (site.isDown) throw new TypeError('Failed to fetch');
    const file = await (url.startsWith(SITE)
      ? site.files[url.slice(SITE.length)]
      : site.others[url]);
    if (file instanceof Error) return new Response(file.message, { status: 500 });
    return file === undefined ? new Response('no', { status: 404 }) : Response.json(file);
  });
  vi.stubGlobal('fetch', fetch);

  const lib = await memoryLibrary();
  const repo = new Repository(lib);
  for (const book of books) await repo.insertBook(makeBook(0, book).copyWith({ id: null }));
  const stores = stubStores(lib);
  stores.library.getState().start();
  await stores.library.getState().load();
  for (const book of hidden) stores.discoverPrefs.getState().hide(book);

  const store = createDiscoverStore({
    library: stores.library,
    prefs: stores.discoverPrefs,
    language: createLanguageStore({
      storage: null,
      warn: () => undefined,
      browserLanguages: () => [],
    }),
    trashed: () => trashedBooks(lib.db),
    files: createDataFiles({ url: 'https://data.example', fetch, caches: undefined }),
    now: () => Date.parse(`${DATA_DAY}T12:00:00`),
    browserLanguages: () => ['it-IT'],
  });
  const router = createMemoryRouter(appRoutes, { initialEntries: [path] });
  const view = render(
    <SnackbarProvider>
      <ShortcutsProvider isMac={false}>
        <AppLibraryContext.Provider value={lib}>
          <AppStoresContext.Provider value={stores}>
            <ThemeStoreContext.Provider
              value={createThemeBloc({ storage: null, warn: () => undefined })}
            >
              <DiscoverStoreContext.Provider value={store}>
                <RouterProvider router={router} />
              </DiscoverStoreContext.Provider>
            </ThemeStoreContext.Provider>
          </AppStoresContext.Provider>
        </AppLibraryContext.Provider>
      </ShortcutsProvider>
    </SnackbarProvider>,
  );
  /** `?genre=crime` as the page has it now. */
  const address = () => router.state.location.pathname + router.state.location.search;
  const go = (to: string | number) =>
    act(async () => {
      await (typeof to === 'number' ? router.navigate(to) : router.navigate(to));
    });
  return { ...view, router, stores, store, repo, site, address, go };
}

/** The titles of the cards in an element, in their order. */
export const titlesIn = (el: HTMLElement): string[] =>
  [...el.querySelectorAll('.card-link')].map((link) => link.textContent);
export const shelfTitles = (id: string): string[] => titlesIn(screen.getByTestId(`shelf-${id}`));
/** Which shelves the page has, in their order. */
export const shelvesOf = (container: HTMLElement): string[] =>
  [...container.querySelectorAll('section[data-testid^="shelf-"]')].map((shelf) =>
    shelf.getAttribute('data-testid')!.slice('shelf-'.length),
  );
/** The card of a book in an element. */
export const cardIn = (el: HTMLElement, title: string): HTMLElement => {
  const card = [...el.querySelectorAll<HTMLElement>('[data-book]')].find(
    (each) => each.querySelector('.card-link')?.textContent === title,
  );
  if (card === undefined) throw new Error(`No card of ${title}`);
  return card;
};
