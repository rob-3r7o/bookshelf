import { Stack, Typography } from '@mui/material';
import { Suspense, lazy, useEffect, useState } from 'react';
import { devToolsEnabled } from './core/helpers/dev-tools';
import { useDatabase } from './database/database-context';
import { DatabaseGate } from './ui/app-shell/database-gate';
import { installTestHooks } from './dev/test-hooks';

const CorsProbeScreen = devToolsEnabled
  ? lazy(() => import('./dev/cors-probe/cors-probe-screen'))
  : null;
const ScannerPage = devToolsEnabled ? lazy(() => import('./dev/scanner-page')) : null;
const BackupTools = devToolsEnabled ? lazy(() => import('./dev/backup-tools')) : null;
const StorageStatus = devToolsEnabled ? lazy(() => import('./dev/storage-status')) : null;

function Home() {
  const db = useDatabase();
  const [count, setCount] = useState<number | null>(null);

  useEffect(() => {
    if (devToolsEnabled) installTestHooks(db);
    void db
      .select('SELECT COUNT(*) AS n FROM booksTable WHERE deleted = 0')
      .then((rows) => setCount(Number(rows[0]?.n ?? 0)));
  }, [db]);

  return (
    <Stack component="main" spacing={1} sx={{ p: 3 }}>
      <Typography variant="h4">Bookshelf</Typography>
      {count !== null && <Typography data-testid="book-count">{count} books</Typography>}
      {devToolsEnabled && <Typography>Dev tools enabled</Typography>}
    </Stack>
  );
}

export function App() {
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
    <DatabaseGate>
      <Home />
    </DatabaseGate>
  );
}
