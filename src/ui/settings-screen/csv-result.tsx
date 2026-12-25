// What a CSV export or import did: the exported file with Download and Share, what an import wrote and the
// question about covers, what undoing it removed, or why it failed. Ports `showRestoreMissingCoversDialog`
// (lib/core/helpers/backup/backup_general.dart), which is asked in the report instead of a dialog,
// so that it waits for a user who has left the screen (plans/phase-5a.md contracts 5 and 8).
import { Alert, Button, Stack, Typography } from '@mui/material';
import { useId, type MouseEvent, type ReactNode } from 'react';
import { t } from '../../core/i18n/en';
import type { JobReport, ReadyFile } from '../../logic/library-job-store';
import { FileActions, Lines } from './backup-result';
import { skippedRowText } from './csv-errors';
import { waitingSx } from './waiting-sx';

type Done<K> = Extract<JobReport, { status: 'done' }> & { kind: K };

const closeButton = () => ({ closeButton: { 'aria-label': t('bookshelf_close') } });
/** Long words wrap: with large text on a small phone they do not fit beside the two icons. */
const alertSx = {
  '& .MuiAlert-message': { minWidth: 0, flex: 1, overflowWrap: 'anywhere' },
} as const;

export function CsvReady({
  report,
  onClose,
  ...actions
}: {
  report: Done<'csv-export'>;
  file: ReadyFile | null;
  outdated: boolean;
  onSaved: (file: ReadyFile) => void;
  onCreateAgain: () => void;
  onClose: () => void;
}) {
  return (
    <Alert
      severity="success"
      role="group"
      aria-label={t('export_csv')}
      data-testid="csv-report"
      onClose={onClose}
      slotProps={closeButton()}
      sx={alertSx}
    >
      <Lines>
        <div>{t('bookshelf_csv_created')}</div>
        <div>{report.name}</div>
      </Lines>
      <FileActions {...actions} />
    </Alert>
  );
}

export function ImportDone({
  report,
  busy,
  onCovers,
  onNoCovers,
  onUndo,
  undoWaits,
  onClose,
}: {
  report: Done<'csv-import'>;
  busy: boolean;
  onCovers: () => void;
  onNoCovers: () => void;
  /** Null for an import that added no book. */
  onUndo: ((e: MouseEvent<HTMLElement>) => void) | null;
  /** It is not yet known that the import can be undone, or it cannot be any more. */
  undoWaits: boolean;
  onClose: () => void;
}) {
  const questionId = useId();
  /** In the library; the others are in the trash. */
  const added = report.ids.length - report.trashed;
  return (
    <Alert
      severity="success"
      role="group"
      aria-label={t('import_successful')}
      data-testid="import-report"
      onClose={onClose}
      slotProps={closeButton()}
      sx={alertSx}
    >
      <Lines>
        <div>{t('import_successful')}</div>
        <div>{t('bookshelf_import_added', [added])}</div>
        {report.trashed > 0 && <div>{t('bookshelf_import_trashed', [report.trashed])}</div>}
        <div>{t('bookshelf_import_left_out', [report.present])}</div>
        {report.skipped.length > 0 && (
          <>
            <div>{t('bookshelf_import_skipped_rows', [report.skipped.length])}</div>
            {/* One text: a long file must not make thousands of elements. */}
            <div style={{ whiteSpace: 'pre-line' }}>
              {report.skipped.map(skippedRowText).join('\n')}
            </div>
          </>
        )}
      </Lines>
      {added > 0 && (
        <Stack role="group" aria-labelledby={questionId} sx={{ mt: 1 }}>
          <Typography id={questionId} variant="body2" sx={{ fontWeight: 'bold' }}>
            {t('try_downloading_covers')}
          </Typography>
          <Stack direction="row" sx={{ flexWrap: 'wrap', gap: 1, mt: 1 }}>
            <Button variant="contained" onClick={onCovers}>
              {t('yes')}
            </Button>
            <Button variant="outlined" onClick={onNoCovers}>
              {t('no')}
            </Button>
          </Stack>
        </Stack>
      )}
      {onUndo && (
        <Button
          variant="outlined"
          color="inherit"
          aria-haspopup="dialog"
          aria-disabled={busy || undoWaits || undefined}
          sx={[waitingSx, { mt: 2 }]}
          onClick={(e) => {
            if (busy || undoWaits) return;
            e.currentTarget.focus();
            onUndo(e);
          }}
        >
          {t('bookshelf_undo_import')}
        </Button>
      )}
    </Alert>
  );
}

export function UndoDone({
  report,
  onClose,
}: {
  report: Done<'undo-import'>;
  onClose: () => void;
}) {
  return (
    <Alert
      severity="success"
      role="group"
      aria-label={t('bookshelf_import_undone')}
      data-testid="undo-report"
      onClose={onClose}
      slotProps={closeButton()}
      sx={alertSx}
    >
      <div>{t('bookshelf_import_undone')}</div>
      <div>{t('bookshelf_import_undone_removed', [report.removed])}</div>
      {report.kept > 0 && <div>{t('bookshelf_undo_import_keeps', [report.kept])}</div>}
    </Alert>
  );
}

export function CsvFailed({
  name,
  lines,
  onClose,
}: {
  /** The file the failure is about, when it is about one. */
  name?: ReactNode;
  lines: readonly string[];
  onClose: () => void;
}) {
  return (
    <Alert
      severity="error"
      data-testid="csv-error"
      onClose={onClose}
      slotProps={closeButton()}
      sx={alertSx}
    >
      <Lines>
        {name && <div>{name}</div>}
        <div style={{ whiteSpace: 'pre-line' }}>{lines.join('\n')}</div>
      </Lines>
    </Alert>
  );
}
