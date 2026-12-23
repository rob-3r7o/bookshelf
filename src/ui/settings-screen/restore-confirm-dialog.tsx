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
import { t } from '../../core/i18n/en';

export function RestoreConfirmDialog({
  open,
  question,
  note,
  action,
  onCancel,
  onConfirm,
}: {
  open: boolean;
  /** Names what is restored and the number of books now. */
  question: string;
  /** What becomes of the safety copy, when that needs saying. */
  note: string | null;
  /** The confirming button's text. */
  action: string;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const titleId = useId();
  const textId = useId();
  return (
    <Dialog
      open={open}
      onClose={onCancel}
      aria-labelledby={titleId}
      aria-describedby={textId}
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
      </DialogContent>
      <DialogActions sx={{ flexWrap: 'wrap' }}>
        <Button autoFocus onClick={onCancel}>
          {t('cancel')}
        </Button>
        <Button color="error" onClick={onConfirm}>
          {action}
        </Button>
      </DialogActions>
    </Dialog>
  );
}
