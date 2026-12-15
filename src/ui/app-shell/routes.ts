// Route paths and the pure helpers around them (plans/phase-2.md, contract 6).
// Screens build every URL through these functions so encoding and query names live in one place.
import { BookStatus } from '../../core/constants/enums/book-status';

export type SimilarKind = 'tag' | 'author' | 'publisher';

export const paths = {
  home: '/',
  bookNew: '/book/new',
  book: (id: number) => `/book/${id}`,
  bookEdit: (id: number) => `/book/${id}/edit`,
  bookDuplicate: (id: number) => `/book/${id}/duplicate`,
  search: '/search',
  trash: '/trash',
  /** `value` is any text (tag, author, publisher); it is encoded here, never by the caller. */
  similar: (kind: SimilarKind, value: string) => `/similar/${kind}/${encodeURIComponent(value)}`,
  display: '/display',
  statistics: '/statistics',
  settings: '/settings',
} as const;

/** `?list=` values, in URL form. */
export const LIST_PARAM = 'list';
const LIST_SLUGS = {
  [BookStatus.read]: 'read',
  [BookStatus.inProgress]: 'in-progress',
  [BookStatus.forLater]: 'for-later',
  [BookStatus.unfinished]: 'unfinished',
} as const satisfies Record<BookStatus, string>;
export type ListSlug = (typeof LIST_SLUGS)[BookStatus];

export const listSlug = (status: BookStatus): ListSlug => LIST_SLUGS[status];

/** The list a `?list=` value names; null for a missing or unknown value. */
export function parseListParam(value: string | null | undefined): BookStatus | null {
  if (value === null || value === undefined) return null;
  for (const [status, slug] of Object.entries(LIST_SLUGS)) {
    if (slug === value) return Number(status) as BookStatus;
  }
  return null;
}

/** Home URL, optionally on a given list. */
export const homePath = (list?: BookStatus): string =>
  list === undefined ? paths.home : `${paths.home}?${LIST_PARAM}=${listSlug(list)}`;

/**
 * The list the home screen shows: a valid `?list=` wins over the stored tab (contract 6), so a
 * reload or a shared link lands on the same list; otherwise the stored tab index of the user's
 * list order (clamped, since the index is not persisted but the order is).
 */
export function resolveActiveList(
  param: string | null | undefined,
  order: readonly BookStatus[],
  tabIndex: number,
): BookStatus {
  const fromQuery = parseListParam(param);
  if (fromQuery !== null) return fromQuery;
  const fallback = order[0] ?? BookStatus.read;
  return order[tabIndex] ?? fallback;
}

/**
 * True when the history has an in-app entry before the current one. React Router keeps its own
 * position in `history.state.idx` (0 for the first entry of a tab), which survives reloads;
 * `replace` navigations keep it too, so unlike `location.key` it is not fooled by a replace on a
 * direct entry.
 */
export function canGoBackInApp(historyState: unknown): boolean {
  if (typeof historyState !== 'object' || historyState === null) return false;
  const idx = (historyState as { idx?: unknown }).idx;
  return typeof idx === 'number' && idx > 0;
}

export type Section = 'books' | 'statistics' | 'trash' | 'settings';

/** The navigation section a path belongs to (everything book related is "books"). */
export function sectionOfPath(pathname: string): Section {
  if (pathname === paths.statistics || pathname.startsWith(`${paths.statistics}/`))
    return 'statistics';
  if (pathname === paths.trash || pathname.startsWith(`${paths.trash}/`)) return 'trash';
  if (pathname === paths.settings || pathname.startsWith(`${paths.settings}/`)) return 'settings';
  return 'books';
}

/** Phones show the bottom bar only on the two top-level sections; other screens are full screen. */
export const showsBottomNav = (pathname: string): boolean =>
  pathname === paths.home || pathname === paths.statistics;
