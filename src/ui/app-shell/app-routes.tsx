// The route table (plans/phase-2.md, contract 6). Screens that arrive in later tasks are
// placeholders; their routes and URL shapes are final.
import type { ComponentType } from 'react';
import { createBrowserRouter, type RouteObject } from 'react-router';
import { t } from '../../core/i18n/en';
import { DisplayScreen } from '../display-screen/display-screen';
import { HomeScreen } from '../home-screen/home-screen';
import { AppShell } from './app-shell';
import { BookScreen } from '../book-screen/book-screen';
import { SearchOlEditionsScreen } from '../search-ol-editions-screen/search-ol-editions-screen';
import { SearchOlScreen } from '../search-ol-screen/search-ol-screen';
import { SearchPage } from '../search-page/search-page';
import { SimilarBooksScreen } from '../similiar-books-screen/similiar-books-screen';
import { TrashScreen } from '../trash-screen/trash-screen';
import { ScreenError } from './screen-error';
import { loadScreen } from './screen-load-error';
import { NotFoundScreen } from './route-placeholders';
import { SettingsScreen } from '../settings-screen/settings-screen';
import { StatisticsScreen } from '../statistics-screen/statistics-screen';

/** The book form is large and not needed to show the library, so it loads apart. */
const loadBookForm = () => import('../add-book-screen/add-book-screen');
const bookForm = (screen: 'NewBookScreen' | 'EditBookScreen' | 'DuplicateBookScreen') => ({
  hydrateFallbackElement: <p role="status">{t('bookshelf_loading')}</p>,
  lazy: async () => ({ Component: (await loadScreen(loadBookForm))[screen] }),
});

/** The screens under Settings are visited rarely, so each loads when first opened. */
const settingsScreen = (path: string, load: () => Promise<ComponentType>): RouteObject => ({
  path: `settings/${path}`,
  hydrateFallbackElement: <p role="status">{t('bookshelf_loading')}</p>,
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
          { index: true, element: <HomeScreen /> },
          { path: 'book/new', ...bookForm('NewBookScreen') },
          { path: 'book/:id', element: <BookScreen /> },
          { path: 'book/:id/edit', ...bookForm('EditBookScreen') },
          { path: 'book/:id/duplicate', ...bookForm('DuplicateBookScreen') },
          { path: 'search', element: <SearchPage /> },
          { path: 'add/search', element: <SearchOlScreen /> },
          { path: 'add/work/:work/editions', element: <SearchOlEditionsScreen /> },
          { path: 'trash', element: <TrashScreen /> },
          { path: 'similar/tag/:value', element: <SimilarBooksScreen kind="tag" /> },
          { path: 'similar/author/:value', element: <SimilarBooksScreen kind="author" /> },
          { path: 'similar/publisher/:value', element: <SimilarBooksScreen kind="publisher" /> },
          { path: 'display', element: <DisplayScreen /> },
          { path: 'statistics', element: <StatisticsScreen /> },
          {
            path: 'statistics/year/:year',
            hydrateFallbackElement: <p role="status">{t('bookshelf_stats_loading')}</p>,
            lazy: async () => ({
              Component: (
                await loadScreen(() => import('../year-summary-screen/year-summary-screen'))
              ).YearSummaryScreen,
            }),
          },
          { path: 'settings', element: <SettingsScreen /> },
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
          { path: '*', element: <NotFoundScreen /> },
        ],
      },
    ],
  },
];

/**
 * Fetches the book form as soon as the app is on screen: opening it is then immediate, and works
 * when the connection goes away. A failure is not final, the route tries again.
 */
export function preloadBookForm() {
  loadBookForm().catch(() => undefined);
}

let browserRouter: ReturnType<typeof createBrowserRouter> | undefined;
/** One browser router per page load (it owns the popstate listener). */
export function getBrowserRouter() {
  browserRouter ??= createBrowserRouter(appRoutes);
  return browserRouter;
}
