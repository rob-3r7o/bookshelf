// Port of lib/ui/settings_screen/settings_backup_screen.dart, its CSV section.
// Deviations (plans/phase-5a.md): the file is built first, then downloaded or shared (contract 6);
// an import shows a summary before it writes and can leave out books that are here already
// (decision 3, contract 8); any file can be picked (contract 7); the last import can be undone.
import FileDownloadIcon from '@mui/icons-material/FileDownload';
import UndoIcon from '@mui/icons-material/Undo';
import UploadFileIcon from '@mui/icons-material/UploadFile';
import { Box, Stack } from '@mui/material';
import { useEffect, useRef, useState, type ChangeEvent, type MouseEvent } from 'react';
import { useNavigate } from 'react-router';
import { useGoToSection } from '../app-shell/use-section-link';
import {
  CsvImportError,
  MAX_CSV_BYTES,
  MAX_CSV_MB,
} from '../../core/helpers/backup/csv-import-common';
import { runInSlices } from '../../core/helpers/in-slices';
import { t } from '../../core/i18n/en';
import { Repository } from '../../resources/repository';
import {
  useAppLibrary,
  useAppStores,
  useBackupReminder,
  useLibraryJobs,
} from '../app-shell/app-stores';
import { paths } from '../app-shell/routes';
import { mirrorInRtl } from '../common/rtl';
import { focusOnArrival } from './arrival-focus';
import { JobProgress } from './backup-result';
import { csvErrorText, skippedRowText } from './csv-errors';
import { CSV_IMPORTS } from './csv-import-titles';
import { CsvImportDialogs, type PendingImport } from './csv-import-dialogs';
import { importSteps, NothingToImportError, type CsvFormat } from './csv-read';
import { CsvFailed, CsvReady, ImportDone, UndoDone } from './csv-result';
import { RUNNING } from './job-running';
import { Section, Tile } from './settings-parts';
import { UndoImportDialog } from './undo-import-dialog';
import { importDate, useUndoableImport } from './use-undoable-import';

/** Lets the page paint before the parser holds the thread. */
const painted = () =>
  new Promise<void>((resolve) => requestAnimationFrame(() => setTimeout(resolve)));

