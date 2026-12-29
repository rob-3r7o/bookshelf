// Translated texts of what can go wrong in a backup or restore, from the errors' codes
// (plans/phase-5a.md contract 4). `message` is English, for logs, and never shown. Dart shows
// the exception's own text (lib/core/helpers/backup/backup_import.dart).
import { BackupError, type BackupErrorCode } from '../../core/helpers/backup/backup-general';
import type { SkippedEntry } from '../../core/helpers/backup/backup-import';
import { t, type StringKey } from '../../core/i18n/en';

export const BACKUP_ERROR_TEXT: Readonly<Record<BackupErrorCode, StringKey>> = {
  'not-a-zip': 'backup_not_valid',
  'too-large': 'bookshelf_error_too_large',
  'zip-failed': 'bookshelf_error_zip_failed',
  'file-unreadable': 'bookshelf_error_file_unreadable',
  'info-missing': 'backup_not_valid',
  'version-unsupported': 'bookshelf_error_version_unsupported',
  'books-missing': 'bookshelf_error_books_missing',
  'books-unreadable': 'bookshelf_error_books_unreadable',
  'entries-unreadable': 'bookshelf_error_entries_unreadable',
  'challenges-damaged': 'bookshelf_error_challenges_damaged',
  'separator-in-book': 'bookshelf_error_separator_in_book',
  'v3-unsupported': 'bookshelf_error_v3_unsupported',
  'safety-copy-failed': 'bookshelf_error_safety_copy_failed',
  'storage-full': 'bookshelf_error_storage_full',
  'write-failed': 'bookshelf_error_write_failed',
  'result-unknown': 'bookshelf_error_result_unknown',
  'library-changed': 'bookshelf_error_generic', // a merge says it itself (merge-text.ts)
};

const ENTRY_TEXT: Readonly<Record<SkippedEntry['code'], StringKey>> = {
  unreadable: 'bookshelf_entry_unreadable',
  'duplicate-id': 'bookshelf_entry_duplicate_id',
};

export function backupErrorText(error: unknown): string {
  return error instanceof BackupError
    ? t(BACKUP_ERROR_TEXT[error.code], error.params)
    : t('bookshelf_error_generic');
}

/** One line per unreadable entry. Read by shape: the error's class is in the lazy restore code. */
export function unreadableEntryTexts(error: unknown): string[] {
  if (!(error instanceof BackupError) || !('skipped' in error)) return [];
  return (error.skipped as readonly SkippedEntry[]).map((entry) =>
    t(ENTRY_TEXT[entry.code], [entry.index + 1]),
  );
}
