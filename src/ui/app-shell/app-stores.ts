// The application's Zustand stores, created once per open database and shared through React
// context (plans/phase-2.md, contracts 1 and 5). Components read them with the typed hooks below
// (`useLibrary(selector)`, `useDisplay(selector)`, ...); code that needs actions outside render
// gets the store objects from `useAppStores()` and calls `store.getState().action()`.
import { createContext, useContext } from 'react';
import {
  createChallengeStore,
  type ChallengeState,
} from '../../logic/bloc/challenge-bloc/challenge-store';
import { createWelcomeBloc, type WelcomeState } from '../../logic/bloc/welcome-bloc/welcome-bloc';
import {
  createStatisticsStore,
  type StatisticsState,
} from '../../logic/bloc/stats-bloc/stats-bloc';
import { useStore, type StoreApi } from 'zustand';
import { BookStatus } from '../../core/constants/enums/book-status';
import type { Library } from '../../core/helpers/backup/backup-general';
import {
  createRatingTypeBloc,
  type RatingTypeState,
} from '../../logic/bloc/rating-type-bloc/rating-type-bloc';
import { createSortBloc, type SortBlocState } from '../../logic/bloc/sort-bloc/sort-bloc';
import {
  createLibraryStore,
  createTrashStore,
  type LibraryState,
  type TrashState,
} from '../../logic/cubit/book-cubit';
import {
  createBookListsOrderCubit,
  type BookListsOrderState,
} from '../../logic/cubit/book-lists-order-cubit';
import {
  createBooksTabIndexCubit,
  type BooksTabIndexState,
} from '../../logic/cubit/books-tab-index-cubit';
import {
  createDefaultBooksFormatCubit,
  type DefaultBooksFormatState,
} from '../../logic/cubit/default-book-status-cubit';
import {
  createDefaultBookTagsCubit,
  type DefaultBookTagsState,
} from '../../logic/cubit/default-book-tags-cubit';
import { createDisplayCubit, type DisplayState } from '../../logic/cubit/display-cubit';
import {
  createOlEditionsStore,
  type EditionsFetch,
  type OlEditionsState,
} from '../../logic/cubit/ol-editions-store';
import {
  createOlSearchStore,
  type OlSearchState,
  type SearchFetch,
} from '../../logic/cubit/ol-search-store';
import {
  createSelectedBooksStore,
  type SelectedBooksState,
} from '../../logic/cubit/selected-books-cubit';
import {
  createBackupReminderStore,
  type BackupReminderState,
} from '../../logic/backup-reminder-store';
import {
  createCoverSearchPrefs,
  type CoverSearchPrefsState,
} from '../../logic/covers/cover-search-prefs';
import { createDiscoverPrefs, type DiscoverPrefsState } from '../../logic/discover/discover-prefs';
import { createLibraryJobStore, type LibraryJobState } from '../../logic/library-job-store';
import {
  createMissingCoversStore,
  type MissingCoversState,
} from '../../logic/missing-covers-store';
import type { PrefOptions } from '../../logic/persist';
import {
  createUnfinishedStore,
  type UnfinishedState,
} from '../../logic/unfinished/unfinished-store';
import type { FormStorage } from '../../resources/form-storage';
import { Repository } from '../../resources/repository';
import { createCoverCache, type CoverCache } from '../common/cover-cache';
import type { ListKind } from '../../logic/sort/sort-state';

export interface AppStores {
  library: StoreApi<LibraryState>;
  challenges: StoreApi<ChallengeState>;
  statistics: StoreApi<StatisticsState>;
  trash: StoreApi<TrashState>;
  display: StoreApi<DisplayState>;
  listsOrder: StoreApi<BookListsOrderState>;
  tabIndex: StoreApi<BooksTabIndexState>;
  defaultFormat: StoreApi<DefaultBooksFormatState>;
  defaultTags: StoreApi<DefaultBookTagsState>;
  ratingType: StoreApi<RatingTypeState>;
  /** The global book selection (Dart `SelectedBooksCubit`). */
  selected: StoreApi<SelectedBooksState>;
  /** Object-URL cache for covers; started and disposed by <AppStoresProvider>. */
  covers: CoverCache;
  /** Open Library search: chip choice and results kept for the session (Dart's app-wide bloc). */
  olSearch: StoreApi<OlSearchState>;
  /** Editions of a work: the "only with covers" switch and the pages kept for the session. */
  olEditions: StoreApi<OlEditionsState>;
  /** Backup, export, restore and import: one at a time. */
  jobs: StoreApi<LibraryJobState>;
  missingCovers: StoreApi<MissingCoversState>;
  backupReminder: StoreApi<BackupReminderState>;
  /** The reader's choices for Discover; its pages have a store of their own, made when they open. */
  discoverPrefs: StoreApi<DiscoverPrefsState>;
  /** The book form that was open when the app was closed. */
  unfinished: StoreApi<UnfinishedState>;
  /** The reader's choices for the cover search, device only. */
  coverSearchPrefs: StoreApi<CoverSearchPrefsState>;
  /** Whether the welcome screen may still be shown. */
  welcome: StoreApi<WelcomeState>;
  /** One sort/filter store per list, like Dart's four sort blocs. */
  sort: Readonly<Record<ListKind, StoreApi<SortBlocState>>>;
}

/**
 * `olSearchFetch` / `olEditionsFetch` replace the network requests of the Open Library screens, and
 * `formStorage` the browser's storage for the unfinished form (tests).
 */
