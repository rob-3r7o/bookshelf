// P2-2b: persisted preference stores (plans/phase-2.md contract 5).
import { describe, expect, it, vi } from 'vitest';
import { BookFormat } from '../../../src/core/constants/enums/book-format';
import { BookStatus } from '../../../src/core/constants/enums/book-status';
import { DisplayType, RatingType, SortType } from '../../../src/core/constants/enums/enums';
import { createBookListsOrderCubit } from '../../../src/logic/cubit/book-lists-order-cubit';
import { createBooksTabIndexCubit } from '../../../src/logic/cubit/books-tab-index-cubit';
import { createDefaultBookTagsCubit } from '../../../src/logic/cubit/default-book-tags-cubit';
import { createDefaultBooksFormatCubit } from '../../../src/logic/cubit/default-book-status-cubit';
import { createDisplayCubit } from '../../../src/logic/cubit/display-cubit';
import { createRatingTypeBloc } from '../../../src/logic/bloc/rating-type-bloc/rating-type-bloc';
import { createSortBloc } from '../../../src/logic/bloc/sort-bloc/sort-bloc';
import { prefKey, type PrefStorage } from '../../../src/logic/persist';

class MemoryStorage implements PrefStorage {
  readonly data = new Map<string, string>();
  failWrites = false;
  getItem(k: string) {
    return this.data.get(k) ?? null;
  }
  setItem(k: string, v: string) {
    if (this.failWrites) throw new DOMException('quota', 'QuotaExceededError');
    this.data.set(k, v);
  }
}
const quiet = () => vi.fn();

describe('keys and storage', () => {
  it('versioned key per Dart store name', () => {
    expect(prefKey('DisplayCubit')).toBe('bookshelf:pref:v1:DisplayCubit');
  });

  it('writes Dart JSON on change; a new store reads it back', () => {
    const storage = new MemoryStorage();
    const a = createDisplayCubit({ storage, warn: quiet() });
    a.getState().setDisplayType(DisplayType.grid);
    a.getState().setGridSize(4);
    expect(JSON.parse(storage.data.get(prefKey('DisplayCubit'))!)).toEqual({
      display_state: 'grid',
      book_format_on_list: true,
      show_number_of_books: true,
      sort_attributes_on_list: true,
      show_title_over_cover: true,
      tags_on_list: false,
      grid_size: 4,
    });
    const b = createDisplayCubit({ storage, warn: quiet() });
    expect([b.getState().type, b.getState().gridSize]).toEqual([DisplayType.grid, 4]);
  });

  it('a failing write keeps the value in memory and warns once', () => {
    const storage = new MemoryStorage();
    storage.failWrites = true;
    const warn = vi.fn();
    const store = createRatingTypeBloc({ storage, warn });
    store.getState().change(RatingType.number);
    store.getState().change(RatingType.bar);
    store.getState().change(RatingType.number);
    expect(store.getState().ratingType).toBe(RatingType.number);
    expect(warn).toHaveBeenCalledTimes(1);
  });

  it('no storage at all (private mode): defaults and memory only', () => {
    const store = createDefaultBookTagsCubit({ storage: null, warn: quiet() });
    store.getState().updateTag('x');
    expect(store.getState().tags).toEqual(['x']);
  });

  it('malformed JSON gives defaults and is logged once', () => {
    const storage = new MemoryStorage();
    storage.data.set(prefKey('BookListsOrderCubit'), '{not json');
    const warn = vi.fn();
    const store = createBookListsOrderCubit({ storage, warn });
    expect(store.getState().order).toEqual([
      BookStatus.read,
      BookStatus.inProgress,
      BookStatus.forLater,
      BookStatus.unfinished,
    ]);
    expect(warn).toHaveBeenCalledTimes(1);
  });
});

describe('DisplayCubit (display_cubit.dart)', () => {
  const load = (json: unknown) => {
    const storage = new MemoryStorage();
    storage.data.set(prefKey('DisplayCubit'), JSON.stringify(json));
    return createDisplayCubit({ storage, warn: quiet() }).getState();
  };
  it('missing fields take their defaults; display type is required', () => {
    const s = load({ display_state: 'list_compact' });
    expect([s.type, s.bookFormatOnList, s.tagsOnList, s.gridSize]).toEqual([
      DisplayType.compactList,
      true,
      false,
      3,
    ]);
    expect(load({ grid_size: 2 }).type).toBe(DisplayType.list); // no type → defaults
    expect(load({ display_state: 'mosaic' }).gridSize).toBe(3);
  });
  it('a wrong type or a grid size outside 2..4 gives all defaults', () => {
    expect(load({ display_state: 'grid', tags_on_list: 'yes' }).type).toBe(DisplayType.list);
    expect(load({ display_state: 'grid', grid_size: 7 }).type).toBe(DisplayType.list);
    expect(load({ display_state: 'grid', grid_size: 2.5 }).type).toBe(DisplayType.list);
  });
});

