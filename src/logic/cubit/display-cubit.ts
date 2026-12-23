// Port of lib/logic/cubit/display_cubit.dart (persisted as 'DisplayCubit').
import { createStore, type StoreApi } from 'zustand/vanilla';
import {
  DisplayType,
  displayTypeName,
  parseDisplayType,
} from '../../core/constants/enums/display-type';
import { isRecord, optBool, prefPersistence, type PrefOptions } from '../persist';

export interface DisplaySettings {
  type: DisplayType;
  bookFormatOnList: boolean;
  showNumberOfBooks: boolean;
  sortAttributesOnList: boolean;
  showTitleOverCover: boolean;
  tagsOnList: boolean;
  /** Columns at phone width (Dart slider 2..4). */
  gridSize: number;
}

export const initialDisplay = (): DisplaySettings => ({
  type: DisplayType.list,
  bookFormatOnList: true,
  showNumberOfBooks: true,
  sortAttributesOnList: true,
  showTitleOverCover: true,
  tagsOnList: false,
  gridSize: 3,
});

/** `DisplayState.fromJson`: required known type; missing fields default; wrong types throw. */
export function displayFromJson(json: unknown): DisplaySettings | null {
  if (!isRecord(json)) return null;
  const type = parseDisplayType(json.display_state);
  if (type === null) return null;
  const gridSize = json.grid_size ?? 3;
  // Bookshelf validation (contract 5): the grid size must be what Dart's slider can produce.
  if (typeof gridSize !== 'number' || !Number.isInteger(gridSize) || gridSize < 2 || gridSize > 4) {
    throw new Error('grid_size out of range');
  }
  return {
    type,
    bookFormatOnList: optBool(json, 'book_format_on_list', true),
    showNumberOfBooks: optBool(json, 'show_number_of_books', true),
    sortAttributesOnList: optBool(json, 'sort_attributes_on_list', true),
    showTitleOverCover: optBool(json, 'show_title_over_cover', true),
    tagsOnList: optBool(json, 'tags_on_list', false),
    gridSize,
  };
}

export const displayToJson = (s: DisplaySettings) => ({
  display_state: displayTypeName(s.type),
  book_format_on_list: s.bookFormatOnList,
  show_number_of_books: s.showNumberOfBooks,
  sort_attributes_on_list: s.sortAttributesOnList,
  show_title_over_cover: s.showTitleOverCover,
  tags_on_list: s.tagsOnList,
  grid_size: s.gridSize,
});

export interface DisplayState extends DisplaySettings {
  setDisplayType(type: DisplayType): void;
  setShowBookFormatOnList(value: boolean): void;
  setShowSortAttributesOnList(value: boolean): void;
  setShowTagsOnList(value: boolean): void;
  setShowTitleOverCover(value: boolean): void;
  setShowNumberOfBooks(value: boolean): void;
  setGridSize(value: number): void;
}

export function createDisplayCubit(opts?: PrefOptions): StoreApi<DisplayState> {
  const persist = prefPersistence(
    'DisplayCubit',
    { fromJson: displayFromJson, toJson: displayToJson },
    opts,
  );
  const store = createStore<DisplayState>((set, get) => {
    const update = (patch: Partial<DisplaySettings>) => {
      set(patch);
      persist.save(get());
    };
    return {
      ...(persist.load() ?? initialDisplay()),
      setDisplayType: (type) => update({ type }),
      setShowBookFormatOnList: (bookFormatOnList) => update({ bookFormatOnList }),
      setShowSortAttributesOnList: (sortAttributesOnList) => update({ sortAttributesOnList }),
      setShowTagsOnList: (tagsOnList) => update({ tagsOnList }),
      setShowTitleOverCover: (showTitleOverCover) => update({ showTitleOverCover }),
      setShowNumberOfBooks: (showNumberOfBooks) => update({ showNumberOfBooks }),
      setGridSize: (gridSize) => {
        if (!Number.isInteger(gridSize) || gridSize < 2 || gridSize > 4) {
          throw new RangeError('grid size must be 2..4');
        }
        update({ gridSize });
      },
    };
  });
  persist.backUp(store.getState, store.setState);
  return store;
}
