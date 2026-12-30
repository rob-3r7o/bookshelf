// SortState defaults, JSON (Dart keys) and "validate else defaults"; sort options per list.
import { describe, expect, it } from 'vitest';
import { BookFormat } from '../../../src/core/constants/enums/book-format';
import { BookStatus } from '../../../src/core/constants/enums/book-status';
import { SortType } from '../../../src/core/constants/enums/sort-type';
import { sortOptionsFor } from '../../../src/logic/sort/sort-options';
import {
  changeBookType,
  changeFilterOutTags,
  changeFilterTagsAsAnd,
  changeIgnoreArticles,
  changeOnlyFavourite,
  changeSortType,
  changeTags,
  changeYears,
  clearFilters,
  NO_GENRE,
  defaultSortState,
  sortStateFromJson,
  sortStateFromJsonStrict,
  sortStateToJson,
  toggleOrder,
  type SortState,
} from '../../../src/logic/sort/sort-state';

const LISTS = [
  BookStatus.read,
  BookStatus.inProgress,
  BookStatus.forLater,
  BookStatus.unfinished,
] as const;

describe('defaults (sort_*_books_bloc.dart:10)', () => {
  it.each([
    [BookStatus.read, SortType.byFinishDate],
    [BookStatus.inProgress, SortType.byStartDate],
    [BookStatus.forLater, SortType.byDateAdded],
    [BookStatus.unfinished, SortType.byDateModified],
  ] as const)('list %i starts descending by sort type %i with no filters', (list, sortType) => {
    expect(defaultSortState(list)).toEqual({
      sortType,
      isAsc: false,
      onlyFavourite: false,
      years: null,
      tags: null,
      filterTagsAsAnd: false,
      bookType: null,
      filterOutTags: false,
      ignoreArticles: false,
      genres: [],
      groupByGenre: false,
    });
  });

  it('each default is one of its own list options', () => {
    for (const list of LISTS) {
      expect(sortOptionsFor(list)).toContain(defaultSortState(list).sortType);
    }
  });

  it('returns a fresh object each time', () => {
    expect(defaultSortState(BookStatus.read)).not.toBe(defaultSortState(BookStatus.read));
  });
});

