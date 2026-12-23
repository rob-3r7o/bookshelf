// The two questions of a CSV import: which Goodreads shelf holds the unfinished books
// (`_askUserForNotFinshedShelf`, lib/core/helpers/backup/csv_import_goodreads.dart) and the
// summary before anything is written (Bookshelf only, plans/phase-5a.md decision 3).
// One dialog with two steps, so that the focus returns to the tile that started the import.
import {
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogContentText,
  DialogTitle,
  FormControlLabel,
  List,
  ListItem,
  ListItemButton,
  ListItemText,
  Switch,
} from '@mui/material';
import { useId, useMemo, useState } from 'react';
import type { PresenceKey } from '../../core/helpers/backup/already-present';
import { t, type StringKey } from '../../core/i18n/en';
import type { Book } from '../../model/book';
import { JobProgress, Lines } from './backup-result';
import { skippedRowText } from './csv-errors';
import type { CsvFormat, CsvRead } from './csv-read';
import { focusSx } from './waiting-sx';

/** A read file that waits for the user. What is imported is what these dialogs show. */
export interface PendingImport extends CsvRead {
  /** Differs for every file picked. */
  id: number;
  format: CsvFormat;
  name: string;
  bytes: Uint8Array;
  /** The shelf question came first. */
  askedShelf?: boolean;
  /** What the books were compared with, and those found in it. */
  library: readonly PresenceKey[];
  present: readonly Book[];
}

interface Props {
  pending: PendingImport | null;
  open: boolean;
  /** A job that started meanwhile: the import waits for it. */
  blocked: StringKey | null;
  /** The file is being read again, with the shelf just picked. */
  choosing: boolean;
  /** Null: none of them; also when the question is dismissed, as in Dart. */
  onShelf: (shelf: string | null) => void;
  onCancel: () => void;
  onConfirm: (skipPresent: boolean) => void;
  /** The dialog is gone: what it showed can be let go. */
  onClosed: () => void;
}

/** The parts of the summary a screen reader reads with its title; the long lists are not. */
const DESCRIBED = ['name', 'found', 'trashed', 'shelf', 'skipped', 'present'];

export function CsvImportDialogs({
  pending,
  open,
  choosing,
  onShelf,
  onCancel,
  onClosed,
  ...summary
}: Props) {
  const titleId = useId();
  const textId = useId();
  const asking = (pending?.shelves.length ?? 0) > 0;
  return (
    <Dialog
      open={open}
      // Dismissing the question picks no shelf; while a picked one is applied, it gives up.
      onClose={() => (asking && !choosing ? onShelf(null) : onCancel())}
      aria-labelledby={titleId}
      aria-describedby={asking ? undefined : DESCRIBED.map((part) => `${textId}-${part}`).join(' ')}
      slotProps={{ transition: { onExited: onClosed } }}
      fullWidth
      maxWidth="xs"
    >
      {pending &&
        (asking ? (
          <>
            <DialogTitle id={titleId}>{t('choose_not_finished_shelf')}</DialogTitle>
            {choosing ? (
              <DialogContent role="status">
                <JobProgress label="bookshelf_reading_file" />
              </DialogContent>
            ) : (
              <DialogContent sx={{ px: 0 }}>
                <List>
                  {pending.shelves.map((shelf, i) => (
                    <ListItem key={shelf} disablePadding>
                      <ListItemButton
                        component="button"
                        type="button"
                        autoFocus={i === 0}
                        onClick={() => onShelf(shelf)}
                        sx={[
                          focusSx,
                          { width: '100%', textAlign: 'left', px: 3, overflowWrap: 'anywhere' },
                        ]}
                      >
                        <ListItemText primary={shelf} />
                      </ListItemButton>
                    </ListItem>
                  ))}
                </List>
              </DialogContent>
            )}
            <DialogActions>
              <Button disabled={choosing} onClick={() => onShelf(null)}>
                {t('bookshelf_import_no_shelf')}
              </Button>
            </DialogActions>
          </>
        ) : (
          <Summary
            key={pending.id}
            titleId={titleId}
            textId={textId}
            pending={pending}
            onCancel={onCancel}
            {...summary}
          />
        ))}
    </Dialog>
  );
}

