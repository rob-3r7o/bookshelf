// Port of the "are you sure" dialog of `_buildRestoreBackup`
// (lib/ui/settings_screen/settings_backup_screen.dart). The file is picked first, so the dialog
// can name it (plans/phase-5a.md, decision 8), and says how many books are there now.
import {
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogContentText,
  DialogTitle,
} from '@mui/material';
import { useId } from 'react';
import { t, type StringKey } from '../../core/i18n/en';

export function RestoreConfirmDialog({
  open,
  question,
  note,
  action,
  blocked,
  onCancel,
  onConfirm,
  onClosed,
}: {
  open: boolean;
  /** Names what is restored and the number of books now. */
  question: string;
  /** What becomes of the safety copy, when that needs saying. */
  note: string | null;
  /** The confirming button's text. */
  action: string;
  /** A job that is running: the restore waits for it. */
  blocked: StringKey | null;
  onCancel: () => void;
  onConfirm: () => void;
  /** The dialog is gone, and with it its hold on the focus. */
  onClosed: () => void;
}) {
  const titleId = useId();
  const textId = useId();
  return (
    <Dialog
      open={open}
      onClose={onCancel}
      aria-labelledby={titleId}
      aria-describedby={textId}
      slotProps={{ transition: { onExited: onClosed } }}
      fullWidth
      maxWidth="xs"
    >
      <DialogTitle id={titleId}>{t('are_you_sure')}</DialogTitle>
      <DialogContent sx={{ overflowWrap: 'anywhere' }}>
        <div id={textId}>
          <DialogContentText>{question}</DialogContentText>
          <DialogContentText sx={{ mt: 1 }}>{t('restore_backup_alert_content')}</DialogContentText>
          {note !== null && (
            <DialogContentText sx={{ mt: 1, fontWeight: 'bold' }}>{note}</DialogContentText>
          )}
        </div>
        {blocked && (
          <DialogContentText role="status" sx={{ mt: 1 }}>
            {t(blocked)}
          </DialogContentText>
        )}
      </DialogContent>
      <DialogActions sx={{ flexWrap: 'wrap' }}>
        <Button autoFocus onClick={onCancel}>
          {t('cancel')}
        </Button>
        <Button color="error" disabled={blocked !== null} onClick={onConfirm}>
          {action}
        </Button>
      </DialogActions>
    </Dialog>
  );
}
