// What the part "Syncing" of the account page says about what came of it (plans/sync/screens.md).
import { BackupError } from '../../core/helpers/backup/backup-general';
import { tm } from '../../core/i18n/merge';
import { ts, type SyncKey } from '../../core/i18n/sync';
import type { SyncOutcome, SyncStoreState, SyncTask } from '../../logic/sync/sync-store';

const RUNNING: Readonly<Record<SyncTask, SyncKey>> = {
  start: 'bookshelf_sync_running',
  sync: 'bookshelf_sync_running',
  compare: 'bookshelf_sync_comparing',
  join: 'bookshelf_sync_joining',
  stop: 'bookshelf_sync_stopping',
};
export const runningText = (task: SyncTask): string => ts(RUNNING[task]);

export function outcomeText(outcome: SyncOutcome): string {
  if (outcome.kind === 'ask-goals') return tm('bookshelf_merge_goals_question');
  if (outcome.kind === 'ask-leaving')
    return ts('bookshelf_sync_leaving_title', [outcome.books.length]);
  return ts(keyOf(outcome));
}

function keyOf(outcome: Exclude<SyncOutcome, { kind: 'ask-goals' | 'ask-leaving' }>): SyncKey {
  switch (outcome.kind) {
    case 'done':
      if (outcome.received)
        return outcome.sent ? 'bookshelf_sync_done_both' : 'bookshelf_sync_done_received';
      return outcome.sent ? 'bookshelf_sync_done_sent' : 'bookshelf_sync_done_nothing';
    case 'off': // Stopped by another tab meanwhile.
    case 'stopped':
      return 'bookshelf_sync_stopped';
    case 'after-restore':
      return outcome.question.number === 0
        ? 'bookshelf_sync_restored_empty'
        : 'bookshelf_sync_restored_title';
    case 'ask-generation':
      return outcome.unsent === 'unknown'
        ? 'bookshelf_sync_replaced_unknown'
        : outcome.unsent
          ? 'bookshelf_sync_replaced_title'
          : 'bookshelf_sync_replaced_only';
    case 'joining':
      return outcome.noBooks === 'online'
        ? 'bookshelf_sync_join_question_no_books'
        : outcome.noBooks === 'here'
          ? 'bookshelf_sync_join_question_only_goals'
          : 'bookshelf_sync_join_question';
    case 'newer':
      return 'bookshelf_sync_newer';
    case 'too-big':
      return 'bookshelf_sync_too_big';
    case 'damaged':
      return outcome.question ? 'bookshelf_sync_damaged' : 'bookshelf_sync_damaged_here';
    case 'busy':
      return 'bookshelf_sync_busy';
    case 'too-many':
      return 'bookshelf_sync_too_many';
    case 'unavailable':
      return 'bookshelf_sync_unavailable';
    case 'signed-out':
      return 'bookshelf_sync_signed_out';
    case 'another-account':
      return 'bookshelf_sync_other';
    case 'elsewhere':
      return 'bookshelf_sync_elsewhere';
    case 'failed':
      return outcome.error instanceof BackupError && outcome.error.code === 'safety-copy-failed'
        ? 'bookshelf_sync_failed_copy'
        : 'bookshelf_sync_failed';
  }
}

/** For screen readers: what runs, what it did, or what is asked. */
export function syncSaid({
  running,
  outcome,
  askedAgain,
  preview,
  autoRefused,
}: Pick<SyncStoreState, 'running' | 'outcome' | 'askedAgain' | 'preview'> & {
  autoRefused: boolean;
}): string {
  if (running) return runningText(running);
  // The preview is a dialog, which is read by itself.
  if (!outcome || preview) return '';
  return [
    askedAgain && ts('bookshelf_sync_again'),
    outcomeText(outcome),
    autoRefused && outcome.kind === 'done' && ts('bookshelf_sync_auto_refused'),
  ]
    .filter(Boolean)
    .join(' ');
}
