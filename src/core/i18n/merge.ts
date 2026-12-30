// The English texts of "Merge" (a backup into the library) and of a book's other versions, loaded
// with the backup screen and that part of the book page, like those for saving a file
// (save-file.ts): the app's first script has no room for them. The other languages have theirs with
// Bookshelf's own (bookshelf-<language>.ts).
import { textOr } from './en';

export const mergeTexts = {
  // Beside "Restore backup".
  bookshelf_merge_action: 'Merge',
  bookshelf_merge_hint:
    'Or merge: what is missing here is added from the backup, and nothing is deleted. You see what will change first.',
  // The preview.
  bookshelf_merge_title: 'Merge backup',
  bookshelf_merge_nothing: 'Your library already has everything that is in this backup.',
  bookshelf_merge_new: 'New books: {}',
  bookshelf_merge_new_trashed: 'Of these, already in the trash in the backup: {}',
  bookshelf_merge_gained: 'Books that get something added: {}',
  bookshelf_merge_two_versions: 'Books that differ from the backup: {}',
  bookshelf_merge_two_versions_how:
    'The version changed last is shown. The other one stays on the page of the book, where you can choose it.',
  bookshelf_merge_equal: 'Books with nothing to add: {}',
  bookshelf_merge_other_covers: 'Covers of the backup that differ and are not taken over: {}',
  bookshelf_merge_in_trash: 'Books of the backup that are in your trash and stay there: {}',
  bookshelf_merge_goals_added: 'Reading goals added for: {}',
  bookshelf_merge_goals_question: 'Reading goals that differ',
  bookshelf_merge_goals_mine: 'Keep mine: {}',
  bookshelf_merge_goals_theirs: 'Take those of the backup: {}',
  bookshelf_merge_settings_stay: 'The settings of the app stay as they are.',
  bookshelf_merge_copy: 'Your library as it is now is saved as the safety copy first.',
  // Is it the same book?
  bookshelf_merge_questions: 'The same book or another copy? Books to check: {}',
  bookshelf_merge_questions_how:
    'These books of the backup look like books you have. A separate book is added beside yours.',
  bookshelf_merge_all: 'For all of them',
  bookshelf_merge_all_same: 'Same book',
  bookshelf_merge_all_separate: 'Separate books',
  bookshelf_merge_all_suggested: 'As suggested',
  bookshelf_merge_in_backup: 'In the backup: {}',
  bookshelf_merge_same_as: 'Same book as: {}',
  bookshelf_merge_separate: 'Separate book',
  bookshelf_merge_added_on: 'added on {}',
  bookshelf_merge_freed: 'Now a separate book: {}',
  bookshelf_merge_show_more: 'Show more ({})',
  // The report, and what can go wrong.
  bookshelf_merge_changed: 'Books changed: {}',
  bookshelf_merge_other_versions: 'Books with other versions: {}',
  bookshelf_merge_goals_changed: 'Reading goals: added from the backup.',
  bookshelf_merge_without_copy: 'Merge without a copy',
  bookshelf_merge_error_safety_copy:
    'A safety copy of your current library could not be saved, so nothing was merged.',
  bookshelf_merge_error_write:
    'The merged library could not be saved. Your library was not changed.',
  bookshelf_merge_error_unknown:
    'The app lost contact with its storage, so the merge may or may not have gone through. Reload the page and merge the backup again: what is there already is not added twice.',
  bookshelf_merge_error_changed:
    'Your library was changed while you were looking at the preview, so nothing was merged. Choose the backup again.',
  bookshelf_merge_error_entries:
    'Books in this backup that cannot be read: {}. Nothing was merged and your library was not changed.',
  // On the page of a book.
  bookshelf_version_title: 'Other versions',
  bookshelf_version_how:
    'A merged backup said this differently. Your book shows the version that was changed last.',
  bookshelf_version_changed: 'from a book changed on {}',
  bookshelf_version_use: 'Use this version',
  bookshelf_version_used: 'Version changed',
  bookshelf_version_delete: 'Delete this version',
  bookshelf_version_deleted: 'Version deleted',
  bookshelf_version_subtitle: 'Subtitle',
  bookshelf_version_status: 'Status',
  bookshelf_version_readings: 'Readings',
  bookshelf_version_genres: 'Genres',
  bookshelf_version_favourite: 'Favourite',
  bookshelf_version_cover: 'Cover',
} as const;

export type MergeTexts = typeof mergeTexts;
export type MergeKey = keyof MergeTexts;

/** `t` for the texts of this file. */
export const tm = (key: MergeKey, args?: readonly (string | number)[]): string =>
  textOr(key, mergeTexts[key], args);
