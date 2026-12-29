// What a merge says about what went wrong, and about a year's goal (plans/sync/merge.md).
import { BackupError, type BackupErrorCode } from '../../core/helpers/backup/backup-general';
import { t } from '../../core/i18n/en';
import { tm, type MergeKey } from '../../core/i18n/merge';
import type { Book } from '../../model/book';
import type { YearlyChallenge } from '../../model/yearly-challenge';
import { isolate } from '../common/rtl';
import { backupErrorText } from './backup-errors';

/** Where the text of a restore would say "restored". */
const OWN: Readonly<Partial<Record<BackupErrorCode, MergeKey>>> = {
  'safety-copy-failed': 'bookshelf_merge_error_safety_copy',
  'write-failed': 'bookshelf_merge_error_write',
  'result-unknown': 'bookshelf_merge_error_unknown',
  'library-changed': 'bookshelf_merge_error_changed',
  'entries-unreadable': 'bookshelf_merge_error_entries',
};

export function mergeErrorText(error: unknown): string {
  const key = error instanceof BackupError ? OWN[error.code] : undefined;
  return key && error instanceof BackupError ? tm(key, error.params) : backupErrorText(error);
}

/** "2026 (12 books, 3000 pages)". */
export function goalText({ year, books, pages, monthly }: YearlyChallenge): string {
  const amounts = [
    books !== null && `${books} ${t('books_lowercase')}`,
    pages !== null && `${pages} ${t('pages_lowercase')}`,
    monthly?.books != null && `${t('bookshelf_goal_books_a_month')} ${monthly.books}`,
    monthly?.pages != null && `${t('bookshelf_goal_pages_a_month')} ${monthly.pages}`,
  ];
  // A goal that was taken away on one side has none.
  return `${year} (${amounts.filter((amount) => amount !== false).join(', ') || '–'})`;
}

export const nameOf = ({ title, author }: Book): string =>
  isolate([title, author].filter((text) => text !== '').join(', '));
