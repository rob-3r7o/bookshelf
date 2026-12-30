// What the app's frame shows of the syncing: in the first script, so nothing else is.
import { useSyncExternalStore } from 'react';
import { t } from '../../core/i18n/en';
import { readAutoSync, watchAutoSync } from '../../logic/sync/auto-pref';

/** The start of syncing for which this device syncs by itself; null: none. */
export const useAutoSyncLink = () =>
  useSyncExternalStore(watchAutoSync, () => readAutoSync()?.link ?? null);

/** Syncing waits for the reader. */
export const useSyncAttention = () =>
  useSyncExternalStore(watchAutoSync, () => !!readAutoSync()?.attention);

/** What a dot says, for who does not see it. */
export const withAttention = (label: string, waits: boolean) =>
  waits ? `${label}. ${t('bookshelf_sync_attention')}` : label;
