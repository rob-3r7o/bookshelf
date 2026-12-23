// Port of lib/logic/cubit/book_lists_order_cubit.dart (persisted as 'BookListsOrderCubit').
import { createStore, type StoreApi } from 'zustand/vanilla';
import { BookStatus } from '../../core/constants/enums/book-status';
import { isRecord, prefPersistence, type PrefOptions } from '../persist';

const NAMES: Record<BookStatus, string> = {
  [BookStatus.read]: 'read',
  [BookStatus.inProgress]: 'inProgress',
  [BookStatus.forLater]: 'forLater',
  [BookStatus.unfinished]: 'unfinished',
};
const BY_NAME = new Map(Object.entries(NAMES).map(([v, n]) => [n, Number(v) as BookStatus]));

export const initialListsOrder = (): BookStatus[] => [
  BookStatus.read,
  BookStatus.inProgress,
  BookStatus.forLater,
  BookStatus.unfinished,
];

/** `byName` throws on unknown names (Dart); Bookshelf also requires a permutation of all four. */
export function listsOrderFromJson(json: unknown): BookStatus[] | null {
  if (!isRecord(json) || !Array.isArray(json.book_lists_order)) return null;
  const order = json.book_lists_order.map((n) => {
    const s = typeof n === 'string' ? BY_NAME.get(n) : undefined;
    if (s === undefined) throw new Error(`unknown list ${String(n)}`);
    return s;
  });
  if (order.length !== 4 || new Set(order).size !== 4) return null;
  return order;
}

export interface BookListsOrderState {
  order: readonly BookStatus[];
  /** Dart `updateOrder(oldIndex, newIndex)` (Flutter reorderable-list indices). */
  updateOrder(oldIndex: number, newIndex: number): void;
}

export function createBookListsOrderCubit(opts?: PrefOptions): StoreApi<BookListsOrderState> {
  const persist = prefPersistence(
    'BookListsOrderCubit',
    {
      fromJson: listsOrderFromJson,
      toJson: (order: readonly BookStatus[]) => ({ book_lists_order: order.map((s) => NAMES[s]) }),
    },
    opts,
  );
  const store = createStore<BookListsOrderState>((set, get) => ({
    order: persist.load() ?? initialListsOrder(),
    updateOrder(oldIndex, newIndex) {
      const order = [...get().order];
      const target = oldIndex < newIndex ? newIndex - 1 : newIndex;
      const [item] = order.splice(oldIndex, 1);
      if (item === undefined) return;
      order.splice(target, 0, item);
      set({ order });
      persist.save(order);
    },
  }));
  persist.backUp(
    () => store.getState().order,
    (order) => store.setState({ order }),
  );
  return store;
}
