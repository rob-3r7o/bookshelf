// Opens the database before rendering the app. Shows why when it can't: another tab owns it,
// or the browser lacks the storage APIs we need. Never falls back to a temporary database.
import { Alert, Button, CircularProgress, Stack, Typography } from '@mui/material';
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { DatabaseContext } from '../../database/database-context';
import {
  DbInUseError,
  DbUnavailableError,
  mapDatabaseOpenError,
  type DbClient,
} from '../../database/db-client';
import { openDatabase } from '../../database/open-database';

type State =
  | { kind: 'loading' }
  | { kind: 'ready'; db: DbClient }
  | { kind: 'in-use' }
  | { kind: 'unavailable'; message: string }
  | { kind: 'failed'; message: string };

export function DatabaseGate({ children }: { children: ReactNode }) {
  const [state, setState] = useState<State>({ kind: 'loading' });

  // Settles the state once the database open finishes; never sets state synchronously.
  const start = useCallback(() => {
    void openDatabase().then(
      (db) => setState({ kind: 'ready', db }),
      (e: unknown) => {
        // openDatabase can also fail in its own setup steps after DbClient.open succeeds.
        e = mapDatabaseOpenError(e);
        if (e instanceof DbInUseError) setState({ kind: 'in-use' });
        else if (e instanceof DbUnavailableError)
          setState({ kind: 'unavailable', message: e.message });
        else setState({ kind: 'failed', message: e instanceof Error ? e.message : String(e) });
      },
    );
  }, []);

  useEffect(start, [start]);
  const retry = () => {
    setState({ kind: 'loading' });
    start();
  };

  switch (state.kind) {
    case 'loading':
      return (
        <Stack sx={{ p: 3, alignItems: 'center' }}>
          <CircularProgress aria-label="Opening your library" />
        </Stack>
      );
    case 'ready':
      return <DatabaseContext.Provider value={state.db}>{children}</DatabaseContext.Provider>;
    case 'in-use':
      return (
        <Stack sx={{ p: 3 }} spacing={2} data-testid="db-in-use">
          <Typography variant="h5">Bookshelf is open in another tab</Typography>
          <Typography>Close it there, then try again here.</Typography>
          <Button variant="contained" onClick={retry} sx={{ alignSelf: 'start' }}>
            Try again
          </Button>
        </Stack>
      );
    case 'unavailable':
    case 'failed':
      return (
        <Stack sx={{ p: 3 }} data-testid={`db-${state.kind}`}>
          <Alert severity="error">{state.message}</Alert>
        </Stack>
      );
  }
}
