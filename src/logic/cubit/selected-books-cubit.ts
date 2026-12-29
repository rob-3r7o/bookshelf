// Port of lib/logic/cubit/selected_books_cubit.dart: one global selection (like Dart), plus
// range selection and reconciliation after library events (contract 10), and a mode for choosing
// books that the menu starts before any is chosen.
import { createStore, type StoreApi } from 'zustand/vanilla';

export interface SelectedBooksState {
  ids: ReadonlySet<number>;
  /** "Select" in the menu was pressed: a press on a book chooses it, also when none is chosen. */
  mode: boolean;
  start(): void;
  /** `onBookPressed`. */
  toggle(id: number): void;
  select(id: number): void;
  deselect(id: number): void;
  /** Done with these: deselects them only, keeping the rest; with nothing left the mode ends. */
  deselectMany(ids: Iterable<number>): void;
  /** Shift-click: every id between `fromId` and `toId` in view order, inclusive. */
  selectRange(viewOrder: readonly number[], fromId: number, toId: number): void;
  selectAll(ids: Iterable<number>): void;
  /** `resetSelection`; ends the mode too. */
  clear(): void;
  /** Drop ids that no longer exist after a library change. */
  reconcile(existing: ReadonlySet<number>): void;
}

/** Books are being chosen: from the menu, or because some are already (Ctrl+click, Space). */
export const isSelecting = (s: SelectedBooksState): boolean => s.mode || s.ids.size > 0;

export const createSelectedBooksStore = (): StoreApi<SelectedBooksState> =>
  createStore<SelectedBooksState>((set, get) => {
    const update = (f: (s: Set<number>) => void) => {
      const next = new Set(get().ids);
      f(next);
      set({ ids: next });
    };
    return {
      ids: new Set<number>(),
      mode: false,
      start: () => set({ mode: true }),
      toggle: (id) => update((s) => (s.has(id) ? s.delete(id) : s.add(id))),
      select: (id) => update((s) => s.add(id)),
      deselect: (id) => update((s) => s.delete(id)),
      deselectMany: (ids) => {
        update((s) => [...ids].forEach((id) => s.delete(id)));
        if (get().ids.size === 0) set({ mode: false });
      },
      selectRange: (order, fromId, toId) =>
        update((s) => {
          const a = order.indexOf(fromId);
          const b = order.indexOf(toId);
          if (a < 0 || b < 0) return;
          for (let i = Math.min(a, b); i <= Math.max(a, b); i++) s.add(order[i]!);
        }),
      selectAll: (ids) => update((s) => [...ids].forEach((id) => s.add(id))),
      clear: () => set({ ids: new Set<number>(), mode: false }),
      reconcile: (existing) => {
        if ([...get().ids].every((id) => existing.has(id))) return;
        update((s) => [...s].forEach((id) => existing.has(id) || s.delete(id)));
      },
    };
  });
