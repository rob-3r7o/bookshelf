// Port of lib/ui/trash_screen/trash_screen.dart: the deleted books (any status) as cards, or the
// "no deleted books" text. A card opens the book screen, whose menu offers Restore / Delete
// permanently. Deviations: the trash renders in every display mode (Dart showed nothing in grid
// and compact modes), its books are not selectable (no global selection), and the list is
// loaded by a subscription, not by a side effect in `build`.
import { Alert, Box, CircularProgress, Typography } from '@mui/material';
import { useStore } from 'zustand';
import { t } from '../../core/i18n/en';
import { useAppStores } from '../app-shell/app-stores';
import { ScreenAppBar } from '../app-shell/screen-app-bar';
import { useTrashSubscription } from '../app-shell/use-trash-subscription';
import { BookCollection } from '../books-screen/book-collection';
import { ts } from './strings';

export function TrashScreen() {
  useTrashSubscription();
  const { trash } = useAppStores();
  const { status, books } = useStore(trash);
  const loaded = status === 'ready' || books.length > 0;

  return (
    <>
      <ScreenAppBar title={t('deleted_books')} back="phone" />
      <Box data-testid="route-trash">
        {status === 'error' ? (
          // A failed refresh: say so next to whatever is still shown (it may be out of date).
          <Alert severity="error" data-testid="trash-error" sx={{ m: 1.5 }}>
            {ts('loadFailed')}
          </Alert>
        ) : null}
        {!loaded ? (
          status === 'error' ? null : (
            <Box sx={{ p: 4, display: 'flex', justifyContent: 'center' }}>
              <CircularProgress aria-label={ts('loading')} />
            </Box>
          )
        ) : (
          <BookCollection
            books={books}
            focusKey="trash"
            empty={
              <Box sx={{ p: 6, textAlign: 'center' }} data-testid="trash-empty">
                <Typography sx={{ letterSpacing: 1.5 }}>{t('no_deleted_books')}</Typography>
              </Box>
            }
          />
        )}
      </Box>
    </>
  );
}
