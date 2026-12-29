// What the account page needs of the syncing: the store of this library (logic/sync/sync-store.ts),
// which goes on when the page is left, and what else the texts name.
import { useEffect, useState } from 'react';
import { useStore, type StoreApi } from 'zustand';
import { syncStoreOf, type SyncStoreState } from '../../logic/sync/sync-store';
import { formatDateTime } from '../../core/i18n/dates';
import { t } from '../../core/i18n/en';
import { ts } from '../../core/i18n/sync';
import { DartDateTime } from '../../model/dart-date-time';
import { openSafetyCopy } from '../../resources/safety-copy';
import { useAppLibrary, useAppStores, useLibraryJobs } from '../app-shell/app-stores';

export const dateText = (ms: number) => formatDateTime(DartDateTime.fromEpochMs(ms));

export type Syncing = ReturnType<typeof useSyncing>;

export function useSyncStore() {
  const { jobs } = useAppStores();
  return syncStoreOf(useAppLibrary(), jobs);
}

export function useSyncing(store: StoreApi<SyncStoreState>, accountId: string | null) {
  const lib = useAppLibrary();
  const state = useStore(store);
  const job = useLibraryJobs((s) => s.job);
  const [copyAt, setCopyAt] = useState<number | null | undefined>(undefined);
  const { running } = state;

  useEffect(() => store.getState().follow(accountId), [store, accountId]);
  useEffect(() => {
    const refresh = () => void store.getState().refresh();
    refresh();
    // Another tab may have started or stopped it meanwhile.
    window.addEventListener('focus', refresh);
    return () => {
      window.removeEventListener('focus', refresh);
      const { outcome, closePreview, dismissOutcome } = store.getState();
      closePreview();
      // A question waits for the reader; that all went well is no news the next time.
      if (outcome?.kind === 'done' || outcome?.kind === 'stopped') dismissOutcome();
    };
  }, [store]);
  // Read again after each run, which can have made a new one.
  useEffect(() => {
    if (running) return;
    let live = true;
    openSafetyCopy(lib).then(
      (copy) => live && setCopyAt(copy ? copy.modified.getTime() : null),
      (error: unknown) => console.warn('Safety copy not read', error),
    );
    return () => {
      live = false;
    };
  }, [lib, running]);

  return {
    ...state,
    job,
    // Only one copy is kept: the library from before a restore would be lost.
    copyNote:
      copyAt === null
        ? null
        : copyAt === undefined // Not read, or not yet.
          ? ts('bookshelf_sync_replaces_copy')
          : t('bookshelf_restore_replaces_copy', [dateText(copyAt)]),
  };
}
