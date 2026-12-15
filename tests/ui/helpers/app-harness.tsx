// Renders the route table (or parts of it) with real stores over a stub database.
import { render } from '@testing-library/react';
import type { ReactNode } from 'react';
import { createMemoryRouter, RouterProvider, type RouteObject } from 'react-router';
import type { Library } from '../../../src/core/helpers/backup/backup-general';
import { LibraryEvents } from '../../../src/resources/library-events';
import { AppStoresContext, createAppStores } from '../../../src/ui/app-shell/app-stores';
import { appRoutes } from '../../../src/ui/app-shell/app-routes';
import { ShortcutsProvider } from '../../../src/ui/app-shell/shortcuts-provider';
import { SnackbarProvider } from '../../../src/ui/app-shell/snackbar-provider';

/** Library whose database always returns no rows. Preferences stay in memory. */
export function stubStores() {
  const lib = {
    db: { select: () => Promise.resolve([]) },
    covers: {},
    events: new LibraryEvents(),
  } as unknown as Pick<Library, 'db' | 'covers' | 'events'>;
  return createAppStores(lib, { storage: null, warn: () => undefined });
}

export function renderRoutes(
  initialEntries: string[],
  routes: RouteObject[] = appRoutes,
  wrap = (n: ReactNode) => n,
) {
  const stores = stubStores();
  const router = createMemoryRouter(routes, { initialEntries });
  const utils = render(
    <SnackbarProvider>
      <ShortcutsProvider isMac={false}>
        <AppStoresContext.Provider value={stores}>
          {wrap(<RouterProvider router={router} />)}
        </AppStoresContext.Provider>
      </ShortcutsProvider>
    </SnackbarProvider>,
  );
  return { router, stores, ...utils };
}
