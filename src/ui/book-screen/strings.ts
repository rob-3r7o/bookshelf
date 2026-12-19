import { t } from '../../core/i18n/en';

// Bookshelf-only strings of the book screen (`bookshelf_*` keys in en.ts).
export const bookScreenStrings = {
  /** Button under a collapsed long text (description, review, notes). */
  showFullText: 'bookshelf_show_full_text',
  /** Accessible name of the progress indicator while the book loads. */
  loading: 'bookshelf_loading_book',
  /** Shown when the book could not be read from the database. */
  loadFailed: 'bookshelf_load_failed',
  /** Snackbar when a start / finish / favourite / delete / restore write failed. */
  actionFailed: 'bookshelf_action_failed',
} as const;

export type BookScreenStringKey = keyof typeof bookScreenStrings;
export const bs = (key: BookScreenStringKey): string => t(bookScreenStrings[key]);
