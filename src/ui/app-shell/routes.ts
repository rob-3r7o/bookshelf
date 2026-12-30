// Route paths and the pure helpers around them (plans/phase-2.md, contract 6).
// Screens build every URL through these functions so encoding and query names live in one place.
import { BookStatus } from '../../core/constants/enums/book-status';
import { OLSearchType } from '../../core/constants/enums/ol-search-type';
import type { ShelfId } from '../../logic/discover/contract';
import type { UnfinishedForm } from '../../logic/unfinished/form-snapshot';
import type { CsvFormat } from '../settings-screen/csv-read';

export type SimilarKind = 'tag' | 'author' | 'publisher' | 'series' | 'genre';

export const paths = {
  home: '/',
  bookNew: '/book/new',
  book: (id: number) => `/book/${id}`,
  bookEdit: (id: number) => `/book/${id}/edit`,
  bookDuplicate: (id: number) => `/book/${id}/duplicate`,
  search: '/search',
  /** Open Library search (plans/phase-3.md contract 7); `?q=&type=&status=`, see `openLibrarySearchPath`. */
  openLibrarySearch: '/add/search',
  /** Where the manifest sends what another app shares; goes on to `openLibrarySearch`. */
  share: '/add/share',
  /** Asks which book a shared picture is the cover of; `?token=`, or `?error=` (share-target.js). */
  shareCover: '/add/share-cover',
  /** Editions of a work; the card passes `?title=&author=&year=&status=`, see `openLibraryEditionsPath`. */
  openLibraryEditions: (work: string) => `/add/work/${encodeURIComponent(work)}/editions`,
  /** The suggestions; what they are filtered by is in the address (`?genre=&length=…`). */
  discover: '/discover',
  /** All of one shelf, with the same filters. */
  discoverShelf: (shelf: ShelfId) => `/discover/shelf/${shelf}`,
  /** `key` as in `DiscoverBook`: a work of Open Library or a number of Apple. */
  discoverBook: (key: string) => `/discover/book/${encodeURIComponent(key)}`,
  discoverHidden: '/discover/hidden',
  discoverAbout: '/discover/about',
  series: '/series',
  quotes: '/quotes',
  trash: '/trash',
  /**
   * `value` is any text (tag, author, publisher, series, a genre as it is stored); it is encoded here,
   * never by the caller.
   */
  similar: (kind: SimilarKind, value: string) => `/similar/${kind}/${encodeURIComponent(value)}`,
  display: '/display',
  statistics: '/statistics',
  yearSummary: (year: number) => `/statistics/year/${year}`,
  settings: '/settings',
  settingsListsOrder: '/settings/lists-order',
  settingsDefaultTags: '/settings/default-tags',
  settingsMissingCovers: '/settings/missing-covers',
  settingsMissingGenres: '/settings/missing-genres',
  settingsBackup: '/settings/backup',
  settingsAppearance: '/settings/appearance',
  settingsAccent: '/settings/accent',
  settingsLicences: '/settings/licences',
  settingsDiagnostics: '/settings/diagnostics',
  /** Signing in with Google; the server sends the browser back here (server/api.ts). */
  settingsAccount: '/settings/account',
  settingsPrivacy: '/settings/privacy',
} as const;

/** Router state of the backup page: the button to focus (the welcome screen's choices). */
export interface BackupArrival {
  focus: 'restore' | CsvFormat;
}

/** Router state of a form's page: the shared picture (its token) to open the crop editor on. */
export interface SharedCoverArrival {
  sharedCover: string;
}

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

/** `?type=` values of the Open Library search page. */
export const OL_TYPE_PARAM = 'type';
const OL_TYPE_SLUGS = {
  [OLSearchType.general]: 'general',
  [OLSearchType.title]: 'title',
  [OLSearchType.author]: 'author',
  [OLSearchType.isbn]: 'isbn',
} as const;
export type OlSearchTypeChoice =
  | typeof OLSearchType.general
  | typeof OLSearchType.title
  | typeof OLSearchType.author
  | typeof OLSearchType.isbn;
export const OL_SEARCH_TYPE_CHOICES: readonly OlSearchTypeChoice[] = [
  OLSearchType.general,
  OLSearchType.title,
  OLSearchType.author,
  OLSearchType.isbn,
];

export const olTypeSlug = (type: OlSearchTypeChoice): string => OL_TYPE_SLUGS[type];

/** The search type a `?type=` value names; general (the default of every visit) otherwise. */
export function parseOlTypeParam(value: string | null | undefined): OlSearchTypeChoice {
  for (const type of OL_SEARCH_TYPE_CHOICES) if (OL_TYPE_SLUGS[type] === value) return type;
  return OLSearchType.general;
}

/** `/add/search` for the list the new book goes to, optionally with a search already filled in. */
export function openLibrarySearchPath(
  opts: {
    status?: BookStatus;
    q?: string;
    type?: OlSearchTypeChoice;
  } = {},
): string {
  const params = new URLSearchParams();
  if (opts.status !== undefined) params.set('status', listSlug(opts.status));
  if (opts.q) {
    params.set('q', opts.q);
    params.set(OL_TYPE_PARAM, olTypeSlug(opts.type ?? OLSearchType.general));
  }
  const query = params.toString();
  return query === '' ? paths.openLibrarySearch : `${paths.openLibrarySearch}?${query}`;
}

/** The editions page of a work with the search card's context (decision 4). */
export function openLibraryEditionsPath(
  work: string,
  context: { title?: string; author?: string; year?: number | null; status?: BookStatus } = {},
): string {
  const params = new URLSearchParams();
  if (context.title) params.set('title', context.title);
  if (context.author) params.set('author', context.author);
  if (context.year !== undefined && context.year !== null) params.set('year', String(context.year));
  if (context.status !== undefined) params.set('status', listSlug(context.status));
  const query = params.toString();
  const base = paths.openLibraryEditions(work);
  return query === '' ? base : `${base}?${query}`;
}

/** The page of a form that was not finished. */
export function unfinishedFormPath({
  mode,
  bookId,
}: Pick<UnfinishedForm, 'mode' | 'bookId'>): string {
  if (mode === 'new') return paths.bookNew;
  return mode === 'edit' ? paths.bookEdit(bookId!) : paths.bookDuplicate(bookId!);
}

/** `/book/new` opened with a prefill (`toPrefillParams` / `manualPrefillParams`). */
export const bookNewPath = (prefill: URLSearchParams): string => {
  const query = prefill.toString();
  return query === '' ? paths.bookNew : `${paths.bookNew}?${query}`;
};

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

export type Section = 'books' | 'discover' | 'statistics' | 'trash' | 'settings';

/** The navigation section a path belongs to (everything book related is "books"). */
export function sectionOfPath(pathname: string): Section {
  if (pathname === paths.discover || pathname.startsWith(`${paths.discover}/`)) return 'discover';
  if (pathname === paths.statistics || pathname.startsWith(`${paths.statistics}/`))
    return 'statistics';
  if (pathname === paths.trash || pathname.startsWith(`${paths.trash}/`)) return 'trash';
  if (pathname === paths.settings || pathname.startsWith(`${paths.settings}/`)) return 'settings';
  return 'books';
}

/** Phones show the bottom bar only on the top-level sections; other screens are full screen. */
export const showsBottomNav = (pathname: string): boolean =>
  pathname === paths.home || pathname === paths.discover || pathname === paths.statistics;
