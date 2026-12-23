// The route table (plans/phase-2.md, contract 6). Screens that arrive in later tasks are
// placeholders; their routes and URL shapes are final.
import { createBrowserRouter, type RouteObject } from 'react-router';
import { t } from '../../core/i18n/en';
import { DisplayScreen } from '../display-screen/display-screen';
import { HomeScreen } from '../home-screen/home-screen';
import { AppShell } from './app-shell';
import { PlaceholderScreen } from './placeholder-screen';
import { BookScreen } from '../book-screen/book-screen';
import { SearchOlEditionsScreen } from '../search-ol-editions-screen/search-ol-editions-screen';
import { SearchOlScreen } from '../search-ol-screen/search-ol-screen';
import { SearchPage } from '../search-page/search-page';
import { SimilarBooksScreen } from '../similiar-books-screen/similiar-books-screen';
import { TrashScreen } from '../trash-screen/trash-screen';
import { NotFoundScreen } from './route-placeholders';
import { StatisticsScreen } from '../statistics-screen/statistics-screen';

/** The book form is large and not needed to show the library, so it loads apart. */
const loadBookForm = () => import('../add-book-screen/add-book-screen');
const bookForm = (screen: 'NewBookScreen' | 'EditBookScreen' | 'DuplicateBookScreen') => ({
  hydrateFallbackElement: <p role="status">{t('bookshelf_loading')}</p>,
  lazy: async () => ({ Component: (await loadBookForm())[screen] }),
});

export const appRoutes: RouteObject[] = [
  {
    element: <AppShell />,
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
          Component: (await import('../year-summary-screen/year-summary-screen')).YearSummaryScreen,
        }),
      },
      {
        path: 'settings',
        element: (
          <PlaceholderScreen
            title={t('settings')}
            message="bookshelf_coming_later"
            back="phone"
            testId="route-settings"
          />
        ),
      },
      { path: '*', element: <NotFoundScreen /> },
    ],
  },
];

let browserRouter: ReturnType<typeof createBrowserRouter> | undefined;
/** One browser router per page load (it owns the popstate listener). */
export function getBrowserRouter() {
  if (!browserRouter) {
    browserRouter = createBrowserRouter(appRoutes);
    // Fetched soon after the start all the same: opening the form is then immediate, and works when
    // the connection goes away meanwhile. A failure is not final, the route tries again.
    setTimeout(() => void loadBookForm().catch(() => undefined), 1500);
  }
  return browserRouter;
}
