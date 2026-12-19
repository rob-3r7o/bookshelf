import { t } from '../../core/i18n/en';

// Bookshelf-only strings of this screen (`bookshelf_*` keys in en.ts).
export const similarStrings = {
  loading: 'bookshelf_loading_books',
  loadFailed: 'bookshelf_books_load_failed',
  noBooks: 'bookshelf_no_books_found',
} as const;
export const sims = (key: keyof typeof similarStrings): string => t(similarStrings[key]);
