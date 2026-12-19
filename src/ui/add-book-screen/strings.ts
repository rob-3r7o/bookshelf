import { t, type StringKey } from '../../core/i18n/en';

// Strings of the add / edit / duplicate screen: `bookshelf_*` keys in en.ts.
export type AddBookStringKey = 'bookshelf_loading_form' | Extract<StringKey, `bookshelf_${string}`>;

export function ab(key: AddBookStringKey, args: readonly (string | number)[] = []): string {
  // The form's loading indicator reads like the book screen's.
  return t(key === 'bookshelf_loading_form' ? 'bookshelf_loading_book' : key, args);
}