describe('BookListsOrderCubit', () => {
  const load = (json: unknown) => {
    const storage = new MemoryStorage();
    storage.data.set(prefKey('BookListsOrderCubit'), JSON.stringify(json));
    return createBookListsOrderCubit({ storage, warn: quiet() }).getState().order;
  };
  const def = [BookStatus.read, BookStatus.inProgress, BookStatus.forLater, BookStatus.unfinished];
  it('enum names round-trip; updateOrder moves one list like Dart', () => {
    const storage = new MemoryStorage();
    const store = createBookListsOrderCubit({ storage, warn: quiet() });
    store.getState().updateOrder(0, 2);
    expect(JSON.parse(storage.data.get(prefKey('BookListsOrderCubit'))!)).toEqual({
      book_lists_order: ['inProgress', 'read', 'forLater', 'unfinished'], // Flutter reorder semantics
    });
    expect(load({ book_lists_order: ['unfinished', 'read', 'forLater', 'inProgress'] })).toEqual([
      BookStatus.unfinished,
      BookStatus.read,
      BookStatus.forLater,
      BookStatus.inProgress,
    ]);
  });
  it('unknown names, duplicates or missing statuses give the default order', () => {
    expect(load({ book_lists_order: ['read', 'finished', 'forLater', 'unfinished'] })).toEqual(def);
    expect(load({ book_lists_order: ['read', 'read', 'forLater', 'unfinished'] })).toEqual(def);
    expect(load({ book_lists_order: ['read', 'forLater'] })).toEqual(def);
  });
});

describe('small stores', () => {
  it('DefaultBooksFormatCubit stores the enum value', () => {
    const storage = new MemoryStorage();
    createDefaultBooksFormatCubit({ storage, warn: quiet() })
      .getState()
      .setBookFormat(BookFormat.ebook);
    expect(JSON.parse(storage.data.get(prefKey('DefaultBooksFormatCubit'))!)).toEqual({
      default_books_format: 2,
    });
    expect(createDefaultBooksFormatCubit({ storage, warn: quiet() }).getState().bookFormat).toBe(
      BookFormat.ebook,
    );
  });

  it('DefaultBookTagsCubit toggles and stringifies stored elements like Dart', () => {
    const storage = new MemoryStorage();
    storage.data.set(
      prefKey('DefaultBookTagsCubit'),
      JSON.stringify({ default_book_tags: ['a', 1, true] }),
    );
    const store = createDefaultBookTagsCubit({ storage, warn: quiet() });
    expect(store.getState().tags).toEqual(['a', '1', 'true']);
    store.getState().updateTag('a');
    store.getState().updateTag('z');
    expect(store.getState().tags).toEqual(['1', 'true', 'z']);
  });

  it('RatingTypeBloc: anything but "number" is the bar', () => {
    const storage = new MemoryStorage();
    storage.data.set(prefKey('RatingTypeBloc'), JSON.stringify({ rating_type: 'stars' }));
    expect(createRatingTypeBloc({ storage, warn: quiet() }).getState().ratingType).toBe(
      RatingType.bar,
    );
    storage.data.set(prefKey('RatingTypeBloc'), JSON.stringify({ rating_type: 'number' }));
    expect(createRatingTypeBloc({ storage, warn: quiet() }).getState().ratingType).toBe(
      RatingType.number,
    );
  });

  it('BooksTabIndexCubit is not persisted (Dart resets to 0)', () => {
    const store = createBooksTabIndexCubit();
    store.getState().setTabIndex(2);
    expect(createBooksTabIndexCubit().getState().index).toBe(0);
  });
});

describe('sort blocs (one per list, Dart store names)', () => {
  it('each list persists under its own key with Dart JSON; events transform the state', () => {
    const storage = new MemoryStorage();
    const read = createSortBloc(BookStatus.read, { storage, warn: quiet() });
    const forLater = createSortBloc(BookStatus.forLater, { storage, warn: quiet() });
    expect(read.getState().state.sortType).toBe(SortType.byFinishDate);
    expect(forLater.getState().state.sortType).toBe(SortType.byDateAdded);
    read.getState().changeSortType(SortType.byTitle);
    read.getState().toggleOrder();
    expect(storage.data.has(prefKey('SortFinishedBooksBloc'))).toBe(true);
    expect(storage.data.has(prefKey('SortForLaterBooksBloc'))).toBe(false);
    const again = createSortBloc(BookStatus.read, { storage, warn: quiet() }).getState().state;
    expect([again.sortType, again.isAsc]).toEqual([SortType.byTitle, true]);
  });
});
