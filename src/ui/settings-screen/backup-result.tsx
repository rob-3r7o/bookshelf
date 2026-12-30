// What the last backup or restore did: the ready file with Save and Share, the restore's
// report, or why it failed. Ports the sharing of `_startCreatingCloudBackup`
// (lib/ui/settings_screen/settings_backup_screen.dart); Dart reports the rest in snackbars, which
// cannot hold what the web has to say (plans/phase-5a.md contracts 5 to 7). The CSV reports
// (csv-result.tsx) reuse the buttons and boxes here.
import { Alert, Box, Button, LinearProgress, Stack, Typography } from '@mui/material';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { tf } from '../../core/i18n/save-file';
import type { RestoreReport } from '../../core/helpers/backup/backup-import';
import { t, type StringKey } from '../../core/i18n/en';
import { tg } from '../../core/i18n/genres';
import type { JobReport, ReadyFile } from '../../logic/library-job-store';
import { useAppLibrary } from '../app-shell/app-stores';
import { isolate } from '../common/rtl';
import { backupErrorText, unreadableEntryTexts } from './backup-errors';
import { canChoosePlace } from './save-file';
import { useSaveFile } from './use-save-file';
import { waitingSx } from './waiting-sx';

export function JobProgress({ label }: { label: StringKey }) {
  return (
    <Box data-testid="job-progress">
      <LinearProgress aria-label={t(label)} />
      <Typography sx={{ mt: 1, textAlign: 'center', fontWeight: 'bold' }}>{t(label)}</Typography>
    </Box>
  );
}

/** Long lists scroll inside the box; long names wrap. */
export function Lines({ children }: { children: ReactNode }) {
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
        const names = ids.map((id) => isolate(byId.get(id) ?? `#${id}`));
        setTitles({ ids, text: names.join(', ') });
      },
      () => live && setTitles({ ids, text: String(ids.length) }),
    );
    return () => {
      live = false;
    };
  }, [db, ids]);
  return titles?.ids === ids ? titles.text : '…';
}

interface FileActionsProps {
  /** Null once the screen was left: the report then offers to create it again. */
  file: ReadyFile | null;
  /** The library changed since the file was created. */
  outdated: boolean;
  onSaved: (file: ReadyFile) => void;
  onCreateAgain: () => void;
}

/** Save (or Download, where the browser lets nobody choose the place) and Share for the ready bytes of a backup or CSV file. */
export function FileActions({ file, outdated, onSaved, onCreateAgain }: FileActionsProps) {
  const shareable = file?.data ?? null;
  const offerShare = useMemo(() => shareable !== null && canShare(shareable), [shareable]);
  const [shareFailed, setShareFailed] = useState<File | null>(null);

  const { saving, save, message } = useSaveFile();

  const saveIt = async () => {
    if (!file || !shareable) return;
    setShareFailed(null);
    if (await save(shareable, file.name)) onSaved(file);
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
    <>
      {file && outdated && (
        <Typography variant="body2" sx={{ mt: 1, fontWeight: 'bold' }}>
          {t('bookshelf_file_outdated')}
        </Typography>
      )}
      <Stack direction="row" sx={{ flexWrap: 'wrap', gap: 1, mt: 1 }}>
        {file ? (
          <>
            <Button
              variant="contained"
              aria-disabled={saving || undefined}
              sx={waitingSx}
              onClick={() => void saveIt()}
            >
              {canChoosePlace() ? tf('bookshelf_save_as') : t('bookshelf_download')}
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
      {file && !canChoosePlace() && (
        <Typography variant="body2" sx={{ mt: 1 }}>
          {tf(offerShare ? 'bookshelf_save_hint_share' : 'bookshelf_save_hint')}
        </Typography>
      )}
      {file && message(shareable)}
      {shareable && shareFailed === shareable && (
        <Typography variant="body2" role="alert" sx={{ mt: 1 }}>
          {t('bookshelf_share_failed')}
        </Typography>
      )}
    </>
  );
}

interface ReadyProps extends FileActionsProps {
  report: Extract<JobReport, { status: 'done' }> & { kind: 'backup' };
  onClose: () => void;
}

export function BackupReady({ report, onClose, ...actions }: ReadyProps) {
  const { books, covers, missingCovers } = report.report;
  const titles = useTitles(missingCovers);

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
      <FileActions {...actions} />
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
        {report.genresDamaged > 0 && (
          <div>{tg('bookshelf_genres_damaged', [report.genresDamaged])}</div>
        )}
        <div>{t(GOALS[report.challenges])}</div>
        {report.settings && <div>{t('bookshelf_restore_settings_restored')}</div>}
      </Lines>
    </Alert>
  );
}

export function JobFailed({
  error,
  text = backupErrorText(error),
  onClose,
  children,
}: {
  error: unknown;
  /** Another wording of the error. */
  text?: string;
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
        <div>{text}</div>
        {entries.map((line) => (
          <div key={line}>{line}</div>
        ))}
      </Lines>
      {children}
    </Alert>
  );
}
