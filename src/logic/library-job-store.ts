// Backups, exports, restores and imports, one at a time (plans/phase-5a.md contracts 5 and 6). Port
// of lib/logic/cubit/backup_progress_cubit.dart, whose single string becomes three separate things:
// the running job, the report of the last one (survives navigation) and the file ready to save.
import { createStore, type StoreApi } from 'zustand/vanilla';
import { backupFileName, type Library } from '../core/helpers/backup/backup-general';
import type { ExportReport } from '../core/helpers/backup/backup-export';
import type { RestoreReport } from '../core/helpers/backup/backup-import';
import type { MergeReport, PreparedMerge } from '../core/helpers/backup/backup-merge';
import type { MergeChoices } from '../core/helpers/merge/merge-library';
import type { SkippedRow } from '../core/helpers/backup/csv-import-common';
import type { Book } from '../model/book';
import { contentRevision } from '../resources/content-revision';
import { Repository } from '../resources/repository';
import type { BackupReminderState } from './backup-reminder-store';

/** `add-books`: from an earlier online copy (sync/older-copies.ts). */
export type JobKind =
  'backup' | 'csv-export' | 'restore' | 'merge' | 'csv-import' | 'undo-import' | 'add-books';
/** Those that leave a report here. */
type ReportedKind = Exclude<JobKind, 'add-books'>;

/** What a restore reads; a `File` is only a handle, so keeping it costs nothing. */
export type RestoreSource = { from: 'file'; file: File } | { from: 'safety-copy' };

/** A merge as the reader agreed to it. */
export interface MergeRequest {
  prepared: PreparedMerge;
  choices: MergeChoices;
}

export type JobResult =
  | { kind: 'backup'; name: string; report: ExportReport }
  | { kind: 'csv-export'; name: string }
  | { kind: 'restore'; from: 'file' | 'safety-copy'; report: RestoreReport }
  | { kind: 'merge'; report: MergeReport }
  | {
      kind: 'csv-import';
      ids: readonly number[];
      /** Left out because the library has them already. */
      present: number;
      /** How many of `ids` the file marks as deleted: they are in the trash. */
      trashed: number;
      skipped: readonly SkippedRow[];
    }
  /** `kept`: books of the import that were changed since. */
  | { kind: 'undo-import'; removed: number; kept: number };
export type JobReport =
  | ({ status: 'done' } & JobResult)
  /** `error` is a `BackupError` with a code, or anything else: a generic text. */
  | { status: 'failed'; kind: Exclude<ReportedKind, 'restore' | 'merge'>; error: unknown }
  /** `source`: to offer the same restore again without a safety copy. */
  | { status: 'failed'; kind: 'restore'; error: unknown; source: RestoreSource }
  | { status: 'failed'; kind: 'merge'; error: unknown; request: MergeRequest };

/** A finished backup or CSV file, kept in memory until the screen is left, or a build, restore or merge starts. */
export interface ReadyFile {
  kind: 'backup' | 'csv-export';
  name: string;
  /** A `File`, so that saving or sharing it needs no second copy of the bytes. */
  data: File;
  /** What the reminder needs once the file is saved; null for a CSV file, which is no backup. */
  backup: { revision: number; at: number } | null;
  /** The content revision a CSV file was made from, to say when the library has changed since. */
  revision?: number;
}

/** A running restore or merge must not look finished: with the page closed now, it might not happen. */
export interface UnloadTarget {
  addEventListener(type: 'beforeunload', listener: (e: Event) => void): void;
  removeEventListener(type: 'beforeunload', listener: (e: Event) => void): void;
}

export interface LibraryJobState {
  job: { kind: JobKind } | null;
  report: JobReport | null;
  file: ReadyFile | null;
  // Each resolves when the job ends, with false when it did not start (another one is running),
  // failed or was cancelled. They never reject: failures are in `report`.
  buildBackup(): Promise<boolean>;
  buildCsv(): Promise<boolean>;
  restore(source: RestoreSource, opts?: { skipSafetyCopy?: boolean }): Promise<boolean>;
  merge(request: MergeRequest, opts?: { skipSafetyCopy?: boolean }): Promise<boolean>;
  importBooks(
    books: Book[],
    opts: { skipPresent: boolean; skipped: readonly SkippedRow[] },
  ): Promise<boolean>;
  /** `id`: the import the user was asked about (`UndoableImport`). */
  undoImport(id: number): Promise<boolean>;
  /** Who asks says what came of it. Null when it did not start; rejects as `work` does. */
  addBooks<T>(work: () => Promise<T>): Promise<T | null>;
  /** A download of `file` started, or sharing it succeeded. */
  fileSaved(file: ReadyFile): void;
  dismissReport(): void;
  /** The backup screen was left: a build is cancelled and a ready file dropped; writes go on. */
  leaveScreen(): void;
}

/** Not `application/zip`: Safari could then add `.zip` to the name or unpack the file. */
export const BACKUP_MIME = 'application/octet-stream';
const fileOf = (bytes: Uint8Array, name: string, type: string) =>
  new File([bytes as Uint8Array<ArrayBuffer>], name, { type });

const BUILDS: readonly JobKind[] = ['backup', 'csv-export'];
/** These hold a whole backup, and must not be cut off. */
const WHOLE: readonly JobKind[] = ['restore', 'merge'];

