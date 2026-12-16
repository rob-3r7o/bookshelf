// The route table (plans/phase-2.md, contract 6). Screens that arrive in later tasks are
// placeholders; their routes and URL shapes are final.
import { createBrowserRouter, type RouteObject } from 'react-router';
import { t } from '../../core/i18n/en';
import { DisplayScreen } from '../display-screen/display-screen';
import { BookScreen } from '../book-screen/book-screen'; // TEMP-P2-9
import { HomeScreen } from '../home-screen/home-screen';
import { AppShell } from './app-shell';
import { PlaceholderScreen } from './placeholder-screen';
import { BookPlaceholder, NotFoundScreen, SimilarPlaceholder } from './route-placeholders';

export const appRoutes: RouteObject[] = [
  {
    element: <AppShell />,
    children: [
      { index: true, element: <HomeScreen /> },
      { path: 'book/new', element: <BookPlaceholder titleKey="add_new_book" /> },
      { path: 'book/:id', element: <BookScreen /> }, // TEMP-P2-9
      { path: 'book/:id/edit', element: <BookPlaceholder titleKey="edit_book" /> },
      { path: 'book/:id/duplicate', element: <BookPlaceholder titleKey="duplicate_book" /> },
      {
        path: 'search',
        element: (
          <PlaceholderScreen title={t('search_in_books')} back="always" testId="route-search" />
        ),
      },
      {
        path: 'trash',
        element: (
          <PlaceholderScreen title={t('bookshelf_trash')} back="phone" testId="route-trash" />
        ),
      },
      { path: 'similar/tag/:value', element: <SimilarPlaceholder kind="tag" /> },
      { path: 'similar/author/:value', element: <SimilarPlaceholder kind="author" /> },
      { path: 'similar/publisher/:value', element: <SimilarPlaceholder kind="publisher" /> },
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
