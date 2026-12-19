import { t } from '../../core/i18n/en';

// Bookshelf-only strings of this screen (`bookshelf_*` keys in en.ts).
export const searchStrings = {
  noResults: 'bookshelf_no_books_found',
  resultsLabel: 'bookshelf_search_results',
} as const;
export const ss = (key: keyof typeof searchStrings): string => t(searchStrings[key]);
