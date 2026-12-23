// Backups, exports, restores and imports, one at a time (plans/phase-5a.md contracts 5 and 6). Port
// of lib/logic/cubit/backup_progress_cubit.dart, whose single string becomes three separate things:
// the running job, the report of the last one (survives navigation) and the file ready to save.
import { createStore, type StoreApi } from 'zustand/vanilla';
import { backupFileName, type Library } from '../core/helpers/backup/backup-general';
import type { ExportReport } from '../core/helpers/backup/backup-export';
import type { RestoreReport } from '../core/helpers/backup/backup-import';
import type { SkippedRow } from '../core/helpers/backup/csv-import-common';
import type { Book } from '../model/book';
import { Repository } from '../resources/repository';
import type { BackupReminderState } from './backup-reminder-store';

export type JobKind = 'backup' | 'csv-export' | 'restore' | 'csv-import';

export type JobResult =
  | { kind: 'backup'; name: string; report: ExportReport }
  | { kind: 'csv-export'; name: string }
  | { kind: 'restore'; from: 'file' | 'safety-copy'; report: RestoreReport }
  | {
      kind: 'csv-import';
      ids: readonly number[];
      /** Left out because the library has them already. */
      present: number;
      skipped: readonly SkippedRow[];
    };
export type JobReport =
  | ({ status: 'done' } & JobResult)
  /** `error` is a `BackupError` with a code, or anything else: a generic text. */
  | { status: 'failed'; kind: JobKind; error: unknown };

/** A finished backup or CSV file, kept in memory until the screen is left, or a build or restore starts. */
export interface ReadyFile {
  kind: 'backup' | 'csv-export';
  name: string;
  bytes: Uint8Array;
  /** What the reminder needs once the file is saved; null for a CSV file, which is no backup. */
  backup: { revision: number; at: number } | null;
}

/** A running restore must not look finished: with the page closed now, it might not happen. */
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
  restoreFile(file: File, opts?: { skipSafetyCopy?: boolean }): Promise<boolean>;
  restoreSafetyCopy(opts?: { skipSafetyCopy?: boolean }): Promise<boolean>;
  importBooks(
    books: Book[],
    opts: { skipPresent: boolean; skipped: readonly SkippedRow[] },
  ): Promise<boolean>;
  /** A download of `file` started, or sharing it succeeded. */
  fileSaved(file: ReadyFile): void;
  dismissReport(): void;
  /** The backup screen was left: a build is cancelled and a ready file dropped; writes go on. */
  leaveScreen(): void;
}

const BUILDS: readonly JobKind[] = ['backup', 'csv-export'];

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
      kind: JobKind,
      work: (signal: AbortSignal) => Promise<{ result: JobResult; file?: ReadyFile }>,
    ): Promise<boolean> {
      if (current !== null) return false;
      const token = (current = new AbortController());
      // A new build replaces the file; a restore needs the memory (a backup can be 180 MB).
      const dropped = BUILDS.includes(kind) || kind === 'restore' ? { file: null } : {};
      set({ job: { kind }, report: null, ...dropped });
      if (kind === 'restore') unloadTarget?.addEventListener('beforeunload', warnBeforeClosing);
      let end: Partial<LibraryJobState>;
      try {
        const { result, file } = await work(token.signal);
        end = { report: { status: 'done', ...result }, ...(file ? { file } : {}) };
      } catch (error) {
        if (current === token) console.warn(`Library job failed: ${kind}`, error);
        end = { report: { status: 'failed', kind, error } };
      } finally {
        if (kind === 'restore')
          unloadTarget?.removeEventListener('beforeunload', warnBeforeClosing);
      }
      if (current !== token) return false;
      current = null;
      set({ job: null, ...end });
      return end.report?.status === 'done';
    }

    const restore = (
      from: 'file' | 'safety-copy',
      source: () => Promise<{ name: string; bytes: Uint8Array | Blob }>,
      opts: { skipSafetyCopy?: boolean } = {},
    ) =>
      run('restore', async () => {
        const { restoreBackupFile } = await import('../core/helpers/backup/backup-import');
        const report = await restoreBackupFile(lib, await source(), opts);
        // The safety copy exists only in this browser, so restoring it leaves a backup due.
        if (from === 'file' && report.revision !== null)
          reminder.getState().recordRestoredFile(report.revision);
        return { result: { kind: 'restore', from, report } };
      });

    return {
      job: null,
      report: null,
      file: null,
      buildBackup: () =>
        run('backup', async (signal) => {
          const { createBackup } = await import('../core/helpers/backup/backup-export');
          const at = Date.now(); // before reading: never newer than what the file holds
          const { bytes, report } = await createBackup(lib, { signal });
          const name = backupFileName(new Date(at));
          return {
            result: { kind: 'backup', name, report },
            file: { kind: 'backup', name, bytes, backup: { revision: report.revision, at } },
          };
        }),
      buildCsv: () =>
        run('csv-export', async () => {
          const { exportCsv } = await import('../core/helpers/backup/csv-export');
          const { name, bytes } = await exportCsv(new Repository(lib));
          return {
            result: { kind: 'csv-export', name },
            file: { kind: 'csv-export', name, bytes, backup: null },
          };
        }),
      restoreFile: (file, opts) =>
        restore('file', () => Promise.resolve({ name: file.name, bytes: file }), opts),
      restoreSafetyCopy: (opts) =>
        restore(
          'safety-copy',
          async () => {
            const { loadSafetyCopy } = await import('../resources/safety-copy');
            const copy = await loadSafetyCopy(lib);
            if (!copy) throw new Error('There is no safety copy');
            // The name decides the format: ours is always the current one.
            return { name: 'safety-copy.backup', bytes: copy.bytes };
          },
          opts,
        ),
      importBooks: (books, { skipPresent, skipped }) =>
        run('csv-import', async () => {
          const repo = new Repository(lib);
          const { ids, present } = skipPresent
            ? await repo.importBooksNotPresent(books)
            : { ids: await repo.importAdditionalBooks(books), present: 0 };
          return { result: { kind: 'csv-import', ids, present, skipped } };
        }),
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