export function createAppStores(
  lib: Library,
  prefOptions?: PrefOptions,
  olSearchFetch?: SearchFetch,
  olEditionsFetch?: EditionsFetch,
  formStorage?: FormStorage,
): AppStores {
  const prefs: PrefOptions = { backup: lib.settings, ...prefOptions };
  const library = createLibraryStore(lib);
  const challenges = createChallengeStore(lib);
  const backupReminder = createBackupReminderStore(lib, prefs);
  const coverSearchPrefs = createCoverSearchPrefs(prefs);
  return {
    library,
    challenges,
    statistics: createStatisticsStore(lib, library, challenges),
    trash: createTrashStore(lib),
    display: createDisplayCubit(prefs),
    listsOrder: createBookListsOrderCubit(prefs),
    tabIndex: createBooksTabIndexCubit(),
    defaultFormat: createDefaultBooksFormatCubit(prefs),
    defaultTags: createDefaultBookTagsCubit(prefs),
    ratingType: createRatingTypeBloc(prefs),
    selected: createSelectedBooksStore(),
    covers: createCoverCache(lib),
    olSearch: createOlSearchStore(olSearchFetch),
    olEditions: createOlEditionsStore(olEditionsFetch),
    jobs: createLibraryJobStore(lib, backupReminder),
    missingCovers: createMissingCoversStore(lib.events, async () => {
      const { browserMissingCoversDeps } = await import('../../logic/download-missing-covers');
      return browserMissingCoversDeps(new Repository(lib), lib.events, {
        on: () => coverSearchPrefs.getState().shopsForMissing,
        subscribe: (listener) => coverSearchPrefs.subscribe(listener),
      });
    }),
    backupReminder,
    discoverPrefs: createDiscoverPrefs(prefs),
    unfinished: createUnfinishedStore(lib, formStorage),
    coverSearchPrefs,
    welcome: createWelcomeBloc(prefs),
    sort: {
      [BookStatus.read]: createSortBloc(BookStatus.read, prefs),
      [BookStatus.inProgress]: createSortBloc(BookStatus.inProgress, prefs),
      [BookStatus.forLater]: createSortBloc(BookStatus.forLater, prefs),
      [BookStatus.unfinished]: createSortBloc(BookStatus.unfinished, prefs),
    },
  };
}

/** Keeps the selection to books that still exist (contract 10); returns the unsubscribe function. */
export function reconcileSelectionWithLibrary(stores: Pick<AppStores, 'library' | 'selected'>) {
  return stores.library.subscribe((state, previous) => {
    if (state.status !== 'ready' || state.books === previous.books) return;
    stores.selected.getState().reconcile(new Set(state.books.map((b) => b.id!)));
  });
}

export const AppStoresContext = createContext<AppStores | null>(null);
/** The library (database, covers, events) the stores were created for. */
export const AppLibraryContext = createContext<Library | null>(null);

export function useAppStores(): AppStores {
  const stores = useContext(AppStoresContext);
  if (!stores) throw new Error('useAppStores() outside <AppStoresProvider>');
  return stores;
}

export function useAppLibrary(): Library {
  const lib = useContext(AppLibraryContext);
  if (!lib) throw new Error('useAppLibrary() outside <AppStoresProvider>');
  return lib;
}

export const useLibrary = <T>(selector: (state: LibraryState) => T): T =>
  useStore(useAppStores().library, selector);
export const useChallenges = <T>(selector: (state: ChallengeState) => T): T =>
  useStore(useAppStores().challenges, selector);
export const useStatistics = <T>(selector: (state: StatisticsState) => T): T =>
  useStore(useAppStores().statistics, selector);
export const useTrash = <T>(selector: (state: TrashState) => T): T =>
  useStore(useAppStores().trash, selector);
export const useDisplay = <T>(selector: (state: DisplayState) => T): T =>
  useStore(useAppStores().display, selector);
export const useBookListsOrder = <T>(selector: (state: BookListsOrderState) => T): T =>
  useStore(useAppStores().listsOrder, selector);
export const useBooksTabIndex = <T>(selector: (state: BooksTabIndexState) => T): T =>
  useStore(useAppStores().tabIndex, selector);
export const useDefaultBooksFormat = <T>(selector: (state: DefaultBooksFormatState) => T): T =>
  useStore(useAppStores().defaultFormat, selector);
export const useDefaultBookTags = <T>(selector: (state: DefaultBookTagsState) => T): T =>
  useStore(useAppStores().defaultTags, selector);
export const useRatingType = <T>(selector: (state: RatingTypeState) => T): T =>
  useStore(useAppStores().ratingType, selector);
export const useSelectedBooks = <T>(selector: (state: SelectedBooksState) => T): T =>
  useStore(useAppStores().selected, selector);
export const useSort = <T>(listKind: ListKind, selector: (state: SortBlocState) => T): T =>
  useStore(useAppStores().sort[listKind], selector);
export const useOlSearch = <T>(selector: (state: OlSearchState) => T): T =>
  useStore(useAppStores().olSearch, selector);
export const useOlEditions = <T>(selector: (state: OlEditionsState) => T): T =>
  useStore(useAppStores().olEditions, selector);
export const useLibraryJobs = <T>(selector: (state: LibraryJobState) => T): T =>
  useStore(useAppStores().jobs, selector);
export const useMissingCovers = <T>(selector: (state: MissingCoversState) => T): T =>
  useStore(useAppStores().missingCovers, selector);
export const useDiscoverPrefs = <T>(selector: (state: DiscoverPrefsState) => T): T =>
  useStore(useAppStores().discoverPrefs, selector);
export const useCoverSearchPrefs = <T>(selector: (state: CoverSearchPrefsState) => T): T =>
  useStore(useAppStores().coverSearchPrefs, selector);
export const useBackupReminder = <T>(selector: (state: BackupReminderState) => T): T =>
  useStore(useAppStores().backupReminder, selector);
