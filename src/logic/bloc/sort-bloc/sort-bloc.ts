// Port of lib/logic/bloc/sort_bloc/sort_{finished,in_progress,for_later,unfinished}_books_bloc.dart:
// four identical blocs, one per list, persisted under their Dart names. State, JSON and event
// transitions are in src/logic/sort/sort-state.ts (P2-3), the single serializer.
import { createStore, type StoreApi } from 'zustand/vanilla';
import { BookStatus } from '../../../core/constants/enums/book-status';
import type { BookFormat } from '../../../core/constants/enums/book-format';
import type { SortType } from '../../../core/constants/enums/sort-type';
import {
  changeBookType,
  changeFilterOutTags,
  changeFilterTagsAsAnd,
  changeGenres,
  changeGroupByGenre,
  changeIgnoreArticles,
  changeOnlyFavourite,
  changeSortType,
  changeTags,
  changeYears,
  clearFilters,
  defaultSortState,
  sortStateFromJsonStrict,
  sortStateToJson,
  toggleOrder,
  type ListKind,
  type SortState,
} from '../../sort/sort-state';
import { prefPersistence, type PrefOptions } from '../../persist';

export const SORT_BLOC_NAMES: Readonly<Record<ListKind, string>> = {
  [BookStatus.read]: 'SortFinishedBooksBloc',
  [BookStatus.inProgress]: 'SortInProgressBooksBloc',
  [BookStatus.forLater]: 'SortForLaterBooksBloc',
  [BookStatus.unfinished]: 'SortUnfinishedBooksBloc',
};

export interface SortBlocState {
  state: SortState;
  changeSortType(sortType: SortType): void;
  toggleOrder(): void;
  changeOnlyFavourite(value: boolean): void;
  changeIgnoreArticles(value: boolean): void;
  changeBookType(bookType: BookFormat | null): void;
  changeYears(years: string | null): void;
  changeTags(tags: string | null): void;
  changeFilterTagsAsAnd(value: boolean): void;
  changeFilterOutTags(value: boolean): void;
  changeGenres(genres: SortState['genres']): void;
  changeGroupByGenre(value: boolean): void;
  clearFilters(): void;
}

export function createSortBloc(listKind: ListKind, opts?: PrefOptions): StoreApi<SortBlocState> {
  const persist = prefPersistence(
    SORT_BLOC_NAMES[listKind],
    {
      // Strict: anything invalid (incl. unknown enum values) is rejected → defaults + warning.
      fromJson: (json: unknown) => sortStateFromJsonStrict(json, listKind),
      toJson: sortStateToJson,
    },
    opts,
  );
  const store = createStore<SortBlocState>((set, get) => {
    const apply = (f: (s: SortState) => SortState) => {
      const state = f(get().state);
      set({ state });
      persist.save(state);
    };
    return {
      state: persist.load() ?? defaultSortState(listKind),
      changeSortType: (t) => apply((s) => changeSortType(s, t)),
      toggleOrder: () => apply(toggleOrder),
      changeOnlyFavourite: (v) => apply((s) => changeOnlyFavourite(s, v)),
      changeIgnoreArticles: (v) => apply((s) => changeIgnoreArticles(s, v)),
      changeBookType: (b) => apply((s) => changeBookType(s, b)),
      changeYears: (y) => apply((s) => changeYears(s, y)),
      changeTags: (t) => apply((s) => changeTags(s, t)),
      changeFilterTagsAsAnd: (v) => apply((s) => changeFilterTagsAsAnd(s, v)),
      changeFilterOutTags: (v) => apply((s) => changeFilterOutTags(s, v)),
      changeGenres: (v) => apply((s) => changeGenres(s, v)),
      changeGroupByGenre: (v) => apply((s) => changeGroupByGenre(s, v)),
      clearFilters: () => apply(clearFilters),
    };
  });
  // The order and the sections only: a restored filter would hide books of the restored library.
  const orderOf = ({ sortType, isAsc, ignoreArticles, groupByGenre }: SortState): SortState => ({
    ...defaultSortState(listKind),
    sortType,
    isAsc,
    ignoreArticles,
    groupByGenre,
  });
  persist.backUp(
    () => orderOf(store.getState().state),
    (state) => store.setState({ state: orderOf(state) }),
  );
  return store;
}
