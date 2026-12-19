// Port of lib/logic/cubit/books_tab_index_cubit.dart. Not persisted (Dart opens on tab 0).
import { createStore, type StoreApi } from 'zustand/vanilla';

export interface BooksTabIndexState {
  index: number;
  setTabIndex(index: number): void;
}

export const createBooksTabIndexCubit = (): StoreApi<BooksTabIndexState> =>
  createStore<BooksTabIndexState>((set) => ({
    index: 0,
    setTabIndex: (index) => set({ index }),
  }));
