// What the app's frame shows of the syncing: in the first script, so nothing else is.
import { useSyncExternalStore } from 'react';
import { t } from '../../core/i18n/en';
import { readRecord } from '../../logic/persist';
import { ACCOUNT_KEY, readAutoSync, watchAutoSync } from '../../logic/sync/auto-pref';

/** The start of syncing for which this device syncs by itself; null: none. */
export const useAutoSyncLink = () =>
  useSyncExternalStore(watchAutoSync, () => {
    const auto = readAutoSync();
    return auto && !auto.off ? auto.link : null;
  });

/** Syncing waits for the reader: for who is signed in, or has to sign in again, not for anybody else. */
export const useSyncAttention = () =>
  useSyncExternalStore(watchAutoSync, () => {
    const auto = readAutoSync();
    if (!auto?.attention || auto.off) return false;
    const who = readRecord(ACCOUNT_KEY)?.accountId;
    return who ? who === auto.account : auto.attention === 'signed-out';
  });

/** What a dot says, for who does not see it. */
export const withAttention = (label: string, waits: boolean) =>
  waits ? `${label}. ${t('bookshelf_sync_attention')}` : label;
