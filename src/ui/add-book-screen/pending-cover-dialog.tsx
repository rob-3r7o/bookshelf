// Port of `_checkIfWaitForCoverDownload` (add_book_screen.dart:193-245): Save pressed while the
// cover is still downloading asks to wait or to save without it (plans/phase-3.md contract 4).
// The safe choice (wait) has the focus; Escape or a click outside keeps editing.
import { Button, Dialog, DialogActions, DialogContent, DialogContentText } from '@mui/material';
import { t } from '../../core/i18n/en';

export function PendingCoverDialog({
  open,
  onWait,
  onSaveWithout,
  onClose,
}: {
  open: boolean;
  onWait: () => void;
  onSaveWithout: () => void;
  /** Escape or a click outside: back to the form, nothing saved. */
  onClose: () => void;
}) {
  return (
    <Dialog
      open={open}
      onClose={onClose}
      aria-labelledby="pending-cover-text"
      data-testid="pending-cover-dialog"
    >
      <DialogContent sx={{ pt: 3 }}>
        <DialogContentText id="pending-cover-text" sx={{ color: 'text.primary' }}>
          {t('cover_still_downloaded')}
        </DialogContentText>
      </DialogContent>
      <DialogActions sx={{ flexWrap: 'wrap', gap: 0.5 }}>
        <Button autoFocus onClick={onWait} data-testid="pending-cover-wait">
          {t('wait_for_downloading_to_finish')}
        </Button>
        <Button color="error" onClick={onSaveWithout} data-testid="pending-cover-without">
          {t('save_without_cover')}
        </Button>
      </DialogActions>
    </Dialog>
  );
}
