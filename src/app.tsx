import { Stack, Typography } from '@mui/material';
import { useEffect, useState } from 'react';
import { devToolsEnabled } from './core/helpers/dev-tools';
import { useDatabase } from './database/database-context';
import { DatabaseGate } from './ui/app-shell/database-gate';
import { installTestHooks } from './dev/test-hooks';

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
  return (
    <DatabaseGate>
      <Home />
    </DatabaseGate>
  );
}
