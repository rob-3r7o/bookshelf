// What each job says while it runs: `BackupProgressCubit`'s strings
// (lib/logic/cubit/backup_progress_cubit.dart).
import type { StringKey } from '../../core/i18n/en';
import type { JobKind } from '../../logic/library-job-store';

export const RUNNING: Readonly<Record<JobKind, StringKey>> = {
  backup: 'bookshelf_creating_backup',
  'csv-export': 'bookshelf_exporting_csv',
  restore: 'bookshelf_restoring',
  merge: 'bookshelf_merging',
  'csv-import': 'bookshelf_importing',
  'undo-import': 'bookshelf_undoing_import',
  'add-books': 'bookshelf_importing',
};
