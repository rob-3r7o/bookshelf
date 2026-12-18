// Creates the stores once per open database and starts the library store's event subscription.
// Render inside <DatabaseGate>. The trash store is only subscribed while a screen asks for it
// (`useTrashSubscription`), so a big library does not reload the trash list after every write.
import { useEffect, useMemo, useRef, type ReactNode } from 'react';
import { useDatabase } from '../../database/database-context';
import { encodeBlurHash } from '../../core/helpers/blur-hash-encode';
import { browserBackfillScheduling, startBlurHashBackfill } from '../../logic/blur-hash-backfill';
import { browserLibrary } from '../../resources/library';
import { Repository } from '../../resources/repository';
import {
  AppLibraryContext,
  AppStoresContext,
  createAppStores,
  reconcileSelectionWithLibrary,
} from './app-stores';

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

  useEffect(() => reconcileSelectionWithLibrary(stores), [stores]);

  // Missing blurhashes are filled in quietly once the library has loaded (Phase 3 contract 3).
  // Idle-time batches; stops on unmount and on a restore. StrictMode's re-run starts it again,
  // which is harmless (it lists only books still missing a hash).
  useEffect(() => {
    let run: ReturnType<typeof startBlurHashBackfill> | undefined;
    const begin = () => {
      run ??= startBlurHashBackfill({
        repo: new Repository(lib),
        events: lib.events,
        encode: encodeBlurHash,
        ...browserBackfillScheduling,
      });
    };
    if (stores.library.getState().status === 'ready') begin();
    const unsubscribe = stores.library.subscribe((state) => {
      if (state.status === 'ready') begin();
    });
    return () => {
      unsubscribe();
      run?.stop();
    };
  }, [stores, lib]);

  // The cover cache follows library events while mounted. StrictMode runs effects twice, and a
  // disposed cache stays disposed, so the dispose waits a tick and is cancelled by a re-run.
  const disposeTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => {
    clearTimeout(disposeTimer.current);
    const stop = stores.covers.start();
    return () => {
      stop();
      disposeTimer.current = setTimeout(() => stores.covers.dispose(), 0);
    };
  }, [stores]);

  return (
    <AppLibraryContext.Provider value={lib}>
      <AppStoresContext.Provider value={stores}>{children}</AppStoresContext.Provider>
    </AppLibraryContext.Provider>
  );
}
