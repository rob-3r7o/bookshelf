// The route table (plans/phase-2.md, contract 6). Screens that arrive in later tasks are
// placeholders; their routes and URL shapes are final.
import type { ComponentType } from 'react';
import { createBrowserRouter, replace, type RouteObject } from 'react-router';
import { HomeRoute } from '../welcome-screen/home-route';
import { AppShell } from './app-shell';
import { BookScreen } from '../book-screen/book-screen';
import { SearchPage } from '../search-page/search-page';
import { LoadingText } from './loading-text';
import { ScreenError } from './screen-error';
import { openLibrarySearchPath, type SimilarKind } from './routes';
import { loadScreen } from './screen-load-error';
import { NotFoundScreen } from './route-placeholders';

/** The book form is large and not needed to show the library, so it loads apart. */
const loadBookForm = () => import('../add-book-screen/add-book-screen');
const bookForm = (screen: 'NewBookScreen' | 'EditBookScreen' | 'DuplicateBookScreen') => ({
  hydrateFallbackElement: <LoadingText text="bookshelf_loading" />,
  lazy: async () => ({ Component: (await loadScreen(loadBookForm))[screen] }),
});

/** So are the statistics, which are one tap away from the start on a phone. */
const loadStatistics = () => import('../statistics-screen/statistics-screen');

/** So is Settings, which is visited rarely. */
const loadSettings = () => import('../settings-screen/settings-screen');

/** So are the searches in Open Library, with all that reads its answers. */
const loadOlSearch = () => import('../search-ol-screen/search-ol-route');
const loadOlEditions = () => import('../search-ol-editions-screen/search-ol-editions-screen');

/** And how Home is sorted and shown: only the library itself has to be there at once. */
const loadSortSheet = () => import('../home-screen/sort-bottom-sheet/sort-bottom-sheet');
const loadDisplay = () => import('../display-screen/display-screen');

/** And what looks for a book in the words that another app shares. */
const loadSharedText = () => import('../../logic/open-library/shared-text');

/** Discover brings its own texts and most of what is known about books. */
const loadDiscover = () => import('../discover-screen/discover-pages');
const discoverPage = (path: string, page: keyof Awaited<ReturnType<typeof loadDiscover>>) => ({
  path: `discover${path}`,
  hydrateFallbackElement: <LoadingText text="bookshelf_loading" />,
  lazy: async () => ({ Component: (await loadScreen(loadDiscover))[page] }),
});

/** The trash is opened rarely. */
const loadTrash = () => import('../trash-screen/trash-screen');

/** The books of a tag, an author …; it knows the names of the genres, which the first script does not. */
const loadSimilarBooks = () => import('../similiar-books-screen/similiar-books-screen');
const similarBooks = (kind: SimilarKind): RouteObject => ({
  path: `similar/${kind}/:value`,
  hydrateFallbackElement: <LoadingText text="bookshelf_loading_books" />,
  lazy: async () => {
    const { SimilarBooksScreen } = await loadScreen(loadSimilarBooks);
    return { element: <SimilarBooksScreen kind={kind} /> };
  },
});

const loadAccountPages = () => import('../settings-screen/account-pages');

/** The screens under Settings are visited rarely, so each loads when first opened. */
const settingsScreen = (path: string, load: () => Promise<ComponentType>): RouteObject => ({
  path: `settings/${path}`,
  hydrateFallbackElement: <LoadingText text="bookshelf_loading" />,
  lazy: async () => ({ Component: await loadScreen(load) }),
});

