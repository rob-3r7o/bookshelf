// The route table (plans/phase-2.md, contract 6). Screens that arrive in later tasks are
// placeholders; their routes and URL shapes are final.
import { createBrowserRouter, type RouteObject } from 'react-router';
import { t } from '../../core/i18n/en';
import { DisplayScreen } from '../display-screen/display-screen';
import { HomeScreen } from '../home-screen/home-screen';
import { AppShell } from './app-shell';
import { PlaceholderScreen } from './placeholder-screen';
import { BookScreen } from '../book-screen/book-screen';
import { SearchOlScreen } from '../search-ol-screen/search-ol-screen';
import { SearchPage } from '../search-page/search-page';
import { SimilarBooksScreen } from '../similiar-books-screen/similiar-books-screen';
import { TrashScreen } from '../trash-screen/trash-screen';
import {
  DuplicateBookScreen,
  EditBookScreen,
  NewBookScreen,
} from '../add-book-screen/add-book-screen';
import { NotFoundScreen } from './route-placeholders';

export const appRoutes: RouteObject[] = [
  {
    element: <AppShell />,
    children: [
      { index: true, element: <HomeScreen /> },
      { path: 'book/new', element: <NewBookScreen /> },
      { path: 'book/:id', element: <BookScreen /> },
      { path: 'book/:id/edit', element: <EditBookScreen /> },
      { path: 'book/:id/duplicate', element: <DuplicateBookScreen /> },
      { path: 'search', element: <SearchPage /> },
      { path: 'add/search', element: <SearchOlScreen /> },
      {
        // TODO(P3-6): the editions screen replaces this placeholder; the URL shape is final
        // (`?title=&author=&year=&status=` from the search card, plans/phase-3.md decision 4).
        path: 'add/work/:work/editions',
        element: (
          <PlaceholderScreen title={t('choose_edition')} back="always" testId="route-ol-editions" />
        ),
      },
      { path: 'trash', element: <TrashScreen /> },
      { path: 'similar/tag/:value', element: <SimilarBooksScreen kind="tag" /> },
      { path: 'similar/author/:value', element: <SimilarBooksScreen kind="author" /> },
      { path: 'similar/publisher/:value', element: <SimilarBooksScreen kind="publisher" /> },
      { path: 'display', element: <DisplayScreen /> },
      {
        path: 'statistics',
        element: (
          <PlaceholderScreen
            title={t('statistics')}
            message="bookshelf_coming_later"
            testId="route-statistics"
          />
        ),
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
  browserRouter ??= createBrowserRouter(appRoutes);
  return browserRouter;
}
