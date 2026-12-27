// Confirmation shown while the router blocker holds a navigation (see use-unsaved-changes.ts).
import {
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogContentText,
  DialogTitle,
} from '@mui/material';
import type { Blocker } from 'react-router';
import { t } from '../../core/i18n/en';

export function UnsavedChangesDialog({
  blocker,
  onDiscard,
}: {
  blocker: Blocker;
  /** Called when the user confirms leaving, before the navigation proceeds. */
  onDiscard?: () => void;
}) {
  return (
    <DiscardChangesDialog
      open={blocker.state === 'blocked'}
      onKeep={() => blocker.state === 'blocked' && blocker.reset()}
      onDiscard={() => {
        if (blocker.state !== 'blocked') return;
        onDiscard?.();
        blocker.proceed();
      }}
    />
  );
}

/** The same question where the page is not left. */
export function DiscardChangesDialog({
  open,
  onKeep,
  onDiscard,
}: {
  open: boolean;
  onKeep: () => void;
  onDiscard: () => void;
}) {
  return (
    <Dialog
      open={open}
      onClose={onKeep}
      aria-labelledby="unsaved-title"
      aria-describedby="unsaved-body"
    >
      <DialogTitle id="unsaved-title">{t('bookshelf_unsaved_changes_title')}</DialogTitle>
      <DialogContent>
        <DialogContentText id="unsaved-body">
          {t('bookshelf_unsaved_changes_body')}
        </DialogContentText>
      </DialogContent>
      <DialogActions>
        <Button autoFocus onClick={onKeep}>
          {t('bookshelf_unsaved_keep')}
        </Button>
        <Button color="error" onClick={onDiscard}>
          {t('bookshelf_unsaved_discard')}
        </Button>
      </DialogActions>
    </Dialog>
  );
}