function Summary({
  titleId,
  textId,
  pending,
  blocked,
  onCancel,
  onConfirm,
}: Pick<Props, 'blocked' | 'onCancel' | 'onConfirm'> & {
  titleId: string;
  textId: string;
  pending: PendingImport;
}) {
  const [skipPresent, setSkipPresent] = useState(true);
  const { books, skipped, present } = pending;
  /** Those of the books to import that the file marks as deleted. */
  const trashed = useMemo(() => {
    const left = new Set(skipPresent ? present : []);
    return books.filter((b) => b.deleted && !left.has(b)).length;
  }, [books, present, skipPresent]);
  return (
    <>
      <DialogTitle id={titleId}>{t('bookshelf_import_summary')}</DialogTitle>
      <DialogContent sx={{ overflowWrap: 'anywhere' }}>
        <DialogContentText id={`${textId}-name`}>{pending.name}</DialogContentText>
        <DialogContentText id={`${textId}-found`} sx={{ mt: 1 }}>
          {t('bookshelf_import_found', [books.length])}
        </DialogContentText>
        {trashed > 0 && (
          <DialogContentText id={`${textId}-trashed`} sx={{ mt: 1 }}>
            {t('bookshelf_import_trashed', [trashed])}
          </DialogContentText>
        )}
        {pending.format === 'goodreads' && (
          <DialogContentText id={`${textId}-shelf`} sx={{ mt: 1 }}>
            {pending.notFinishedShelf === null
              ? t('bookshelf_import_no_not_finished')
              : t('bookshelf_import_shelf', [pending.notFinishedShelf])}
          </DialogContentText>
        )}
        {skipped.length > 0 && (
          <>
            <DialogContentText id={`${textId}-skipped`} sx={{ mt: 1 }}>
              {t('bookshelf_import_skipped_rows', [skipped.length])}
            </DialogContentText>
            <Lines>
              <DialogContentText variant="body2" sx={{ whiteSpace: 'pre-line' }}>
                {skipped.map(skippedRowText).join('\n')}
              </DialogContentText>
            </Lines>
          </>
        )}
        <DialogContentText id={`${textId}-present`} sx={{ mt: 1 }}>
          {t('bookshelf_import_present', [present.length])}
        </DialogContentText>
        {present.length > 0 && (
          <Lines>
            <DialogContentText
              variant="body2"
              // One title to a line, each in its own direction.
              sx={{ whiteSpace: 'pre-line', unicodeBidi: 'plaintext' }}
            >
              {present.map((b) => b.title || b.isbn).join('\n')}
            </DialogContentText>
          </Lines>
        )}
        <FormControlLabel
          sx={{ mt: 1 }}
          control={
            <Switch
              checked={skipPresent}
              onChange={(_, checked) => setSkipPresent(checked)}
              slotProps={{ input: { role: 'switch' } }}
            />
          }
          label={t('bookshelf_import_skip_present')}
        />
        {blocked && <DialogContentText role="status">{t(blocked)}</DialogContentText>}
      </DialogContent>
      <DialogActions sx={{ flexWrap: 'wrap' }}>
        <Button autoFocus onClick={onCancel}>
          {t('cancel')}
        </Button>
        <Button
          disabled={blocked !== null}
          onClick={(e) => {
            // The second click of a double click on a shelf must not start the import. Only then:
            // browsers also count quick taps on the same spot as double clicks.
            if (pending.askedShelf && e.detail > 1) return;
            onConfirm(skipPresent);
          }}
        >
          {t('bookshelf_import_confirm')}
        </Button>
      </DialogActions>
    </>
  );
}