export function CsvSection({
  reading,
  onReading,
  focus,
}: {
  /** A file is being read: the screen's other actions wait, as for a job. */
  reading: boolean;
  onReading: (reading: boolean) => void;
  /** The import to focus when the page opens. */
  focus?: CsvFormat | undefined;
}) {
  const lib = useAppLibrary();
  const { jobs, missingCovers } = useAppStores();
  const job = useLibraryJobs((s) => s.job);
  const report = useLibraryJobs((s) => s.report);
  const file = useLibraryJobs((s) => s.file);
  const revision = useBackupReminder((s) => s.revision);
  const navigate = useNavigate();
  const goToSection = useGoToSection();

  const [pending, setPending] = useState<PendingImport | null>(null);
  const [open, setOpen] = useState(false);
  /** The file is read again, with the shelf just picked. */
  const [choosing, setChoosing] = useState(false);
  /** The picked file could not be read. */
  const [problem, setProblem] = useState<{ name: string; lines: string[] } | null>(null);
  const exportTile = useRef<HTMLButtonElement>(null);
  const importTiles = useRef<Partial<Record<CsvFormat, HTMLButtonElement | null>>>({});
  const inputs = useRef<Partial<Record<CsvFormat, HTMLInputElement | null>>>({});
  const lastFormat = useRef<CsvFormat>('openreads');
  const status = useRef<HTMLDivElement>(null);
  /** The latest pick; an older one, or one of a screen that was left, is dropped. */
  const turn = useRef(0);
  const last = useUndoableImport();
  /** The import that the user is asked about. */
  const [asked, setAsked] = useState<number | null>(null);
  /** What opened that question, unless it goes away with the answer. */
  const undoButton = useRef<HTMLElement | null>(null);
  const busy = job !== null || reading;

  useEffect(() => {
    if (focus) focusOnArrival(importTiles.current[focus]);
  }, [focus]);

  useEffect(() => {
    const picks = turn;
    return () => {
      picks.current++;
    };
  }, []);

  const exporting = job?.kind === 'csv-export';
  const importing = job?.kind === 'csv-import' || job?.kind === 'undo-import';
  const done = report?.status === 'done' ? report : null;
  const failed =
    report?.status === 'failed' && report.kind !== 'backup' && report.kind !== 'restore'
      ? report
      : null;

  /** The report of an import offers to undo it; without one the entry below the imports does. */
  const reported = done?.kind === 'csv-import' && done.ids.length > 0;
  const undoInReport = last !== null && reported && done.ids.includes(last.id);

  // What appears below the tiles may be off a phone's screen; not on returning to this one.
  const csvReport = done && done.kind !== 'backup' && done.kind !== 'restore' ? done : failed;
  const shown =
    problem ?? (reading ? 'reading' : null) ?? (exporting || importing ? job : null) ?? csvReport;
  const seen = useRef(shown);
  useEffect(() => {
    if (seen.current === shown) return;
    seen.current = shown;
    if (shown) status.current?.scrollIntoView?.({ block: 'nearest' });
  }, [shown]);

  const exportCsv = () => {
    exportTile.current?.focus(); // "Create again" goes away with its report
    setProblem(null);
    void jobs.getState().buildCsv();
  };

  const fail = (name: string, error: unknown) => {
    console.warn('CSV import', error);
    const rows = error instanceof NothingToImportError ? error.skipped : [];
    setProblem({ name, lines: [csvErrorText(error), ...rows.map(skippedRowText)] });
  };

  const read = async (format: CsvFormat, picked: File) => {
    const mine = ++turn.current;
    lastFormat.current = format;
    setProblem(null);
    onReading(true);
    try {
      if (picked.size > MAX_CSV_BYTES)
        throw new CsvImportError('too-large', 'The file is too large.', [MAX_CSV_MB]);
      const bytes = await picked.arrayBuffer().then(
        (buffer) => new Uint8Array(buffer),
        (error: unknown) => console.warn('CSV file not read', error),
      );
      if (mine !== turn.current) return;
      if (!bytes)
        return setProblem({ name: picked.name, lines: [t('bookshelf_error_file_unreadable')] });
      await painted();
      if (mine !== turn.current) return;
      const library = await new Repository(lib).getPresenceKeys();
      const parsed = await runInSlices(importSteps(format, bytes, null, library));
      if (mine !== turn.current) return;
      setPending({ ...parsed, id: mine, format, name: picked.name, bytes, library });
      setOpen(true);
    } catch (error) {
      if (mine === turn.current) fail(picked.name, error);
    } finally {
      if (mine === turn.current) onReading(false);
    }
  };

  const pick = (format: CsvFormat) => (e: ChangeEvent<HTMLInputElement>) => {
    const picked = e.target.files?.[0];
    e.target.value = ''; // the same file can be picked again
    if (picked) void read(format, picked);
  };

  const chooseShelf = async (shelf: string | null) => {
    if (!pending || !open || choosing) return;
    const answered = { ...pending, shelves: [], askedShelf: true };
    // None: what was read without a shelf stands.
    if (shelf === null) return setPending(answered);
    const mine = ++turn.current;
    setChoosing(true);
    onReading(true);
    try {
      await painted();
      if (mine !== turn.current) return;
      const { format, bytes, library } = pending;
      const parsed = await runInSlices(importSteps(format, bytes, shelf, library));
      if (mine === turn.current) setPending({ ...answered, ...parsed, shelves: [] });
    } catch (error) {
      if (mine !== turn.current) return;
      setOpen(false);
      fail(pending.name, error);
    } finally {
      if (mine === turn.current) {
        setChoosing(false);
        onReading(false);
      }
    }
  };

  const cancelImport = () => {
    setOpen(false);
    if (!choosing) return;
    turn.current++; // the file being read again is dropped
    setChoosing(false);
    onReading(false);
  };

  const startImport = (skipPresent: boolean) => {
    if (!pending || !open) return; // a second click while the dialog fades out
    setOpen(false);
    void jobs.getState().importBooks(pending.books, { skipPresent, skipped: pending.skipped });
  };

  const dismiss = (next: HTMLButtonElement | null | undefined) => {
    next?.focus(); // the close button goes away with the report
    jobs.getState().dismissReport();
    jobs.getState().leaveScreen(); // nothing runs: this only drops the ready file
  };
  const importTile = () => importTiles.current[lastFormat.current];
  const askUndo = (e: MouseEvent<HTMLElement>) => {
    undoButton.current = e.currentTarget;
    setAsked(last?.id ?? null);
  };
  const csvFile = file?.kind === 'csv-export' ? file : null;

  return (
    <>
      <Section title={t('csv')}>
        <Tile
          icon={<FileDownloadIcon />}
          title={t('export_csv')}
          description={t('export_csv_description_1')}
          popup={false}
          disabled={busy}
          buttonRef={exportTile}
          onClick={exportCsv}
        />
        {CSV_IMPORTS.map(([format, title]) => (
          <Tile
            key={format}
            icon={<UploadFileIcon />}
            title={t(title)}
            disabled={busy}
            buttonRef={(button) => {
              importTiles.current[format] = button;
            }}
            onClick={() => inputs.current[format]?.click()}
          />
        ))}
        {last && !reported && (
          <Tile
            icon={<UndoIcon sx={mirrorInRtl} />}
            title={t('bookshelf_undo_import')}
            description={
              <>
                {importDate(last)}
                <br />
                {t('bookshelf_report_books', [last.unchanged])}
              </>
            }
            disabled={busy}
            onClick={askUndo}
          />
        )}
      </Section>
      {/* No `accept`, as for a restore. */}
      {CSV_IMPORTS.map(([format]) => (
        <input
          key={format}
          ref={(input) => {
            inputs.current[format] = input;
          }}
          type="file"
          hidden
          onChange={pick(format)}
          data-testid={`csv-input-${format}`}
        />
      ))}

      <Box ref={status} sx={{ px: 2 }}>
        <Stack spacing={1} sx={{ minWidth: 0 }}>
          {reading && <JobProgress label="bookshelf_reading_file" />}
          {(exporting || importing) && job && <JobProgress label={RUNNING[job.kind]} />}
          {done?.kind === 'csv-export' && (
            <CsvReady
              report={done}
              file={csvFile}
              outdated={
                csvFile?.revision !== undefined &&
                revision !== null &&
                csvFile.revision !== revision
              }
              onSaved={(saved) => jobs.getState().fileSaved(saved)}
              onCreateAgain={exportCsv}
              onClose={() => dismiss(exportTile.current)}
            />
          )}
          {done?.kind === 'csv-import' && (
            <ImportDone
              report={done}
              busy={busy}
              onCovers={() => {
                missingCovers.getState().addImported(done.ids);
                jobs.getState().dismissReport();
                void navigate(paths.settingsMissingCovers);
              }}
              onNoCovers={() => {
                jobs.getState().dismissReport();
                goToSection(paths.home);
              }}
              // There from the start, so that nothing moves under the finger when the library is read.
              onUndo={reported ? askUndo : null}
              undoWaits={!undoInReport}
              onClose={() => dismiss(importTile())}
            />
          )}
          {done?.kind === 'undo-import' && (
            <UndoDone report={done} onClose={() => dismiss(importTile())} />
          )}
          {failed && (
            <CsvFailed
              lines={[csvErrorText(failed.error)]}
              onClose={() =>
                dismiss(failed.kind === 'csv-export' ? exportTile.current : importTile())
              }
            />
          )}
          {problem && (
            <CsvFailed
              name={problem.name}
              lines={problem.lines}
              onClose={() => {
                importTile()?.focus();
                setProblem(null);
              }}
            />
          )}
        </Stack>
      </Box>
      <CsvImportDialogs
        pending={pending}
        open={open}
        blocked={job ? RUNNING[job.kind] : null}
        choosing={choosing}
        onShelf={(shelf) => void chooseShelf(shelf)}
        onCancel={cancelImport}
        onConfirm={startImport}
        onClosed={() => setPending(null)}
      />
      <UndoImportDialog
        last={last?.id === asked ? last : null}
        blocked={asked !== null && job ? RUNNING[job.kind] : null}
        onCancel={() => setAsked(null)}
        onConfirm={(id) => {
          if (asked === null) return; // a second click while the dialog fades out
          setAsked(null);
          undoButton.current = null;
          void jobs.getState().undoImport(id);
        }}
        onClosed={() => {
          setAsked(null); // it also closes when the import can no longer be undone
          // Without scrolling: the report is below.
          if (!undoButton.current?.isConnected) importTile()?.focus({ preventScroll: true });
        }}
      />
    </>
  );
}