describe('JSON (sort_state.dart toJson/fromJson)', () => {
  const full: SortState = {
    sortType: SortType.byPages,
    isAsc: true,
    onlyFavourite: true,
    years: '2024|||||2023',
    tags: 'a|||||b',
    filterTagsAsAnd: true,
    bookType: BookFormat.audiobook,
    filterOutTags: false,
    ignoreArticles: true,
    genres: [],
    groupByGenre: false,
  };

  it('uses the Dart keys, in Dart order, with the sort type as an index and the format by name', () => {
    const json = sortStateToJson(full);
    expect(Object.keys(json)).toEqual([
      'sort_type',
      'sort_order',
      'only_favourite',
      'years',
      'tags',
      'filter_tags_as_and',
      'filter_book_type',
      'filter_out_tags',
      'ignore_articles',
    ]);
    expect(json).toEqual({
      sort_type: 3,
      sort_order: true,
      only_favourite: true,
      years: '2024|||||2023',
      tags: 'a|||||b',
      filter_tags_as_and: true,
      filter_book_type: 'audiobook',
      filter_out_tags: false,
      ignore_articles: true,
    });
  });

  it('keeps genres and sections under names of our own, only when used, damaged ones left out', () => {
    const state: SortState = { ...full, genres: ['g:fantasy', NO_GENRE], groupByGenre: true };
    const json = sortStateToJson(state);
    expect(json).toMatchObject({ bs_genres: ['g:fantasy', ''], bs_group_by_genre: true });
    expect(sortStateFromJsonStrict(json, BookStatus.read)).toEqual(state);
    const damaged = { ...json, bs_genres: ['g:fantasy', 'x', 3], bs_group_by_genre: 'yes' };
    expect(sortStateFromJsonStrict(damaged, BookStatus.read)).toEqual({
      ...full,
      genres: ['g:fantasy'],
    });
    expect(clearFilters(state)).toMatchObject({ genres: [], tags: null, groupByGenre: true });
  });

  it('round-trips every list default and a full state through real JSON text', () => {
    for (const list of LISTS) {
      const d = defaultSortState(list);
      expect(sortStateFromJson(JSON.parse(JSON.stringify(sortStateToJson(d))), list)).toEqual(d);
    }
    expect(
      sortStateFromJson(JSON.parse(JSON.stringify(sortStateToJson(full))), BookStatus.read),
    ).toEqual(full);
  });

  it.each([
    ['paperback', BookFormat.paperback],
    ['hardcover', BookFormat.hardcover],
    ['ebook', BookFormat.ebook],
    ['audiobook', BookFormat.audiobook],
  ] as const)('filter_book_type %s', (name, format) => {
    const json = { ...sortStateToJson(defaultSortState(BookStatus.read)), filter_book_type: name };
    expect(sortStateFromJson(json, BookStatus.read).bookType).toBe(format);
  });

  const valid = (): Record<string, unknown> => ({
    ...sortStateToJson(defaultSortState(BookStatus.read)),
    sort_type: SortType.byTitle,
    sort_order: true,
  });

  it('a missing ignore_articles loads as false (old states); null too', () => {
    const j = valid();
    delete j.ignore_articles;
    expect(sortStateFromJson(j, BookStatus.read).ignoreArticles).toBe(false);
    expect(
      sortStateFromJson({ ...valid(), ignore_articles: null }, BookStatus.read).ignoreArticles,
    ).toBe(false);
  });

  it('missing years, tags and filter_book_type are null', () => {
    const j = valid();
    delete j.years;
    delete j.tags;
    delete j.filter_book_type;
    const s = sortStateFromJson(j, BookStatus.read);
    expect([s.years, s.tags, s.bookType]).toEqual([null, null, null]);
  });

  it('sort_type beyond the enum loads as byTitle, like Dart (not as the list default)', () => {
    expect(sortStateFromJson({ ...valid(), sort_type: 10 }, BookStatus.read).sortType).toBe(
      SortType.byTitle,
    );
    expect(sortStateFromJson({ ...valid(), sort_type: 4000 }, BookStatus.forLater).sortType).toBe(
      SortType.byTitle,
    );
  });

  it('a sort type the list does not offer falls back to the list default (dropdown would assert)', () => {
    // byRating (2) exists only for the read list; byFinishDate (5) only for the read list
    expect(sortStateFromJson({ ...valid(), sort_type: 2 }, BookStatus.forLater).sortType).toBe(
      SortType.byDateAdded,
    );
    expect(sortStateFromJson({ ...valid(), sort_type: 5 }, BookStatus.inProgress).sortType).toBe(
      SortType.byStartDate,
    );
    expect(sortStateFromJson({ ...valid(), sort_type: 4 }, BookStatus.forLater).sortType).toBe(
      SortType.byDateAdded,
    );
    expect(sortStateFromJson({ ...valid(), sort_type: 2 }, BookStatus.read).sortType).toBe(
      SortType.byRating,
    );
  });

  it('empty-string years/tags load as null (empty selection is null)', () => {
    const s = sortStateFromJson({ ...valid(), years: '', tags: '' }, BookStatus.read);
    expect([s.years, s.tags]).toEqual([null, null]);
  });

  it.each([
    ['null', null],
    ['a string', '{"sort_type":0}'],
    ['an array', []],
    ['a number', 3],
    ['empty object', {}],
    [
      'sort_type missing',
      (() => {
        const j = valid();
        delete j.sort_type;
        return j;
      })(),
    ],
    ['sort_type a string', { ...valid(), sort_type: '3' }],
    ['sort_type fractional', { ...valid(), sort_type: 1.5 }],
    ['sort_type negative', { ...valid(), sort_type: -1 }],
    [
      'sort_order missing',
      (() => {
        const j = valid();
        delete j.sort_order;
        return j;
      })(),
    ],
    ['sort_order a number', { ...valid(), sort_order: 1 }],
    ['only_favourite a string', { ...valid(), only_favourite: 'false' }],
    [
      'filter_tags_as_and missing',
      (() => {
        const j = valid();
        delete j.filter_tags_as_and;
        return j;
      })(),
    ],
    ['filter_out_tags null', { ...valid(), filter_out_tags: null }],
    ['years a number', { ...valid(), years: 2024 }],
    ['tags an array', { ...valid(), tags: ['a'] }],
    ['unknown format name', { ...valid(), filter_book_type: 'scroll' }],
    ['format a number', { ...valid(), filter_book_type: 1 }],
    ['ignore_articles a string', { ...valid(), ignore_articles: 'yes' }],
  ])('malformed (%s) gives the list defaults', (_name, bad) => {
    for (const list of LISTS) {
      expect(sortStateFromJson(bad, list)).toEqual(defaultSortState(list));
    }
  });

  it('extra unknown keys are ignored', () => {
    expect(sortStateFromJson({ ...valid(), future_key: 1 }, BookStatus.read)).toEqual(
      sortStateFromJson(valid(), BookStatus.read),
    );
  });
});

