// What the last backup or restore did: the ready file with Download and Share, the restore's
// report, or why it failed. Ports the sharing of `_startCreatingCloudBackup`
// (lib/ui/settings_screen/settings_backup_screen.dart); Dart reports the rest in snackbars, which
// cannot hold what the web has to say (plans/phase-5a.md contracts 5 to 7).
import { Alert, Box, Button, Stack, Typography } from '@mui/material';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import type { RestoreReport } from '../../core/helpers/backup/backup-import';
import { t, type StringKey } from '../../core/i18n/en';
import type { JobReport, ReadyFile } from '../../logic/library-job-store';
import { useAppLibrary } from '../app-shell/app-stores';
import { backupErrorText, unreadableEntryTexts } from './backup-errors';
import { downloadFile } from './download-file';

/** Long lists scroll inside the box; long names wrap. */
function Lines({ children }: { children: ReactNode }) {
  return (
    <Box
      // Safari does not let the keyboard into a scrolling box by itself.
      ref={(box: HTMLElement | null) => {
        if (box) box.tabIndex = box.scrollHeight > box.clientHeight ? 0 : -1;
      }}
      sx={{ maxHeight: 240, overflowY: 'auto', overflowWrap: 'anywhere' }}
    >
      {children}
    </Box>
  );
}

function canShare(file: File): boolean {
  if (typeof navigator.share !== 'function' || typeof navigator.canShare !== 'function')
    return false;
  try {
    return navigator.canShare({ files: [file] });
  } catch {
    return false;
  }
}

/** The titles of the books with these ids, for a list of what has no cover. */
function useTitles(ids: readonly number[]): string {
  const { db } = useAppLibrary();
  const [titles, setTitles] = useState<{ ids: readonly number[]; text: string }>();
  useEffect(() => {
    if (ids.length === 0) return;
    let live = true;
    db.select('SELECT id, title FROM booksTable').then(
      (rows) => {
        if (!live) return;
        const byId = new Map(rows.map((r) => [Number(r.id), String(r.title)]));
        setTitles({ ids, text: ids.map((id) => byId.get(id) ?? `#${id}`).join(', ') });
      },
      () => live && setTitles({ ids, text: String(ids.length) }),
    );
    return () => {
      live = false;
    };
  }, [db, ids]);
  return titles?.ids === ids ? titles.text : '…';
}

interface ReadyProps {
  report: Extract<JobReport, { status: 'done' }> & { kind: 'backup' };
  /** Null once the screen was left: the report then offers to create it again. */
  file: ReadyFile | null;
  /** The library changed since the file was created. */
  outdated: boolean;
  onSaved: (file: ReadyFile) => void;
  onCreateAgain: () => void;
  onClose: () => void;
}

export function BackupReady({
  report,
  file,
  outdated,
  onSaved,
  onCreateAgain,
  onClose,
}: ReadyProps) {
  const shareable = file?.data ?? null;
  const offerShare = useMemo(() => shareable !== null && canShare(shareable), [shareable]);
  const [shareFailed, setShareFailed] = useState<File | null>(null);
  const { books, covers, missingCovers } = report.report;
  const titles = useTitles(missingCovers);

  const download = () => {
    if (!file || !shareable) return;
    downloadFile(shareable, file.name);
    onSaved(file);
  };
  // `share` is called before anything is awaited: it needs the click's user activation.
  const share = () => {
    if (!file || !shareable) return;
    setShareFailed(null);
    navigator.share({ files: [shareable] }).then(
      () => onSaved(file),
      (reason: unknown) => {
        // Cancelled by the user, or a second tap while the share panel is open: nothing to say.
        const name = (reason as { name?: unknown } | null)?.name;
        if (name !== 'AbortError' && name !== 'InvalidStateError') setShareFailed(shareable);
      },
    );
  };

  return (
    <Alert
      severity="success"
      role="group"
      aria-label={t('bookshelf_backup_created')}
      data-testid="backup-report"
      onClose={onClose}
      slotProps={{ closeButton: { 'aria-label': t('bookshelf_close') } }}
      sx={{ '& .MuiAlert-message': { minWidth: 0, flex: 1 } }}
    >
      <Lines>
        <div>{t('bookshelf_backup_created')}</div>
        <div>{report.name}</div>
        <div>{t('bookshelf_report_books', [books])}</div>
        <div>{t('bookshelf_report_covers', [covers])}</div>
        {missingCovers.length > 0 && <div>{t('bookshelf_backup_missing_covers', [titles])}</div>}
      </Lines>
      {file && outdated && (
        <Typography variant="body2" sx={{ mt: 1, fontWeight: 'bold' }}>
          {t('bookshelf_file_outdated')}
        </Typography>
      )}
      <Stack direction="row" sx={{ flexWrap: 'wrap', gap: 1, mt: 1 }}>
        {file ? (
          <>
            <Button variant="contained" onClick={download}>
              {t('bookshelf_download')}
            </Button>
            {offerShare && (
              <Button variant="outlined" onClick={share}>
                {t('share')}
              </Button>
            )}
          </>
        ) : null}
        {(!file || outdated) && (
          <Button variant="outlined" onClick={onCreateAgain}>
            {t('bookshelf_create_again')}
          </Button>
        )}
      </Stack>
      {shareable && shareFailed === shareable && (
        <Typography variant="body2" role="alert" sx={{ mt: 1 }}>
          {t('bookshelf_share_failed')}
        </Typography>
      )}
    </Alert>
  );
}

const GOALS: Readonly<Record<RestoreReport['challenges'], StringKey>> = {
  restored: 'bookshelf_restore_goals_restored',
  cleared: 'bookshelf_restore_goals_cleared',
  kept: 'bookshelf_restore_goals_kept',
};

export function RestoreDone({ report, onClose }: { report: RestoreReport; onClose: () => void }) {
  const titles = useTitles(report.coversMissing);
  return (
    <Alert
      severity="success"
      role="group"
      aria-label={t('restore_successfull')}
      data-testid="restore-report"
      onClose={onClose}
      slotProps={{ closeButton: { 'aria-label': t('bookshelf_close') } }}
      sx={{ '& .MuiAlert-message': { minWidth: 0, flex: 1 } }}
    >
      <Lines>
        <div>{t('restore_successfull')}</div>
        <div>{t('bookshelf_report_books', [report.books])}</div>
        <div>{t('bookshelf_report_covers', [report.covers])}</div>
        {report.coversMissing.length > 0 && (
          <div>{t('bookshelf_restore_missing_covers', [titles])}</div>
        )}
        {report.uuidsRegenerated > 0 && (
          <div>{t('bookshelf_restore_regenerated_ids', [report.uuidsRegenerated])}</div>
        )}
        <div>{t(GOALS[report.challenges])}</div>
      </Lines>
    </Alert>
  );
}

export function JobFailed({
  error,
  onClose,
  children,
}: {
  error: unknown;
  onClose: () => void;
  /** What can be done about it. */
  children?: ReactNode;
}) {
  const entries = unreadableEntryTexts(error);
  return (
    <Alert
      severity="error"
      data-testid="job-error"
      onClose={onClose}
      slotProps={{ closeButton: { 'aria-label': t('bookshelf_close') } }}
      sx={{ '& .MuiAlert-message': { minWidth: 0, flex: 1 } }}
    >
      <Lines>
        <div>{backupErrorText(error)}</div>
        {entries.map((line) => (
          <div key={line}>{line}</div>
        ))}
      </Lines>
      {children}
    </Alert>
  );
}
