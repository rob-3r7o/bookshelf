// What the app's frame shows of the syncing: in the first script, so nothing else is.
import {
  createElement,
  useEffect,
  useState,
  useSyncExternalStore,
  type ComponentType,
  type ReactElement,
} from 'react';
import { t } from '../../core/i18n/en';
import { readRecord } from '../../logic/persist';
import { ACCOUNT_KEY, readAutoSync, tellAutoSync, watchAutoSync } from '../../logic/sync/auto-pref';

/** The start of syncing for which this device syncs by itself; null: none. */
export const useAutoSyncLink = () =>
  useSyncExternalStore(watchAutoSync, () => {
    const auto = readAutoSync();
    return auto && !auto.off ? auto.link : null;
  });

/** The books' exchange waits for the reader: for who is signed in, or has to sign in again. */
export const useBooksAttention = () => useSyncExternalStore(watchAutoSync, booksWait);
function booksWait() {
  const auto = readAutoSync();
  if (!auto?.attention || auto.off) return false;
  const who = readRecord(ACCOUNT_KEY)?.accountId;
  return who ? who === auto.account : auto.attention === 'signed-out';
}

/** Whose covers differ, so that the reader is asked (covers-question.ts). Only while the app is open. */
let coversAsk: string | null = null;
export function setCoversAsk(account: string | null) {
  if (account === coversAsk) return;
  coversAsk = account;
  tellAutoSync();
}
/** Syncing waits for the reader, about the books or about covers: what the dot says. */
export const useSyncAttention = () =>
  useSyncExternalStore(watchAutoSync, () => {
    const auto = readAutoSync();
    if (booksWait()) return true;
    if (!auto || auto.off || coversAsk !== auto.account) return false;
    return readRecord(ACCOUNT_KEY)?.accountId === coversAsk;
  });

let isMissing = false;
function setMissing(missing: boolean) {
  if (missing === isMissing) return;
  isMissing = missing;
  tellAutoSync();
}
/** What syncs by itself could not be loaded: the account page says so. */
export const useAutoSyncMissing = () => useSyncExternalStore(watchAutoSync, () => isMissing);

const loadAutoSyncing = () => import('./auto-syncing');
/**
 * What syncs by itself, once it is `wanted` and loaded. When that fails it is tried again when the app
 * goes online or is seen again. Safari remembers a file that failed and was needed by another: there
 * only a reload helps.
 */
export function useAutoSyncing(
  wanted: boolean,
  load: () => Promise<{ default: ComponentType }> = loadAutoSyncing,
): ReactElement | null {
  const [Loaded, setLoaded] = useState<ComponentType | null>(null);
  const isNeeded = wanted && Loaded === null;
  useEffect(() => {
    if (!isNeeded) return undefined;
    let live = true;
    let isLoading = false;
    const tryIt = () => {
      if (isLoading || document.visibilityState === 'hidden') return;
      isLoading = true;
      load().then(
        (loaded) => {
          setMissing(false);
          if (live) setLoaded(() => loaded.default);
        },
        (error: unknown) => {
          console.warn('What syncs by itself was not loaded', error);
          isLoading = false;
          setMissing(true);
        },
      );
    };
    tryIt();
    window.addEventListener('online', tryIt);
    document.addEventListener('visibilitychange', tryIt);
    return () => {
      live = false;
      window.removeEventListener('online', tryIt);
      document.removeEventListener('visibilitychange', tryIt);
    };
  }, [isNeeded, load]);
  return wanted && Loaded ? createElement(Loaded) : null;
}

/** What a dot says, for who does not see it. */
export const withAttention = (label: string, waits: boolean) =>
  waits ? `${label}. ${t('bookshelf_sync_attention')}` : label;