export function createLibraryJobStore(
  lib: Library,
  reminder: StoreApi<BackupReminderState>,
  unloadTarget: UnloadTarget | undefined = (globalThis as { window?: UnloadTarget }).window,
): StoreApi<LibraryJobState> {
  /** The current job; a completion of any other one is discarded. */
  let current: AbortController | null = null;
  const warnBeforeClosing = (e: Event) => {
    e.preventDefault();
    e.returnValue = true; // older browsers
  };

  return createStore<LibraryJobState>((set, get) => {
    async function run(
      kind: ReportedKind,
      work: (signal: AbortSignal) => Promise<{ result: JobResult; file?: ReadyFile }>,
      failed: (error: unknown) => JobReport,
    ): Promise<boolean> {
      if (current !== null) return false;
      const token = (current = new AbortController());
      // A new build replaces the file; a restore needs the memory (a backup can be 180 MB).
      const dropped = BUILDS.includes(kind) || WHOLE.includes(kind) ? { file: null } : {};
      set({ job: { kind }, report: null, ...dropped });
      if (WHOLE.includes(kind)) unloadTarget?.addEventListener('beforeunload', warnBeforeClosing);
      let end: Partial<LibraryJobState>;
      try {
        const { result, file } = await work(token.signal);
        end = { report: { status: 'done', ...result }, ...(file ? { file } : {}) };
      } catch (error) {
        if (current === token) console.warn(`Library job failed: ${kind}`, error);
        end = { report: failed(error) };
      } finally {
        if (WHOLE.includes(kind))
          unloadTarget?.removeEventListener('beforeunload', warnBeforeClosing);
      }
      if (current !== token) return false;
      current = null;
      set({ job: null, ...end });
      return end.report?.status === 'done';
    }

    const runOther = (
      kind: Exclude<ReportedKind, 'restore' | 'merge'>,
      work: (signal: AbortSignal) => Promise<{ result: JobResult; file?: ReadyFile }>,
    ) => run(kind, work, (error) => ({ status: 'failed', kind, error }));

    async function read(source: RestoreSource): Promise<{ name: string; bytes: Blob }> {
      if (source.from === 'file') return { name: source.file.name, bytes: source.file };
      const { openSafetyCopy } = await import('../resources/safety-copy');
      const copy = await openSafetyCopy(lib);
      if (!copy) throw new Error('There is no safety copy');
      // The name decides the format: ours is always the current one.
      return { name: 'safety-copy.backup', bytes: copy.blob };
    }

    return {
      job: null,
      report: null,
      file: null,
      buildBackup: () =>
        runOther('backup', async (signal) => {
          const { createBackup } = await import('../core/helpers/backup/backup-export');
          const at = Date.now(); // before reading: never newer than what the file holds
          const { bytes, report } = await createBackup(lib, { signal });
          const name = backupFileName(new Date(at));
          return {
            result: { kind: 'backup', name, report },
            file: {
              kind: 'backup',
              name,
              data: fileOf(bytes, name, BACKUP_MIME),
              backup: { revision: report.revision, at },
            },
          };
        }),
      buildCsv: () =>
        runOther('csv-export', async () => {
          const { exportCsv } = await import('../core/helpers/backup/csv-export');
          const revision = await contentRevision(lib.db); // before reading, as for a backup
          const { name, bytes } = await exportCsv(new Repository(lib));
          return {
            result: { kind: 'csv-export', name },
            file: {
              kind: 'csv-export',
              name,
              data: fileOf(bytes, name, 'text/csv'),
              backup: null,
              revision,
            },
          };
        }),
      restore: (source, opts = {}) =>
        run(
          'restore',
          async () => {
            const { restoreBackupFile } = await import('../core/helpers/backup/backup-import');
            const report = await restoreBackupFile(lib, await read(source), opts);
            // The safety copy exists only in this browser, so restoring it leaves a backup due.
            if (source.from === 'file' && report.revision !== null)
              reminder.getState().recordRestoredFile(report.revision);
            return { result: { kind: 'restore', from: source.from, report } };
          },
          (error) => ({ status: 'failed', kind: 'restore', error, source }),
        ),
      merge: (request, opts = {}) =>
        run(
          'merge',
          async () => {
            const { mergeBackup } = await import('../core/helpers/backup/backup-merge');
            const report = await mergeBackup(lib, request.prepared, request.choices, opts);
            return { result: { kind: 'merge', report } };
          },
          (error) => ({ status: 'failed', kind: 'merge', error, request }),
        ),
      importBooks: (books, { skipPresent, skipped }) =>
        runOther('csv-import', async () => {
          const repo = new Repository(lib);
          const written = skipPresent
            ? await repo.importBooksNotPresent(books)
            : {
                ids: await repo.importAdditionalBooks(books),
                present: 0,
                trashed: books.filter((b) => b.deleted).length,
              };
          return { result: { kind: 'csv-import', ...written, skipped } };
        }),
      undoImport: (id) =>
        runOther('undo-import', async () => {
          const { undoImport } = await import('../resources/undo-import');
          return { result: { kind: 'undo-import', ...(await undoImport(lib, id)) } };
        }),
      async addBooks(work) {
        if (current !== null) return null;
        current = new AbortController();
        set({ job: { kind: 'add-books' } });
        unloadTarget?.addEventListener('beforeunload', warnBeforeClosing);
        try {
          return await work();
        } finally {
          unloadTarget?.removeEventListener('beforeunload', warnBeforeClosing);
          current = null;
          set({ job: null });
        }
      },
      fileSaved(file) {
        if (file.backup) reminder.getState().recordBackup(file.backup.revision, file.backup.at);
      },
      dismissReport: () => set({ report: null }),
      leaveScreen() {
        const { job } = get();
        if (job && BUILDS.includes(job.kind)) {
          const token = current;
          current = null;
          set({ job: null });
          token?.abort();
        }
        set({ file: null });
      },
    };
  });
}
