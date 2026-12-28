// Port of lib/ui/settings_screen/settings_backup_screen.dart (the Openreads backup section; the
// CSV section is csv-section.tsx).
// Deviations (plans/phase-5a.md): a backup is built first, then downloaded or shared (contract 6;
// "Create cloud backup" is the Share button, decision 9); the file is picked before the question
// (decision 8); a copy of the library is kept before every restore (contract 7); storage status
// and the backup reminder switch are new; the v1 to v2 migration is not ported.
import RestoreIcon from '@mui/icons-material/Restore';
import SaveIcon from '@mui/icons-material/Save';
import { Box, Button, ListItem, ListItemText, Stack, Switch, Typography } from '@mui/material';
import { useEffect, useId, useRef, useState, type ChangeEvent } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { t, type StringKey } from '../../core/i18n/en';
import { tf } from '../../core/i18n/save-file';
import { formatDateTime } from '../../core/i18n/dates';
import { BACKUP_MIME, type JobKind, type RestoreSource } from '../../logic/library-job-store';
import { DartDateTime } from '../../model/dart-date-time';
import { openSafetyCopy, type SafetyCopyFile } from '../../resources/safety-copy';
import {
  useAppLibrary,
  useAppStores,
  useBackupReminder,
  useLibraryJobs,
} from '../app-shell/app-stores';
import { paths, type BackupArrival } from '../app-shell/routes';
import { ScreenAppBar } from '../app-shell/screen-app-bar';
import { useSnackbar } from '../app-shell/snackbar-context';
import { Announcer } from './announcer';
import { focusOnArrival } from './arrival-focus';
import { BackupReady, JobFailed, JobProgress, RestoreDone } from './backup-result';
import { CsvSection } from './csv-section';
import { canChoosePlace } from './save-file';
import { useSaveFile } from './use-save-file';
import { RUNNING } from './job-running';
import { RestoreConfirmDialog } from './restore-confirm-dialog';
import { Section, Tile } from './settings-parts';
import { waitingSx } from './waiting-sx';

const DONE: Readonly<Record<JobKind, StringKey>> = {
  backup: 'bookshelf_backup_created',
  'csv-export': 'bookshelf_csv_created',
  restore: 'restore_successfull',
  'csv-import': 'import_successful',
  'undo-import': 'bookshelf_import_undone',
};

/** What the user is asked before a restore. */
interface Question {
  source: RestoreSource;
  books: number;
  skipSafetyCopy: boolean;
}

const dateText = (date: Date) => formatDateTime(DartDateTime.fromEpochMs(date.getTime()));

type Storage = 'granted' | 'denied' | 'unsupported';
const STORAGE_TEXT: Readonly<Record<Storage, StringKey>> = {
  granted: 'bookshelf_storage_granted',
  denied: 'bookshelf_storage_denied',
  unsupported: 'bookshelf_storage_unsupported',
};

/** Whether the browser promised to keep the data (database/storage-persistence.ts asked for it). */
function useStorageStatus(): Storage | null {
  const [status, setStatus] = useState<Storage | null>(null);
  useEffect(() => {
    let live = true;
    const storage = (navigator as { storage?: Partial<StorageManager> }).storage;
    const read = () =>
      void Promise.resolve(storage?.persisted?.()).then(
        (kept) =>
          live && setStatus(kept === undefined ? 'unsupported' : kept ? 'granted' : 'denied'),
        () => live && setStatus('denied'),
      );
    read();
    // The browser may still be asking the user when the screen opens.
    window.addEventListener('focus', read);
    return () => {
      live = false;
      window.removeEventListener('focus', read);
    };
  }, []);
  return status;
}

