// What a new book from Open Library starts from: the list in context, the user's default format
// and default tags, and the clock (plans/phase-3.md contract 5). Read when the user acts, so the
// current preferences apply, not the ones of the time the page opened.
import { BookStatus } from '../../core/constants/enums/book-status';
import type { NewBookDefaults } from '../../logic/open-library/types';
import type { AppStores } from '../app-shell/app-stores';
import { parseListParam } from '../app-shell/routes';

/**
 * The list the new book goes to: `?status=` (the list the user came from), else the list the home
 * screen is showing (`home_screen.dart:_getStatusForNewBook`, as `/book/new` does).
 */
export function resolveNewBookStatus(
  stores: Pick<AppStores, 'listsOrder' | 'tabIndex'>,
  statusParam: string | null,
): BookStatus {
  const fromParam = parseListParam(statusParam);
  if (fromParam !== null) return fromParam;
  const { order } = stores.listsOrder.getState();
  const { index } = stores.tabIndex.getState();
  return order[index] ?? BookStatus.read;
}

export function newBookDefaults(
  stores: Pick<AppStores, 'listsOrder' | 'tabIndex' | 'defaultFormat' | 'defaultTags'>,
  statusParam: string | null,
  clock: () => number = Date.now,
): NewBookDefaults {
  return {
    status: resolveNewBookStatus(stores, statusParam),
    bookFormat: stores.defaultFormat.getState().bookFormat,
    tags: stores.defaultTags.getState().tags,
    clock,
  };
}
