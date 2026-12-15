import {
  Alert,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Stack,
  Typography,
} from '@mui/material';
import { useCallback, useEffect, useRef, useState } from 'react';
import { createBackup, type ExportReport } from '../core/helpers/backup/backup-export';
import {
  restoreBackupFile,
  UnreadableEntriesError,
  type RestoreReport,
} from '../core/helpers/backup/backup-import';
import { backupFileName } from '../core/helpers/backup/backup-general';
import { useDatabase } from '../database/database-context';
import { browserLibrary } from '../resources/library';
import { loadSafetyCopy, saveSafetyCopy } from '../resources/safety-copy';

export default function BackupTools() {
  const db = useDatabase();
  const fileRef = useRef<HTMLInputElement>(null);
  const [picked, setPicked] = useState<File | null>(null);
  const [confirm, setConfirm] = useState(false);
  const [skipConfirm, setSkipConfirm] = useState(false);
  const [safetyCopyFailed, setSafetyCopyFailed] = useState(false);
  const [error, setError] = useState('');
  const [report, setReport] = useState<RestoreReport | null>(null);
  const [exportReport, setExportReport] = useState<ExportReport | null>(null);
  const [safety, setSafety] = useState<Awaited<ReturnType<typeof loadSafetyCopy>>>(null);
  const [books, setBooks] = useState(0);
  const [shareFile, setShareFile] = useState<File | null>(null);

  const load = useCallback(async () => {
    const rows = await db.select('SELECT COUNT(*) AS n FROM booksTable WHERE deleted = 0');
    return { books: Number(rows[0]?.n ?? 0), safety: await loadSafetyCopy().catch(() => null) };
  }, [db]);
  const refresh = useCallback(async () => {
    const r = await load();
    setBooks(r.books);
    setSafety(r.safety);
  }, [load]);
  useEffect(() => {
    let live = true;
    void load().then((r) => {
      if (!live) return;
      setBooks(r.books);
      setSafety(r.safety);
    });
    return () => {
      live = false;
    };
  }, [load]);

  async function restore(skip: boolean) {
    if (!picked) return;
    // Offer "restore without a copy" only when the safety copy itself failed.
    let copyFailed = false;
    const guardedCopy = async (b: Uint8Array) => {
      try {
        await saveSafetyCopy(b);
      } catch (e) {
        copyFailed = true;
        throw e;
      }
    };
    try {
      setError('');
      const bytes = new Uint8Array(await picked.arrayBuffer());
      const result = await restoreBackupFile(
        browserLibrary(db),
        { name: picked.name, bytes },
        skip ? { skipSafetyCopy: true } : { saveSafetyCopy: guardedCopy },
      );
      setReport(result);
      setPicked(null);
      setConfirm(false);
      setSkipConfirm(false);
      await refresh();
    } catch (e) {
      if (copyFailed) {
        setError(`Could not save the safety copy; the library is unchanged. ${message(e)}`);
        setSafetyCopyFailed(true);
        setSkipConfirm(true);
      } else {
        setSafetyCopyFailed(false);
        setError(
          e instanceof UnreadableEntriesError
            ? `${message(e)} Entries: ${e.skipped.map((s) => `#${s.index + 1}: ${s.reason}`).join('; ')}`
            : `Restore failed; the library is unchanged. ${message(e)}`,
        );
      }
      setConfirm(false);
    }
  }

  async function exportBackup() {
    try {
      setError('');
      const result = await createBackup(browserLibrary(db));
      setExportReport(result.report);
      const file = new File([result.bytes as BlobPart], backupFileName(new Date()), {
        type: 'application/zip',
      });
      const url = URL.createObjectURL(file);
      const a = document.createElement('a');
      a.href = url;
      a.download = file.name;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
      if (typeof navigator.share === 'function' && navigator.canShare?.({ files: [file] })) {
        // Share remains an explicit user action; the transient file is retained for the button.
        setShareFile(file);
      }
    } catch (e) {
      setError(message(e));
    }
  }
  function downloadSafety() {
    if (!safety) return;
    const file = new File([safety.bytes as BlobPart], 'Bookshelf-before-restore.backup', {
      type: 'application/zip',
    });
    const url = URL.createObjectURL(file);
    const a = document.createElement('a');
    a.href = url;
    a.download = file.name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
  }

  return (
    <Stack component="main" spacing={2} sx={{ p: 2, maxWidth: 720, mx: 'auto' }}>
      <Typography variant="h4">Backup tools</Typography>
      <a href="#/dev">Dev screens</a>
      {error && <Alert severity="error">{error}</Alert>}
      <Button variant="contained" onClick={() => fileRef.current?.click()}>
        Import backup
      </Button>
      <input
        ref={fileRef}
        hidden
        type="file"
        onChange={(e) => {
          setPicked(e.target.files?.[0] ?? null);
          e.currentTarget.value = '';
          setConfirm(true);
        }}
      />
      <Button variant="contained" onClick={() => void exportBackup()}>
        Export backup
      </Button>
      {shareFile && (
        <Button onClick={() => void navigator.share?.({ files: [shareFile] })}>Share backup</Button>
      )}
      {safety && (
        <Button onClick={() => void downloadSafety()}>
          Download the copy taken before the last restore ({safety.modified.toLocaleString()})
        </Button>
      )}
      {report && (
        <Alert severity="success">
          <Typography>
            Restored: {report.books} books, {report.covers} covers.
          </Typography>
          <Typography>
            Skipped entries: {report.skipped.length}
            {report.skipped.map((s) => ` #${s.index + 1}: ${s.reason}`).join('; ') || ' none'}
          </Typography>
          <Typography>
            Missing covers: {report.coversMissing.join(', ') || 'none'}; UUIDs regenerated:{' '}
            {report.uuidsRegenerated}; challenges {report.challenges}.
          </Typography>
        </Alert>
      )}
      {exportReport && (
        <Alert severity="info">
          Exported {exportReport.books} books and {exportReport.covers} covers. Missing covers:{' '}
          {exportReport.missingCovers.join(', ') || 'none'}.
        </Alert>
      )}
      <Dialog open={confirm} onClose={() => setConfirm(false)}>
        <DialogTitle>Replace library?</DialogTitle>
        <DialogContent>
          This replaces your whole library ({books} active books now). A copy of the current library
          is kept.
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setConfirm(false)}>Cancel</Button>
          <Button onClick={() => void restore(false)}>Restore</Button>
        </DialogActions>
      </Dialog>
      <Dialog open={skipConfirm && safetyCopyFailed} onClose={() => setSkipConfirm(false)}>
        <DialogTitle>Continue without a safety copy?</DialogTitle>
        <DialogContent>
          The safety copy could not be saved. Restoring anyway will replace the library without that
          copy.
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setSkipConfirm(false)}>Cancel</Button>
          <Button color="error" onClick={() => void restore(true)}>
            Restore anyway without a copy
          </Button>
        </DialogActions>
      </Dialog>
    </Stack>
  );
}
function message(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}
