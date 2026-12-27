// Opens the database before rendering the app. Shows why when it can't: another tab owns it,
// or the browser lacks the storage APIs we need. Never falls back to a temporary database.
import { Alert, Button, CircularProgress, Stack, Typography } from '@mui/material';
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { t } from '../../core/i18n/en';
import { DatabaseContext } from '../../database/database-context';
import {
  DbInUseError,
  DbUnavailableError,
  PRIVATE_BROWSING_MESSAGE,
  mapDatabaseOpenError,
  type DbClient,
} from '../../database/db-client';
import { openDatabase } from '../../database/open-database';
import { warmUp } from '../../logic/unfinished/unfinished-store';

type State =
  | { kind: 'loading' }
  | { kind: 'ready'; db: DbClient }
  | { kind: 'in-use' }
  | { kind: 'unavailable'; message: string }
  | { kind: 'failed'; message: string };

const unavailableText = (reason: string) =>
  reason === PRIVATE_BROWSING_MESSAGE
    ? t('bookshelf_db_private')
    : t('bookshelf_db_unavailable', [reason]);

export function DatabaseGate({ children }: { children: ReactNode }) {
  const [state, setState] = useState<State>({ kind: 'loading' });

  // Settles the state once the database open finishes; never sets state synchronously.
  const start = useCallback(() => {
    warmUp().catch(() => undefined);
    void openDatabase().then(
      (db) => setState({ kind: 'ready', db }),
      (e: unknown) => {
        // openDatabase can also fail in its own setup steps after DbClient.open succeeds.
        e = mapDatabaseOpenError(e);
        if (e instanceof DbInUseError) setState({ kind: 'in-use' });
        else if (e instanceof DbUnavailableError)
          setState({ kind: 'unavailable', message: unavailableText(e.reason) });
        else {
          const detail = e instanceof Error ? e.message : String(e);
          setState({ kind: 'failed', message: t('bookshelf_db_failed', [detail]) });
        }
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
          <CircularProgress aria-label={t('bookshelf_db_opening')} />
        </Stack>
      );
    case 'ready':
      return <DatabaseContext.Provider value={state.db}>{children}</DatabaseContext.Provider>;
    case 'in-use':
      return (
        <Stack sx={{ p: 3 }} spacing={2} data-testid="db-in-use">
          <Typography variant="h5" component="h1">
            {t('bookshelf_db_in_use_title')}
          </Typography>
          <Typography>{t('bookshelf_db_in_use_body')}</Typography>
          <Button variant="contained" onClick={retry} sx={{ alignSelf: 'start' }}>
            {t('try_again')}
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
