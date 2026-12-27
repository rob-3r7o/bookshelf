import { t, type StringKey } from '../../core/i18n/en';
import type { FormMode } from '../../logic/unfinished/form-snapshot';

export const FORM_TITLE: Record<FormMode, StringKey> = {
  new: 'add_new_book',
  edit: 'edit_book',
  duplicate: 'duplicate_book',
};

// Strings of the add / edit / duplicate screen: `bookshelf_*` keys in en.ts.
export type AddBookStringKey = 'bookshelf_loading_form' | Extract<StringKey, `bookshelf_${string}`>;

export function ab(key: AddBookStringKey, args: readonly (string | number)[] = []): string {
  // The form's loading indicator reads like the book screen's.
  return t(key === 'bookshelf_loading_form' ? 'bookshelf_loading_book' : key, args);
}
