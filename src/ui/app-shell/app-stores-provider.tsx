// Creates the stores once per open database and starts the library store's event subscription.
// Render inside <DatabaseGate>. The trash store is only subscribed while a screen asks for it
// (`useTrashSubscription`), so a big library does not reload the trash list after every write.
import { useEffect, useMemo, type ReactNode } from 'react';
import { useDatabase } from '../../database/database-context';
import { browserLibrary } from '../../resources/library';
import { AppLibraryContext, AppStoresContext, createAppStores } from './app-stores';

export function AppStoresProvider({ children }: { children: ReactNode }) {
  const db = useDatabase();
  const lib = useMemo(() => browserLibrary(db), [db]);
  const stores = useMemo(() => createAppStores(lib), [lib]);

  // StrictMode runs effects twice: start/stop must be repeatable; `load()` is latest-wins.
  useEffect(() => {
    const stop = stores.library.getState().start();
    void stores.library.getState().load();
    return stop;
  }, [stores]);

  return (
    <AppLibraryContext.Provider value={lib}>
      <AppStoresContext.Provider value={stores}>{children}</AppStoresContext.Provider>
    </AppLibraryContext.Provider>
  );
}
