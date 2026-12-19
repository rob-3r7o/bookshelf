// The book screen's overflow menu: one entry per id (Dart chose by list index).
import type { StringKey } from '../../core/i18n/en';

export type BookMenuItemId = 'edit' | 'duplicate' | 'delete' | 'restore' | 'delete-permanently';

export interface BookMenuItem {
  id: BookMenuItemId;
  label: StringKey;
}

/** The menu for a book, in Dart's order: Edit, Duplicate, then Delete or Restore + Delete permanently. */
export function bookMenuItems(deleted: boolean): BookMenuItem[] {
  return [
    { id: 'edit', label: 'edit_book' },
    { id: 'duplicate', label: 'duplicate_book' },
    ...(deleted
      ? ([
          { id: 'restore', label: 'restore_book' },
          { id: 'delete-permanently', label: 'delete_permanently' },
        ] as const)
      : ([{ id: 'delete', label: 'delete_book' }] as const)),
  ];
}
