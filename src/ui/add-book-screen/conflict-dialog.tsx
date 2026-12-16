// Bookshelf addition (plans/phase-2.md, contract 3; no Dart equivalent: Openreads writes the edited
// copy over whatever is stored). Shown when a guarded save finds that the stored book changed
// after the form was opened (or that it is gone). The draft is always kept.
import {
  Button,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogContentText,
  DialogTitle,
} from '@mui/material';
import { t } from '../../core/i18n/en';
import { ab } from './strings';

export type ConflictKind = 'changed' | 'missing';

export function ConflictDialog({
  kind,
  busy,
  onKeepEditing,
  onReload,
  onOverwrite,
  onLeave,
}: {
  /** null = closed. */
  kind: ConflictKind | null;
  /** The overwrite is being written. */
  busy: boolean;
  onKeepEditing: () => void;
  onReload: () => void;
  onOverwrite: () => void;
  /** Missing book: leave the page, discarding the draft. */
  onLeave: () => void;
}) {
  return (
    <Dialog
      open={kind !== null}
      onClose={() => !busy && onKeepEditing()}
      aria-labelledby="conflict-title"
      aria-describedby="conflict-body"
      data-testid="conflict-dialog"
    >
      <DialogTitle id="conflict-title">
        {ab(kind === 'missing' ? 'bookshelf_missing_title' : 'bookshelf_conflict_title')}
      </DialogTitle>
      <DialogContent>
        <DialogContentText id="conflict-body">
          {ab(kind === 'missing' ? 'bookshelf_missing_body' : 'bookshelf_conflict_body')}
        </DialogContentText>
      </DialogContent>
      <DialogActions sx={{ flexWrap: 'wrap', gap: 0.5 }}>
        <Button autoFocus onClick={onKeepEditing} disabled={busy}>
          {t('bookshelf_unsaved_keep')}
        </Button>
        {kind === 'missing' ? (
          <Button color="error" onClick={onLeave}>
            {t('bookshelf_go_home')}
          </Button>
        ) : (
          <>
            <Button onClick={onReload} disabled={busy}>
              {ab('bookshelf_conflict_reload')}
            </Button>
            <Button
              color="error"
              variant="contained"
              onClick={onOverwrite}
              disabled={busy}
              startIcon={busy ? <CircularProgress size={16} color="inherit" /> : undefined}
            >
              {ab('bookshelf_conflict_overwrite')}
            </Button>
          </>
        )}
      </DialogActions>
    </Dialog>
  );
}