describe('transitions (sort_event.dart, sort_*_books_bloc.dart:14-60)', () => {
  const base = defaultSortState(BookStatus.read);

  it('are pure: the old state is untouched', () => {
    const copy = { ...base };
    changeSortType(base, SortType.byTitle);
    toggleOrder(base);
    expect(base).toEqual(copy);
  });

  it('simple setters', () => {
    expect(changeSortType(base, SortType.byRating).sortType).toBe(SortType.byRating);
    expect(toggleOrder(base).isAsc).toBe(true);
    expect(toggleOrder(toggleOrder(base)).isAsc).toBe(false);
    expect(changeOnlyFavourite(base, true).onlyFavourite).toBe(true);
    expect(changeIgnoreArticles(base, true).ignoreArticles).toBe(true);
    expect(changeBookType(base, BookFormat.ebook).bookType).toBe(BookFormat.ebook);
    expect(changeBookType(changeBookType(base, BookFormat.ebook), null).bookType).toBeNull();
  });

  it('years and tags: null (or empty) resets', () => {
    expect(changeYears(base, '2020').years).toBe('2020');
    expect(changeYears(changeYears(base, '2020'), null).years).toBeNull();
    expect(changeTags(base, 'x').tags).toBe('x');
    expect(changeTags(changeTags(base, 'x'), '').tags).toBeNull();
  });

  it('AND and exclude are mutually exclusive, in either order and for either value', () => {
    const and = changeFilterTagsAsAnd(base, true);
    expect([and.filterTagsAsAnd, and.filterOutTags]).toEqual([true, false]);
    const out = changeFilterOutTags(and, true);
    expect([out.filterTagsAsAnd, out.filterOutTags]).toEqual([false, true]);
    const and2 = changeFilterTagsAsAnd(out, true);
    expect([and2.filterTagsAsAnd, and2.filterOutTags]).toEqual([true, false]);
    // turning one off also clears the other (Dart sets the other flag to false unconditionally)
    const off = changeFilterOutTags(and2, false);
    expect([off.filterTagsAsAnd, off.filterOutTags]).toEqual([false, false]);
  });
});

describe('sort options per list (sort_bottom_sheet.dart:30-78)', () => {
  const T = SortType;
  it('read offers all ten, in Dart order', () => {
    expect(sortOptionsFor(BookStatus.read)).toEqual([
      T.byTitle,
      T.byAuthor,
      T.byRating,
      T.byPages,
      T.byStartDate,
      T.byFinishDate,
      T.byPublisher,
      T.byPublicationYear,
      T.byDateAdded,
      T.byDateModified,
    ]);
  });
  it('in progress: no rating, no finish date', () => {
    expect(sortOptionsFor(BookStatus.inProgress)).toEqual([
      T.byTitle,
      T.byAuthor,
      T.byPages,
      T.byStartDate,
      T.byPublisher,
      T.byPublicationYear,
      T.byDateAdded,
      T.byDateModified,
    ]);
  });
  it('for later: also no start date', () => {
    expect(sortOptionsFor(BookStatus.forLater)).toEqual([
      T.byTitle,
      T.byAuthor,
      T.byPages,
      T.byPublisher,
      T.byPublicationYear,
      T.byDateAdded,
      T.byDateModified,
    ]);
  });
  it('unfinished: same as in progress', () => {
    expect(sortOptionsFor(BookStatus.unfinished)).toEqual(sortOptionsFor(BookStatus.inProgress));
  });
});
