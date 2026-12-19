import { t } from '../../core/i18n/en';

// Bookshelf-only strings of this screen (`bookshelf_*` keys in en.ts).
export const trashStrings = {
  loading: 'bookshelf_loading_deleted_books',
  loadFailed: 'bookshelf_deleted_books_load_failed',
} as const;
export const ts = (key: keyof typeof trashStrings): string => t(trashStrings[key]);
