// Port of the actions of lib/ui/home_screen/widgets/multi_select_fab.dart: the bulk edits of
// the global selection through the Repository (one lock, one transaction, one event each).
// Every action applies to ALL selected books, visible or not; after it those books are taken out
// of the selection and a snackbar reports the result. The Delete key opens the delete
// confirmation. While a write runs the dialog cannot be dismissed (so the selection stays what
// the user confirmed); when it fails the dialog stays open with what was typed, ready to retry.
import { Suspense, useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { t } from '../../../core/i18n/en';
import type { BookFormat } from '../../../core/constants/enums/book-format';
import { tg } from '../../../core/i18n/genres';
import { openEditor } from '../../../logic/open-editors';
import { normalizeSeries, type Book } from '../../../model/book';
import { MAX_GENRES, TooManyGenresError } from '../../../model/book-genre';
import type { BulkCheck } from '../../../resources/repository';
import type { BulkField } from '../../../resources/still-as-shown';
import { useAppStores } from '../../app-shell/app-stores';
import { useShortcut } from '../../app-shell/shortcuts-context';
import { useSnackbar } from '../../app-shell/snackbar-context';
import { useRepository } from '../../app-shell/use-repository';
import { useOpenEditor } from '../../common/use-open-editor';
import { BulkDeleteDialog, BulkFormatDialog, BulkTextDialog } from './bulk-dialogs-lazy';
import { BulkGenresDialog } from './bulk-genres-lazy';

export type BulkAction = 'format' | 'publisher' | 'author' | 'series' | 'genres' | 'delete';

interface OpenDialog {
  action: BulkAction;
  open: boolean;
  /** Changes on every opening, so the dialog starts from a clean state. */
  serial: number;
  /** What was selected then: syncing can take a book away, and the selection forgets it. */
  ids: ReadonlySet<number>;
  /** The books as the reader saw them: what is another by now is not replaced. */
  shown: readonly Book[];
  /** Why nothing was written, and what comes of trying again. */
  note?: string;
}

export function useBulkEdit({
  selecting,
  hidden,
  onClosed,
}: {
  selecting: boolean;
  hidden: number;
  /** A dialog is gone, and with it its hold on the focus. */
  onClosed: () => void;
}): {
  openAction: (action: BulkAction) => void;
  dialogs: ReactNode;
} {
  const { selected, library } = useAppStores();
  const repo = useRepository();
  const { notify } = useSnackbar();
  const [dialog, setDialog] = useState<OpenDialog | null>(null);
  const [busy, setBusy] = useState(false);
  useOpenEditor(!!dialog?.open);
  const isHere = useRef(false);
  useEffect(() => {
    isHere.current = true;
    return () => void (isHere.current = false);
  }, []);

  const openAction = useCallback(
    (action: BulkAction) => {
      const shown = library.getState().books;
      const { ids } = selected.getState();
      setDialog((d) => ({ action, open: true, serial: (d?.serial ?? 0) + 1, ids, shown }));
    },
    [library, selected],
  );
  const close = useCallback(() => setDialog((d) => (d ? { ...d, open: false } : d)), []);

  useShortcut('Delete', () => openAction('delete'), { enabled: selecting });

  const run = async (
    write: (ids: Set<number>, check?: BulkCheck) => Promise<unknown>,
    /** What must still be as it was shown; null: only that the books are there. */
    field?: BulkField | null,
  ) => {
    // The whole selection, hidden books included.
    const ids = new Set(dialog?.ids);
    if (ids.size === 0) {
      close();
      return;
    }
    setBusy(true);
    // Also when the page is left before it is written.
    const written = openEditor();
    try {
      if (field !== undefined) {
        const { ifUnchanged } = await import('./bulk-unchanged');
        const changed = await ifUnchanged(field, dialog!.shown, (check) => write(ids, check));
        // Now the reader is told: the next time the books count as they are now.
        if (changed) {
          setDialog((d) => d && { ...d, ...changed });
          if (!isHere.current) notify(t('bulk_update_unsuccessful_message'));
          // The second half of a double click has not read it.
          await new Promise((resolve) => setTimeout(resolve, 1000));
          return;
        }
      } else await write(ids);
      // Only what was written: anything selected since stays selected.
      selected.getState().deselectMany(ids);
      notify(t('update_successful_message'));
      close();
    } catch (error) {
      if (error instanceof TooManyGenresError) {
        notify(tg('bookshelf_genres_too_many', [MAX_GENRES]));
        return;
      }
      console.error('Bulk edit failed', error);
      notify(t('bulk_update_unsuccessful_message'));
    } finally {
      written();
      setBusy(false);
    }
  };

  // Cancel, the close button, Esc and a click on the backdrop do nothing while the write runs.
  const common = {
    hidden,
    note: dialog?.note,
    busy,
    onClose: busy ? () => undefined : close,
    onClosed,
  };
  const dialogs = dialog ? (
    <Suspense fallback={null}>
      {dialog.action === 'format' ? (
        <BulkFormatDialog
          key={dialog.serial}
          open={dialog.open}
          {...common}
          onSubmit={(format: BookFormat) =>
            void run((ids, check) => repo.bulkUpdateBookFormat(ids, format, check), 'bookFormat')
          }
        />
      ) : null}
      {dialog.action === 'author' || dialog.action === 'publisher' || dialog.action === 'series' ? (
        <BulkTextDialog
          key={dialog.serial}
          open={dialog.open}
          kind={dialog.action}
          {...common}
          onSubmit={(value) =>
            void run(
              (ids, check) =>
                dialog.action === 'author'
                  ? repo.bulkUpdateBookAuthor(ids, value, check)
                  : dialog.action === 'publisher'
                    ? repo.bulkUpdateBookPublisher(ids, value, check)
                    : repo.bulkUpdateBookSeries(ids, normalizeSeries(value)!, check),
              dialog.action as BulkField,
            )
          }
        />
      ) : null}
      {dialog.action === 'genres' ? (
        <BulkGenresDialog
          key={dialog.serial}
          open={dialog.open}
          {...common}
          selected={dialog.shown.filter(({ id }) => dialog.ids.has(id!))}
          onSubmit={(genres, how) =>
            void run((ids, check) => repo.bulkUpdateBookGenres(ids, genres, how, check), null)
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
    </Suspense>
  ) : null;

  return { openAction, dialogs };
}
