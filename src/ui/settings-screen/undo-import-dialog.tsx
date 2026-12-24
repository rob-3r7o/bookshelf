// The question before the last CSV import is undone, after restore-confirm-dialog.tsx. No Dart
// counterpart.
import {
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogContentText,
  DialogTitle,
} from '@mui/material';
import { useId, useState } from 'react';
import { t, type StringKey } from '../../core/i18n/en';
import type { UndoableImport } from '../../resources/undo-import';
import { importDate } from './use-undoable-import';

export function UndoImportDialog({
  last,
  blocked,
  onCancel,
  onConfirm,
  onClosed,
}: {
  /** The import that is asked about; null closes the question. */
  last: UndoableImport | null;
  /** A job that is running: undoing waits for it. */
  blocked: StringKey | null;
  onCancel: () => void;
  onConfirm: (id: number) => void;
  /** The dialog is gone, and with it its hold on the focus. */
  onClosed: () => void;
}) {
  const titleId = useId();
  const textId = useId();
  /** The numbers follow the library, but stay while the dialog fades out. */
  const [shown, setShown] = useState(last);
  if (last !== null && last !== shown) setShown(last);
  return (
    <Dialog
      open={last !== null}
      onClose={onCancel}
      aria-labelledby={titleId}
      aria-describedby={textId}
      slotProps={{ transition: { onExited: onClosed } }}
      fullWidth
      maxWidth="xs"
    >
      <DialogTitle id={titleId}>{t('are_you_sure')}</DialogTitle>
      <DialogContent sx={{ overflowWrap: 'anywhere' }}>
        {shown && (
          <div id={textId}>
            <DialogContentText>
              {t('bookshelf_undo_import_question', [importDate(shown)])}
            </DialogContentText>
            <DialogContentText sx={{ mt: 1, fontWeight: 'bold' }}>
              {t('bookshelf_undo_import_removes', [shown.unchanged])}
            </DialogContentText>
            {shown.changed > 0 && (
              <DialogContentText sx={{ mt: 1 }}>
                {t('bookshelf_undo_import_keeps', [shown.changed])}
              </DialogContentText>
            )}
            <DialogContentText sx={{ mt: 1 }}>{t('bookshelf_undo_import_again')}</DialogContentText>
          </div>
        )}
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
        {/* Not "Undo": some languages have one word for that and for "Cancel". */}
        <Button
          color="error"
          disabled={blocked !== null}
          onClick={() => shown && onConfirm(shown.id)}
        >
          {t('delete_books')}
        </Button>
      </DialogActions>
    </Dialog>
  );
}
