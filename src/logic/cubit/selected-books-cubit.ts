// Port of lib/logic/cubit/selected_books_cubit.dart: one global selection (like Dart), plus
// range selection and reconciliation after library events (contract 10).
import { createStore, type StoreApi } from 'zustand/vanilla';

export interface SelectedBooksState {
  ids: ReadonlySet<number>;
  /** `onBookPressed`. */
  toggle(id: number): void;
  select(id: number): void;
  deselect(id: number): void;
  /** Deselects these ids only (one update), keeping the rest of the selection. */
  deselectMany(ids: Iterable<number>): void;
  /** Shift-click: every id between `fromId` and `toId` in view order, inclusive. */
  selectRange(viewOrder: readonly number[], fromId: number, toId: number): void;
  selectAll(ids: Iterable<number>): void;
  /** `resetSelection`. */
  clear(): void;
  /** Drop ids that no longer exist after a library change. */
  reconcile(existing: ReadonlySet<number>): void;
}

export const createSelectedBooksStore = (): StoreApi<SelectedBooksState> =>
  createStore<SelectedBooksState>((set, get) => {
    const update = (f: (s: Set<number>) => void) => {
      const next = new Set(get().ids);
      f(next);
      set({ ids: next });
    };
    return {
      ids: new Set<number>(),
      toggle: (id) => update((s) => (s.has(id) ? s.delete(id) : s.add(id))),
      select: (id) => update((s) => s.add(id)),
      deselect: (id) => update((s) => s.delete(id)),
      deselectMany: (ids) => update((s) => [...ids].forEach((id) => s.delete(id))),
      selectRange: (order, fromId, toId) =>
        update((s) => {
          const a = order.indexOf(fromId);
          const b = order.indexOf(toId);
          if (a < 0 || b < 0) return;
          for (let i = Math.min(a, b); i <= Math.max(a, b); i++) s.add(order[i]!);
        }),
      selectAll: (ids) => update((s) => [...ids].forEach((id) => s.add(id))),
      clear: () => set({ ids: new Set<number>() }),
      reconcile: (existing) => {
        if ([...get().ids].every((id) => existing.has(id))) return;
        update((s) => [...s].forEach((id) => existing.has(id) || s.delete(id)));
      },
    };
  });
