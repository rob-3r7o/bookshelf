import { Stack, Typography } from '@mui/material';
import { Suspense, lazy, useEffect, useState } from 'react';
import { RouterProvider } from 'react-router/dom';
import { t } from './core/i18n/en';
import { devToolsEnabled } from './core/helpers/dev-tools';
import type { DbClient } from './database/db-client';
import { useDatabase } from './database/database-context';
import { useAppStores } from './ui/app-shell/app-stores';
import { AppStoresProvider } from './ui/app-shell/app-stores-provider';
import { getBrowserRouter, preloadScreens } from './ui/app-shell/app-routes';
import { DatabaseGate } from './ui/app-shell/database-gate';
import { ShortcutsProvider } from './ui/app-shell/shortcuts-provider';
import { useSnackbar } from './ui/app-shell/snackbar-context';
import { SnackbarProvider } from './ui/app-shell/snackbar-provider';
import { openStartPage } from './ui/app-shell/start-page';
import { useLanguage } from './ui/language-context';

const CorsProbeScreen = devToolsEnabled
  ? lazy(() => import('./dev/cors-probe/cors-probe-screen'))
  : null;
const MonthlyChartsPage = devToolsEnabled ? lazy(() => import('./dev/monthly-charts-page')) : null;
const ScannerPage = devToolsEnabled ? lazy(() => import('./dev/scanner-page')) : null;
const BackupTools = devToolsEnabled ? lazy(() => import('./dev/backup-tools')) : null;
const StorageStatus = devToolsEnabled ? lazy(() => import('./dev/storage-status')) : null;

interface AppProps {
  installTestHooks?: ((db: DbClient) => void) | undefined;
}

/** Test hooks for Playwright (dev-tools builds only), then the routed app. */
function RoutedApp({ installTestHooks }: AppProps) {
  const db = useDatabase();
  // Once, before the router reads the address. An empty library sees the welcome screen first.
  const { discoverPrefs, welcome } = useAppStores();
  useState(() =>
    openStartPage(discoverPrefs.getState().startPage && !welcome.getState().showWelcome),
  );
  useEffect(() => {
    installTestHooks?.(db);
  }, [db, installTestHooks]);
  useEffect(preloadScreens, []);
  // `t` is a plain function, so a new language draws the screens again from scratch. The router,
  // the stores and the database stay: the address and a running restore or import are kept.
  const language = useLanguage((s) => s.active);
  const { notify } = useSnackbar();
  const startFailed = useLanguage((s) => s.startFailed);
  useEffect(() => {
    if (startFailed) notify(t('bookshelf_language_load_failed'));
  }, [startFailed, notify]);
  return <RouterProvider key={language} router={getBrowserRouter()} />;
}

export function App({ installTestHooks }: AppProps) {
  const [hash, setHash] = useState(() => location.hash);
  useEffect(() => {
    const updateHash = () => setHash(location.hash);
    window.addEventListener('hashchange', updateHash);
    return () => window.removeEventListener('hashchange', updateHash);
  }, []);

  if (devToolsEnabled && hash === '#/dev/cors-probe') {
    if (!CorsProbeScreen) return null;
    return (
      <Suspense fallback={<Typography sx={{ p: 3 }}>Loading probe…</Typography>}>
        <CorsProbeScreen />
      </Suspense>
    );
  }

  if (devToolsEnabled && MonthlyChartsPage && hash === '#/dev/monthly-charts') {
    return (
      <Suspense>
        <MonthlyChartsPage />
      </Suspense>
    );
  }

  if (devToolsEnabled && hash === '#/dev/scanner') {
    if (!ScannerPage) return null;
    return (
      <Suspense>
        <ScannerPage />
      </Suspense>
    );
  }

  if (devToolsEnabled && (hash === '#/dev/backup' || hash === '#/dev/storage')) {
    const Screen = hash === '#/dev/backup' ? BackupTools : StorageStatus;
    if (!Screen) return null;
    return (
      <DatabaseGate>
        <Suspense fallback={<Typography sx={{ p: 3 }}>Loading dev screen…</Typography>}>
          <Screen />
        </Suspense>
      </DatabaseGate>
    );
  }

  if (devToolsEnabled && hash.startsWith('#/dev')) {
    return (
      <DatabaseGate>
        <Stack component="main" spacing={1} sx={{ p: 3 }}>
          <Typography variant="h4">Dev tools</Typography>
          <a href="#/dev/backup">Backup</a>
          <a href="#/dev/storage">Storage status</a>
          <a href="#/dev/cors-probe">CORS probe</a>
          <a href="#/dev/scanner">Scanner</a>
        </Stack>
      </DatabaseGate>
    );
  }

  return (
    <SnackbarProvider>
      <ShortcutsProvider>
        <DatabaseGate>
          <AppStoresProvider>
            <RoutedApp installTestHooks={installTestHooks} />
          </AppStoresProvider>
        </DatabaseGate>
      </ShortcutsProvider>
    </SnackbarProvider>
  );
}