export const appRoutes: RouteObject[] = [
  {
    element: <AppShell />,
    // Inside the shell, so that the navigation stays usable when a screen fails.
    children: [
      {
        errorElement: <ScreenError />,
        children: [
          { index: true, element: <HomeRoute /> },
          { path: 'book/new', ...bookForm('NewBookScreen') },
          { path: 'book/:id', element: <BookScreen /> },
          { path: 'book/:id/edit', ...bookForm('EditBookScreen') },
          { path: 'book/:id/duplicate', ...bookForm('DuplicateBookScreen') },
          { path: 'search', element: <SearchPage /> },
          {
            path: 'add/search',
            hydrateFallbackElement: <LoadingText text="bookshelf_loading" />,
            lazy: async () => ({ Component: (await loadScreen(loadOlSearch)).SearchOlRoute }),
          },
          {
            path: 'add/share',
            hydrateFallbackElement: <LoadingText text="bookshelf_loading" />,
            loader: async ({ request }) => {
              const { sharedSearch } = await loadScreen(loadSharedText);
              const { searchParams } = new URL(request.url);
              return replace(openLibrarySearchPath(sharedSearch(searchParams) ?? {}));
            },
          },
          {
            path: 'add/share-cover',
            hydrateFallbackElement: <LoadingText text="bookshelf_loading" />,
            lazy: async () => ({
              Component: (
                await loadScreen(() => import('../share-cover-screen/share-cover-screen'))
              ).ShareCoverScreen,
            }),
          },
          {
            path: 'add/work/:work/editions',
            hydrateFallbackElement: <LoadingText text="bookshelf_loading" />,
            lazy: async () => ({
              Component: (await loadScreen(loadOlEditions)).SearchOlEditionsScreen,
            }),
          },
          discoverPage('', 'DiscoverScreen'),
          discoverPage('/shelf/:shelf', 'ShelfScreen'),
          discoverPage('/book/:key', 'DiscoverBookScreen'),
          discoverPage('/hidden', 'HiddenBooksScreen'),
          discoverPage('/about', 'AboutDiscoverScreen'),
          {
            path: 'trash',
            hydrateFallbackElement: <LoadingText text="bookshelf_loading_books" />,
            lazy: async () => ({ Component: (await loadScreen(loadTrash)).TrashScreen }),
          },
          similarBooks('tag'),
          similarBooks('author'),
          similarBooks('publisher'),
          similarBooks('series'),
          similarBooks('genre'),
          {
            path: 'series',
            hydrateFallbackElement: <LoadingText text="bookshelf_loading_books" />,
            lazy: async () => ({
              Component: (await loadScreen(() => import('../series-screen/series-screen')))
                .SeriesScreen,
            }),
          },
          {
            path: 'quotes',
            hydrateFallbackElement: <LoadingText text="bookshelf_loading" />,
            lazy: async () => ({
              Component: (await loadScreen(() => import('../quotes-screen/quotes-screen')))
                .QuotesScreen,
            }),
          },
          {
            path: 'display',
            hydrateFallbackElement: <LoadingText text="bookshelf_loading" />,
            lazy: async () => ({ Component: (await loadScreen(loadDisplay)).DisplayScreen }),
          },
          {
            path: 'statistics',
            hydrateFallbackElement: <LoadingText text="bookshelf_stats_loading" />,
            lazy: async () => ({
              Component: (await loadScreen(loadStatistics)).StatisticsScreen,
            }),
          },
          {
            path: 'statistics/year/:year',
            hydrateFallbackElement: <LoadingText text="bookshelf_stats_loading" />,
            lazy: async () => ({
              Component: (
                await loadScreen(() => import('../year-summary-screen/year-summary-screen'))
              ).YearSummaryScreen,
            }),
          },
          {
            path: 'settings',
            hydrateFallbackElement: <LoadingText text="bookshelf_loading" />,
            lazy: async () => ({ Component: (await loadScreen(loadSettings)).SettingsScreen }),
          },
          settingsScreen(
            'lists-order',
            async () =>
              (await import('../settings-screen/set-book-lists-order-screen'))
                .SetBookListsOrderScreen,
          ),
          settingsScreen(
            'default-tags',
            async () =>
              (await import('../settings-screen/set-default-book-tags-screen'))
                .SetDefaultBookTagsScreen,
          ),
          settingsScreen(
            'missing-covers',
            async () =>
              (await import('../settings-screen/download-missing-covers-screen'))
                .DownloadMissingCoversScreen,
          ),
          settingsScreen(
            'missing-genres',
            async () =>
              (await import('../settings-screen/find-missing-genres-screen'))
                .FindMissingGenresScreen,
          ),
          settingsScreen(
            'backup',
            async () =>
              (await import('../settings-screen/settings-backup-screen')).SettingsBackupScreen,
          ),
          settingsScreen(
            'appearance',
            async () =>
              (await import('../settings-screen/settings-apperance-screen'))
                .SettingsApperanceScreen,
          ),
          settingsScreen(
            'accent',
            async () =>
              (await import('../settings-screen/settings-accent-screen')).SettingsAccentScreen,
          ),
          settingsScreen(
            'licences',
            async () =>
              (await import('../settings-screen/settings-licences-screen')).SettingsLicencesScreen,
          ),
          settingsScreen(
            'diagnostics',
            async () =>
              (await import('../settings-screen/settings-diagnostics-screen'))
                .SettingsDiagnosticsScreen,
          ),
          settingsScreen('account', async () => (await loadAccountPages()).SettingsAccountScreen),
          settingsScreen('privacy', async () => (await loadAccountPages()).SettingsPrivacyScreen),
          { path: '*', element: <NotFoundScreen /> },
        ],
      },
    ],
  },
];

/**
 * Fetches how Home is sorted and shown, the statistics, Settings, similar books, the trash and the
 * screens for adding a book as soon as the app is on screen: opening them is then immediate, and works
 * when the connection goes away. A failure is not final, the route tries again. Discover is not among
 * them: it needs its data when opened (and the service worker keeps its code), so those who never open
 * it do not pay for reading the code at every start.
 */
export function preloadScreens() {
  for (const load of [
    loadSortSheet,
    loadDisplay,
    loadBookForm,
    loadStatistics,
    loadSettings,
    loadSimilarBooks,
    loadTrash,
    loadOlSearch,
    loadOlEditions,
  ])
    load().catch(() => undefined);
}

let browserRouter: ReturnType<typeof createBrowserRouter> | undefined;
/** One browser router per page load (it owns the popstate listener). */
export function getBrowserRouter() {
  browserRouter ??= createBrowserRouter(appRoutes);
  return browserRouter;
}
