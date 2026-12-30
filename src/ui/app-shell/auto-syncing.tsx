// Starts what syncs by itself (logic/sync/auto-sync.ts) once the library is shown and the page has
// nothing else to do, and says when it waits for the reader. Loaded only for who has agreed to it.
import { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { t } from '../../core/i18n/en';
import { ts } from '../../core/i18n/sync';
import { browserBackfillScheduling } from '../../logic/blur-hash-backfill';
import { startAutoSync } from '../../logic/sync/auto-sync';
import { syncStoreOf } from '../../logic/sync/sync-store';
import { useAppLibrary, useAppStores, useLibrary } from './app-stores';
import { watchCoversQuestion } from './covers-question';
import { paths } from './routes';
import { useSnackbar } from './snackbar-context';

export default function AutoSyncing() {
  const lib = useAppLibrary();
  const { jobs } = useAppStores();
  const isReady = useLibrary((s) => s.status === 'ready');
  const [isIdle, setIdle] = useState(false);
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const { notify } = useSnackbar();

  useEffect(() => {
    if (!isReady) return undefined;
    const left = new AbortController();
    void browserBackfillScheduling.idle(left.signal).then(() => {
      if (!left.signal.aborted) setIdle(true);
    });
    return () => left.abort();
  }, [isReady]);

  const say = useRef(() => undefined as void);
  useEffect(() => {
    say.current = () => {
      // The account page shows the question itself.
      if (pathname === paths.settingsAccount) return;
      notify(t('bookshelf_sync_attention'), {
        action: {
          label: ts('bookshelf_sync_open'),
          onClick: () => void navigate(paths.settingsAccount),
        },
      });
    };
  }, [pathname, navigate, notify]);

  useEffect(() => {
    if (!isIdle) return undefined;
    const store = syncStoreOf(lib, jobs);
    const unwatch = watchCoversQuestion(lib, store, jobs);
    const stop = startAutoSync({ lib, store, jobs, onAttention: () => say.current() });
    return () => {
      unwatch();
      stop();
    };
  }, [isIdle, lib, jobs]);
  return null;
}
