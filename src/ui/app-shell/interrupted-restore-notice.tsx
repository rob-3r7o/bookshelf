// Says at the next start how a restore ended that never reported back, on whichever screen the
// user lands (plans/phase-5a.md contract 7). No Dart equivalent: see resources/restore-marker.ts.
import { Button, Dialog, DialogActions, DialogContent, DialogContentText } from '@mui/material';
import { useEffect, useId, useState } from 'react';
import { t } from '../../core/i18n/en';
import {
  clearRestoreMarker,
  interruptedRestore,
  type InterruptedRestore,
} from '../../resources/restore-marker';
import { useAppLibrary } from './app-stores';

export function InterruptedRestoreNotice() {
  const { db } = useAppLibrary();
  const [found, setFound] = useState<InterruptedRestore | null>(null);
  const [open, setOpen] = useState(false);
  const textId = useId();

  useEffect(() => {
    let live = true;
    interruptedRestore(db).then(
      (result) => {
        if (!live || !result) return;
        setFound(result);
        setOpen(true);
      },
      (e: unknown) => console.warn('Restore marker not read', e),
    );
    return () => {
      live = false;
    };
  }, [db]);

  // Seen: only now is the marker removed, so a reload before that shows the notice again.
  const close = () => {
    setOpen(false);
    if (found) void clearRestoreMarker(db, found.generation);
  };

  return (
    <Dialog open={open} onClose={close} aria-labelledby={textId} maxWidth="xs">
      <DialogContent>
        <DialogContentText id={textId}>
          {found &&
            t(
              found.outcome === 'completed'
                ? 'bookshelf_restore_interrupted_completed'
                : 'bookshelf_restore_interrupted_not_completed',
            )}
        </DialogContentText>
      </DialogContent>
      <DialogActions>
        <Button autoFocus onClick={close}>
          {t('ok')}
        </Button>
      </DialogActions>
    </Dialog>
  );
}
