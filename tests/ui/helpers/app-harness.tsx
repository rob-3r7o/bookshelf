// Renders the route table (or parts of it) with real stores over a stub database.
import { render } from '@testing-library/react';
import type { ReactNode } from 'react';
import { createMemoryRouter, RouterProvider, type RouteObject } from 'react-router';
import type { Library } from '../../../src/core/helpers/backup/backup-general';
import { createThemeBloc } from '../../../src/logic/bloc/theme-bloc/theme-bloc';
import { ThemeStoreContext } from '../../../src/ui/theme-context';
import { LibraryEvents } from '../../../src/resources/library-events';
import { ChallengeStorage } from '../../../src/logic/bloc/challenge-bloc/challenge-storage';
import {
  AppLibraryContext,
  AppStoresContext,
  createAppStores,
  type AppStores,
} from '../../../src/ui/app-shell/app-stores';
import { appRoutes } from '../../../src/ui/app-shell/app-routes';
import { ShortcutsProvider } from '../../../src/ui/app-shell/shortcuts-provider';
import { SnackbarProvider } from '../../../src/ui/app-shell/snackbar-provider';

// The app loads the book form and Settings on demand. Loaded here first, so that no test waits for a
// cold import.
await import('../../../src/ui/add-book-screen/add-book-screen');
await import('../../../src/ui/settings-screen/settings-screen');

/** Library whose database always returns no rows. Preferences stay in memory. */
export function stubLibrary() {
  const events = new LibraryEvents();
  const db = {
    select: () => Promise.resolve([]),
    batch: () => Promise.resolve({ changes: [], lastInsertRowids: [], rows: [] }),
  };
  return {
    db,
    covers: {},
    events,
    challenges: new ChallengeStorage(db, events),
  } as unknown as Library;
}

export function stubStores(lib: Library = stubLibrary()) {
  const stores = createAppStores(lib, { storage: null, warn: () => undefined });
  // The stub library is empty: without this, `/` would show the welcome screen.
  stores.welcome.getState().dismiss();
  return stores;
}

// jsdom has no layout and does not have this; the list calls it when it is opened again.
Element.prototype.scrollIntoView ??= () => undefined;

export function renderRoutes(
  initialEntries: string[],
  routes: RouteObject[] = appRoutes,
  wrap = (n: ReactNode) => n,
  makeStores: (lib: Library) => AppStores = stubStores,
) {
  const lib = stubLibrary();
  const stores = makeStores(lib);
  const theme = createThemeBloc({ storage: null, warn: () => undefined });
  const router = createMemoryRouter(routes, { initialEntries });
  const utils = render(
    <SnackbarProvider>
      <ShortcutsProvider isMac={false}>
        <AppLibraryContext.Provider value={lib}>
          <AppStoresContext.Provider value={stores}>
            <ThemeStoreContext.Provider value={theme}>
              {wrap(<RouterProvider router={router} />)}
            </ThemeStoreContext.Provider>
          </AppStoresContext.Provider>
        </AppLibraryContext.Provider>
      </ShortcutsProvider>
    </SnackbarProvider>,
  );
  return { router, stores, theme, ...utils };
}
