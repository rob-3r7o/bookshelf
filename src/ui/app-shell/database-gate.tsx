// Opens the database before rendering the app. Shows why when it can't: another tab owns it,
// or the browser lacks the storage APIs we need. Never falls back to a temporary database.
import { Alert, Button, CircularProgress, Stack, Typography } from '@mui/material';
import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useState,
  type ComponentType,
  type ReactNode,
} from 'react';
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
import { paths } from './routes';

/** Offers a shared picture to the window that has the library; without its code, only what is said today. */
const SharedElsewhere = lazy(() =>
  import('../share-cover-screen/shared-elsewhere').catch(() => ({
    default: ({ children }: { children: ReactNode }) => children,
  })),
);

/**
 * The privacy page is read without the library too: in a second tab, or where the books cannot be
 * stored (Google links to it). Without its code, only what is said today.
 */
const PrivacyAlone = lazy<ComponentType<{ children: ReactNode }>>(() =>
  import('../settings-screen/account-pages').then(
    (pages) => ({ default: pages.PrivacyAlone }),
    () => ({ default: ({ children }: { children: ReactNode }) => children }),
  ),
);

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

  const loading = (
    <Stack sx={{ p: 3, alignItems: 'center' }}>
      <CircularProgress aria-label={t('bookshelf_db_opening')} />
    </Stack>
  );
  const unlessPrivacy = (said: ReactNode) =>
    location.pathname === paths.settingsPrivacy ? (
      <Suspense fallback={loading}>
        <PrivacyAlone>{said}</PrivacyAlone>
      </Suspense>
    ) : (
      said
    );
  switch (state.kind) {
    case 'loading':
      return loading;
    case 'ready':
      return <DatabaseContext.Provider value={state.db}>{children}</DatabaseContext.Provider>;
    case 'in-use': {
      const inUse = (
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
      return location.pathname === paths.shareCover ? (
        <Suspense fallback={loading}>
          <SharedElsewhere onRetry={retry}>{inUse}</SharedElsewhere>
        </Suspense>
      ) : (
        unlessPrivacy(inUse)
      );
    }
    case 'unavailable':
    case 'failed':
      return unlessPrivacy(
        <Stack sx={{ p: 3 }} data-testid={`db-${state.kind}`}>
          <Alert severity="error">{state.message}</Alert>
        </Stack>,
      );
  }
}