export function SettingsBackupScreen() {
  const lib = useAppLibrary();
  const { jobs, backupReminder } = useAppStores();
  const job = useLibraryJobs((s) => s.job);
  const report = useLibraryJobs((s) => s.report);
  const file = useLibraryJobs((s) => s.file);
  const revision = useBackupReminder((s) => s.revision);
  const reminderOn = useBackupReminder((s) => s.enabled);
  const storage = useStorageStatus();
  const navigate = useNavigate();
  const { notify } = useSnackbar();

  const [copy, setCopy] = useState<SafetyCopyFile | null>(null);
  const [question, setQuestion] = useState<Question | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  /** Something other than a job went wrong, e.g. the database is gone after a crash. */
  const [problem, setProblem] = useState<{ error: unknown } | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const createTile = useRef<HTMLButtonElement>(null);
  const restoreTile = useRef<HTMLButtonElement>(null);
  /** "Restore without a copy" goes away: the focus moves once the dialog has let go of it. */
  const focusRestoreTile = useRef(false);
  const reminderId = useId();
  /** A CSV file is being read: not a job, but the other actions wait all the same. */
  const [reading, setReading] = useState(false);
  const working = job !== null;
  const busy = working || reading;
  const arrival = (useLocation().state as Partial<BackupArrival> | null)?.focus;

  useEffect(() => {
    if (arrival === 'restore') focusOnArrival(restoreTile.current);
  }, [arrival]);

  // A build is cancelled and a ready file dropped with the screen; a restore goes on.
  useEffect(() => () => jobs.getState().leaveScreen(), [jobs]);

  // Home with a message, only for a user who is still here when the restore ends.
  useEffect(
    () =>
      jobs.subscribe((state, previous) => {
        if (previous.job?.kind !== 'restore' || state.job) return;
        if (state.report?.status !== 'done') return;
        notify(t('restore_successfull'));
        void navigate(paths.home);
      }),
    [jobs, navigate, notify],
  );

  // Read again after every job: a restore makes a new copy.
  useEffect(() => {
    if (working) return;
    let live = true;
    openSafetyCopy(lib).then(
      (found) => live && setCopy(found),
      (e: unknown) => console.warn('Safety copy not read', e),
    );
    return () => {
      live = false;
    };
  }, [lib, working]);

  const createBackup = () => {
    createTile.current?.focus(); // "Create again" goes away with its report
    void jobs.getState().buildBackup();
  };

  const failed = (error: unknown) => {
    console.warn('Backup screen', error);
    setProblem({ error });
  };

  const ask = async (source: RestoreSource, skipSafetyCopy = false) => {
    setProblem(null);
    try {
      const rows = await lib.db.select('SELECT COUNT(*) AS n FROM booksTable WHERE deleted = 0');
      setQuestion({ source, books: Number(rows[0]?.n ?? 0), skipSafetyCopy });
      setConfirmOpen(true);
    } catch (error) {
      failed(error);
    }
  };

  const pick = (e: ChangeEvent<HTMLInputElement>) => {
    const picked = e.target.files?.[0];
    e.target.value = ''; // the same file can be picked again
    if (picked) void ask({ from: 'file', file: picked });
  };

  const { saving, save, message } = useSaveFile();
  const saveCopy = async () => {
    setProblem(null);
    try {
      // Opened again: the file read earlier may be gone.
      const found = await openSafetyCopy(lib);
      if (!found) return setCopy(null);
      await save(new Blob([found.blob], { type: BACKUP_MIME }), 'Bookshelf-before-restore.backup');
    } catch (error) {
      failed(error);
    }
  };

  const copyDate = copy ? dateText(copy.modified) : '';
  const questionText = !question
    ? ''
    : question.source.from === 'file'
      ? t('bookshelf_restore_confirm_file', [question.source.file.name, question.books])
      : t('bookshelf_restore_confirm_safety_copy', [copyDate, question.books]);
  // Only one copy is kept: a second restore would lose the library from before the first.
  const questionNote = question?.skipSafetyCopy
    ? t('bookshelf_restore_without_copy_warning')
    : question?.source.from === 'file' && copy
      ? t('bookshelf_restore_replaces_copy', [copyDate])
      : null;

  const done = report?.status === 'done' ? report : null;
  const announcement = job
    ? t(RUNNING[job.kind])
    : reading
      ? t('bookshelf_reading_file')
      : done
        ? t(DONE[done.kind])
        : '';
  const dismiss = (next: HTMLButtonElement | null) => {
    next?.focus(); // the close button goes away with the report
    jobs.getState().dismissReport();
    jobs.getState().leaveScreen(); // nothing runs: this only drops the ready file
  };

  return (
    <>
      <ScreenAppBar title={t('backup')} back="always" backFallback={paths.settings} />
      <Box data-testid="route-settings-backup" sx={{ maxWidth: 640, pb: 2 }}>
        <Section title={t('openreads_backup')}>
          <Tile
            icon={<SaveIcon />}
            title={t('create_local_backup')}
            description={t('create_local_backup_description')}
            popup={false}
            disabled={busy}
            buttonRef={createTile}
            onClick={createBackup}
          />
          <Tile
            icon={<RestoreIcon />}
            title={t('restore_backup')}
            description={
              <>
                {t('restore_backup_description_1')}
                <br />
                {t('restore_backup_description_2')}
              </>
            }
            disabled={busy}
            buttonRef={restoreTile}
            onClick={() => input.current?.click()}
          />
        </Section>
        {/* No `accept`: iOS would grey out `.backup` files (contract 7). */}
        <input ref={input} type="file" hidden onChange={pick} data-testid="restore-input" />

        <Stack spacing={1} sx={{ px: 2, minWidth: 0 }}>
          {(job?.kind === 'backup' || job?.kind === 'restore') && (
            <JobProgress label={RUNNING[job.kind]} />
          )}
          {done?.kind === 'backup' && (
            <BackupReady
              report={done}
              file={file?.kind === 'backup' ? file : null}
              outdated={
                file?.backup != null && revision !== null && file.backup.revision !== revision
              }
              onSaved={(saved) => jobs.getState().fileSaved(saved)}
              onCreateAgain={createBackup}
              onClose={() => dismiss(createTile.current)}
            />
          )}
          {done?.kind === 'restore' && (
            <RestoreDone report={done.report} onClose={() => dismiss(restoreTile.current)} />
          )}
          {report?.status === 'failed' &&
            (report.kind === 'backup' || report.kind === 'restore') && (
              <JobFailed
                error={report.error}
                onClose={() =>
                  dismiss(report.kind === 'backup' ? createTile.current : restoreTile.current)
                }
              >
                {report.kind === 'restore' &&
                  (report.error as { code?: unknown }).code === 'safety-copy-failed' && (
                    <Button
                      variant="outlined"
                      color="inherit"
                      aria-haspopup="dialog"
                      sx={{ mt: 1 }}
                      onClick={(e) => {
                        e.currentTarget.focus();
                        void ask(report.source, true);
                      }}
                    >
                      {t('bookshelf_restore_without_copy')}
                    </Button>
                  )}
              </JobFailed>
            )}
          {problem && (
            <JobFailed
              error={problem.error}
              onClose={() => {
                restoreTile.current?.focus();
                setProblem(null);
              }}
            />
          )}
        </Stack>
        <Announcer message={announcement} />

        {copy && (
          <Section title={t('bookshelf_safety_copy')}>
            <ListItem sx={{ display: 'block' }}>
              <Typography variant="body2" data-testid="safety-copy">
                {t('bookshelf_safety_copy_description', [copyDate])}
              </Typography>
              <Stack direction="row" sx={{ flexWrap: 'wrap', gap: 1, mt: 1 }}>
                <Button
                  variant="outlined"
                  aria-disabled={busy || saving || undefined}
                  sx={waitingSx}
                  onClick={() => {
                    if (!busy) void saveCopy();
                  }}
                >
                  {canChoosePlace()
                    ? tf('bookshelf_save_safety_copy_as')
                    : t('bookshelf_download_safety_copy')}
                </Button>
                <Button
                  variant="outlined"
                  aria-haspopup="dialog"
                  aria-disabled={busy || undefined}
                  sx={waitingSx}
                  onClick={(e) => {
                    if (busy) return;
                    e.currentTarget.focus();
                    void ask({ from: 'safety-copy' });
                  }}
                >
                  {t('bookshelf_restore_safety_copy')}
                </Button>
              </Stack>
              {message()}
            </ListItem>
          </Section>
        )}

        <CsvSection
          reading={reading}
          onReading={setReading}
          focus={arrival === 'restore' ? undefined : arrival}
        />

        <Section title={t('bookshelf_storage_title')}>
          {storage && (
            <ListItem>
              <ListItemText secondary={t(STORAGE_TEXT[storage])} data-testid="storage-status" />
            </ListItem>
          )}
          <ListItem>
            <ListItemText id={reminderId} primary={t('bookshelf_reminder_setting')} />
            <Switch
              edge="end"
              checked={reminderOn}
              onChange={(_, checked) => backupReminder.getState().setEnabled(checked)}
              slotProps={{ input: { role: 'switch', 'aria-labelledby': reminderId } }}
            />
          </ListItem>
        </Section>
      </Box>
      <RestoreConfirmDialog
        open={confirmOpen}
        question={questionText}
        note={questionNote}
        action={t(question?.skipSafetyCopy ? 'bookshelf_restore_without_copy' : 'restore_backup')}
        blocked={confirmOpen && job ? RUNNING[job.kind] : null}
        onClosed={() => {
          if (focusRestoreTile.current) restoreTile.current?.focus();
          focusRestoreTile.current = false;
        }}
        onCancel={() => setConfirmOpen(false)}
        onConfirm={() => {
          if (!question || !confirmOpen) return; // a second click while the dialog fades out
          setConfirmOpen(false);
          focusRestoreTile.current = question.skipSafetyCopy;
          void jobs
            .getState()
            .restore(question.source, { skipSafetyCopy: question.skipSafetyCopy });
        }}
      />
    </>
  );
}
