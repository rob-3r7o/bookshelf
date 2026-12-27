// Creates the stores once per open database and starts the library store's event subscription.
// Render inside <DatabaseGate>. The trash store is only subscribed while a screen asks for it
// (`useTrashSubscription`), so a big library does not reload the trash list after every write.
import { useEffect, useMemo, useRef, type ReactNode } from 'react';
import { useDatabase } from '../../database/database-context';
import { encodeBlurHash } from '../../core/helpers/blur-hash-encode';
import { browserBackfillScheduling, startBlurHashBackfill } from '../../logic/blur-hash-backfill';
import { themeForBackup } from '../../logic/bloc/theme-bloc/theme-bloc';
import { browserLibrary } from '../../resources/library';
import { Repository } from '../../resources/repository';
import { useThemeStore } from '../theme-context';
import { backfillWhenReady } from './backfill-on-ready';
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

  const theme = useThemeStore();
  useEffect(() => lib.settings?.register('ThemeBloc', themeForBackup(theme)), [lib, theme]);

  // The coordinator observes both streams before their one initial load per start.
  useEffect(() => {
    const stopStatistics = stores.statistics.getState().start();
    const stopLibrary = stores.library.getState().start();
    const stopChallenges = stores.challenges.getState().start();
    return () => {
      stopStatistics();
      stopLibrary();
      stopChallenges();
    };
  }, [stores]);

  useEffect(() => reconcileSelectionWithLibrary(stores), [stores]);
  useEffect(() => stores.backupReminder.getState().start(), [stores]);
  useEffect(() => stores.unfinished.getState().start(), [stores]);

  // Missing blurhashes are filled in quietly once the library has loaded (Phase 3 contract 3).
  // Idle-time batches; stops on unmount and on a restore (also one before the library was ready).
  // StrictMode's re-run starts it again, which is harmless: it lists only books still missing one.
  useEffect(
    () =>
      backfillWhenReady({
        isReady: () => stores.library.getState().status === 'ready',
        subscribeReady: (listener) => stores.library.subscribe(listener),
        events: lib.events,
        start: () =>
          startBlurHashBackfill({
            repo: new Repository(lib),
            events: lib.events,
            encode: encodeBlurHash,
            ...browserBackfillScheduling,
          }),
      }),
    [stores, lib],
  );

  // The cover cache follows library events while mounted. StrictMode runs effects twice, and a
  // disposed cache stays disposed, so defer disposal only for a restart of the same cache.
  const activeCache = useRef<typeof stores.covers | null>(null);
  useEffect(() => {
    activeCache.current = stores.covers;
    const stop = stores.covers.start();
    return () => {
      stop();
      activeCache.current = null;
      setTimeout(() => {
        if (activeCache.current !== stores.covers) stores.covers.dispose();
      }, 0);
    };
  }, [stores]);

  return (
    <AppLibraryContext.Provider value={lib}>
      <AppStoresContext.Provider value={stores}>{children}</AppStoresContext.Provider>
    </AppLibraryContext.Provider>
  );
}
