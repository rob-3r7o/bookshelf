// The book screen's overflow menu: one entry per id (Dart chose by list index).
import type { StringKey } from '../../core/i18n/en';

export type BookMenuItemId = 'duplicate' | 'similar' | 'delete' | 'restore' | 'delete-permanently';

export interface BookMenuItem {
  id: BookMenuItemId;
  label: StringKey;
}

/**
 * The menu for a book, in Dart's order: Duplicate, then Delete or Restore + Delete permanently.
 * Edit, Dart's first entry, is a button of its own beside the menu.
 * Similar books (Discover, not in Dart) stands before Delete, and only for a book not in the trash.
 */
export function bookMenuItems(deleted: boolean): BookMenuItem[] {
  return [
    { id: 'duplicate', label: 'duplicate_book' },
    ...(deleted
      ? ([
          { id: 'restore', label: 'restore_book' },
          { id: 'delete-permanently', label: 'delete_permanently' },
        ] as const)
      : ([
          { id: 'similar', label: 'bookshelf_similar_books' },
          { id: 'delete', label: 'delete_book' },
        ] as const)),
  ];
}
