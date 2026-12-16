// Port of the actions of lib/ui/home_screen/widgets/multi_select_fab.dart: the four bulk edits of
// the global selection through the Repository (one lock, one transaction, one event each).
// Every action applies to ALL selected books, visible or not; after it the selection is cleared
// and a snackbar reports the result. The Delete key opens the delete confirmation.
import { useCallback, useState, type ReactNode } from 'react';
import { t } from '../../../core/i18n/en';
import type { BookFormat } from '../../../core/constants/enums/book-format';
import { useAppStores } from '../../app-shell/app-stores';
import { useShortcut } from '../../app-shell/shortcuts-context';
import { useSnackbar } from '../../app-shell/snackbar-context';
import { useRepository } from '../../app-shell/use-repository';
import { BulkDeleteDialog, BulkFormatDialog, BulkTextDialog } from './bulk-edit-dialogs';

export type BulkAction = 'format' | 'publisher' | 'author' | 'delete';

interface OpenDialog {
  action: BulkAction;
  open: boolean;
  /** Changes on every opening, so the dialog starts from a clean state. */
  serial: number;
}

export function useBulkEdit({ selecting, hidden }: { selecting: boolean; hidden: number }): {
  openAction: (action: BulkAction) => void;
  dialogs: ReactNode;
} {
  const { selected } = useAppStores();
  const repo = useRepository();
  const { notify } = useSnackbar();
  const [dialog, setDialog] = useState<OpenDialog | null>(null);
  const [busy, setBusy] = useState(false);

  const openAction = useCallback((action: BulkAction) => {
    setDialog((d) => ({ action, open: true, serial: (d?.serial ?? 0) + 1 }));
  }, []);
  const close = useCallback(() => setDialog((d) => (d ? { ...d, open: false } : d)), []);

  useShortcut('Delete', () => openAction('delete'), { enabled: selecting });

  const run = async (write: (ids: Set<number>) => Promise<unknown>) => {
    // The whole selection at the moment of confirming, hidden books included.
    const ids = new Set(selected.getState().ids);
    if (ids.size === 0) {
      close();
      return;
    }
    setBusy(true);
    try {
      await write(ids);
      selected.getState().clear();
      notify(t('update_successful_message'));
    } catch (error) {
      console.error('Bulk edit failed', error);
      notify(t('bulk_update_unsuccessful_message'));
    } finally {
      setBusy(false);
      close();
    }
  };

  const common = { hidden, busy, onClose: close };
  const dialogs = dialog ? (
    <>
      {dialog.action === 'format' ? (
        <BulkFormatDialog
          key={dialog.serial}
          open={dialog.open}
          {...common}
          onSubmit={(format: BookFormat) =>
            void run((ids) => repo.bulkUpdateBookFormat(ids, format))
          }
        />
      ) : null}
      {dialog.action === 'author' || dialog.action === 'publisher' ? (
        <BulkTextDialog
          key={dialog.serial}
          open={dialog.open}
          kind={dialog.action}
          {...common}
          onSubmit={(value) =>
            void run((ids) =>
              dialog.action === 'author'
                ? repo.bulkUpdateBookAuthor(ids, value)
                : repo.bulkUpdateBookPublisher(ids, value),
            )
          }
        />
      ) : null}
      {dialog.action === 'delete' ? (
        <BulkDeleteDialog
          key={dialog.serial}
          open={dialog.open}
          {...common}
          onConfirm={() => void run((ids) => repo.bulkSetDeleted(ids, true))}
        />
      ) : null}
    </>
  ) : null;

  return { openAction, dialogs };
}
