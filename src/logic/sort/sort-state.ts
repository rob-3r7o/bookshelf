// Port of lib/logic/bloc/sort_bloc/sort_state.dart, sort_event.dart and the initial states of the
// four sort_*_books_bloc.dart files. State only: the Zustand stores live in P2-2.
import { BookFormat } from '../../core/constants/enums/book-format';
import { BookStatus } from '../../core/constants/enums/book-status';
import { SortType } from '../../core/constants/enums/sort-type';
import { isGenre, type BookGenre } from '../../model/book-genre';
import { sortOptionsFor } from './sort-options';

/** The four lists, keyed by the status of the books they show (Dart `BookStatus`). */
export type ListKind = BookStatus;

/** Separator of `years`, `tags` (and of `Book.tags`). */
export const SELECTION_SEPARATOR = '|||||';

/** Among the chosen genres: books that have none. */
export const NO_GENRE = '';

export interface SortState {
  sortType: SortType;
  /** `isAsc`; the JSON key is `sort_order`. */
  isAsc: boolean;
  onlyFavourite: boolean;
  /** Selected finish years joined by `|||||`; null = no filter (never ''). */
  years: string | null;
  /** Selected tags joined by `|||||`; null = no filter (never ''). */
  tags: string | null;
  filterTagsAsAnd: boolean;
  bookType: BookFormat | null;
  filterOutTags: boolean;
  ignoreArticles: boolean;
  /** Bookshelf only: books of any of these; `NO_GENRE` for those without one. Empty = no filter. */
  genres: readonly (BookGenre | typeof NO_GENRE)[];
  /** Bookshelf only: the list in sections, one for each genre. */
  groupByGenre: boolean;
}

/** `sort_*_books_bloc.dart:10`: the sort type each list starts with; all descending. */
export const DEFAULT_SORT_TYPES: Readonly<Record<ListKind, SortType>> = {
  [BookStatus.read]: SortType.byFinishDate,
  [BookStatus.inProgress]: SortType.byStartDate,
  [BookStatus.forLater]: SortType.byDateAdded,
  [BookStatus.unfinished]: SortType.byDateModified,
};

export function defaultSortState(listKind: ListKind): SortState {
  return {
    sortType: DEFAULT_SORT_TYPES[listKind],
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
  };
}

/** JSON of `SortState.toJson`, same keys and key order. `sort_type` is the enum INDEX. */
export interface SortStateJSON {
  sort_type: number;
  sort_order: boolean;
  only_favourite: boolean;
  years: string | null;
  tags: string | null;
  filter_tags_as_and: boolean;
  filter_book_type: string | null;
  filter_out_tags: boolean;
  ignore_articles: boolean;
  /** Only when used, so that what is kept stays as Openreads has it. */
  bs_genres?: string[];
  bs_group_by_genre?: true;
}

const FORMAT_NAMES: Readonly<Record<BookFormat, string>> = {
  [BookFormat.paperback]: 'paperback',
  [BookFormat.hardcover]: 'hardcover',
  [BookFormat.ebook]: 'ebook',
  [BookFormat.audiobook]: 'audiobook',
};

export function sortStateToJson(state: SortState): SortStateJSON {
  return {
    sort_type: state.sortType,
    sort_order: state.isAsc,
    only_favourite: state.onlyFavourite,
    years: state.years,
    tags: state.tags,
    filter_tags_as_and: state.filterTagsAsAnd,
    filter_book_type: state.bookType === null ? null : FORMAT_NAMES[state.bookType],
    filter_out_tags: state.filterOutTags,
    ignore_articles: state.ignoreArticles,
    ...(state.genres.length > 0 && { bs_genres: [...state.genres] }),
    ...(state.groupByGenre && { bs_group_by_genre: true }),
  };
}

/**
 * `SortState.fromJson` + hydrated_bloc: Dart's `fromJson` throws on a missing/mistyped required
 * key or an unknown `filter_book_type` name, and hydrated_bloc then keeps the initial state. Here:
 * anything invalid gives `defaultSortState(listKind)`.
 *
 * Kept from Dart: `sort_type >= 10` loads as byTitle (`sort_state.dart:66`); a missing `years`,
 * `tags`, `filter_book_type` is null; a missing `ignore_articles` is false (`:64`).
 *
 * Deviations (documented): a negative or non-integer `sort_type` is invalid (Dart's
 * `values[-1]` would throw too, so this matches); a `sort_type` the list does not offer (e.g.
 * byRating on a for-later list) falls back to that list's default sort type, because the
 * Dart dropdown would assert on it; `years`/`tags` stored as '' load as null (Dart's UI never
 * writes ''; the invariant is "empty selection = null").
 */
function parseSortState(json: unknown, listKind: ListKind, strict: boolean): SortState | null {
  const fallback = defaultSortState(listKind);
  if (typeof json !== 'object' || json === null || Array.isArray(json)) return null;
  const j = json as Record<string, unknown>;

  const sortTypeRaw = j.sort_type;
  if (typeof sortTypeRaw !== 'number' || !Number.isInteger(sortTypeRaw) || sortTypeRaw < 0) {
    return null;
  }
  const bool = (key: string): boolean | undefined =>
    typeof j[key] === 'boolean' ? j[key] : undefined;
  const isAsc = bool('sort_order');
  const onlyFavourite = bool('only_favourite');
  const filterTagsAsAnd = bool('filter_tags_as_and');
  const filterOutTags = bool('filter_out_tags');
  if (
    isAsc === undefined ||
    onlyFavourite === undefined ||
    filterTagsAsAnd === undefined ||
    filterOutTags === undefined
  ) {
    return null;
  }

  const strOrNull = (key: string): string | null | undefined =>
    j[key] === undefined || j[key] === null
      ? null
      : typeof j[key] === 'string'
        ? j[key]
        : undefined;
  const years = strOrNull('years');
  const tags = strOrNull('tags');
  const formatName = strOrNull('filter_book_type');
  if (years === undefined || tags === undefined || formatName === undefined) return null;

  let bookType: BookFormat | null = null;
  if (formatName !== null) {
    const hit = Object.entries(FORMAT_NAMES).find(([, name]) => name === formatName);
    if (!hit) return null; // Dart: BookFormat.values.byName throws
    bookType = Number(hit[0]) as BookFormat;
  }

  let ignoreArticles = false;
  if (j.ignore_articles !== undefined && j.ignore_articles !== null) {
    if (typeof j.ignore_articles !== 'boolean') return null;
    ignoreArticles = j.ignore_articles;
  }

  // Lenient (Dart): an index >= 10 loads as byTitle; a type the list doesn't offer gets the list
  // default. Strict (Bookshelf persistence, contract 5): both are rejected.
  if (strict && (sortTypeRaw > 9 || !sortOptionsFor(listKind).includes(sortTypeRaw as SortType))) {
    return null;
  }
  let sortType: SortType = sortTypeRaw < 10 ? (sortTypeRaw as SortType) : SortType.byTitle;
  if (!sortOptionsFor(listKind).includes(sortType)) sortType = fallback.sortType;

  return {
    sortType,
    isAsc,
    onlyFavourite,
    years: years === '' ? null : years,
    tags: tags === '' ? null : tags,
    filterTagsAsAnd,
    bookType,
    filterOutTags,
    ignoreArticles,
    // What is damaged of these costs nothing but itself.
    genres: Array.isArray(j.bs_genres)
      ? j.bs_genres.filter((genre) => genre === NO_GENRE || isGenre(genre))
      : [],
    groupByGenre: j.bs_group_by_genre === true,
  };
}

export function sortStateFromJson(json: unknown, listKind: ListKind): SortState {
  return parseSortState(json, listKind, false) ?? defaultSortState(listKind);
}

/** Like `sortStateFromJson`, but null for anything not valid (unknown enum values included). */
export function sortStateFromJsonStrict(json: unknown, listKind: ListKind): SortState | null {
  return parseSortState(json, listKind, true);
}

// --- Transitions: one function per SortEvent (sort_event.dart, sort_*_books_bloc.dart:14-60).
// Pure; they return a new state.

export const changeSortType = (s: SortState, sortType: SortType): SortState => ({ ...s, sortType });

export const toggleOrder = (s: SortState): SortState => ({ ...s, isAsc: !s.isAsc });

export const changeOnlyFavourite = (s: SortState, onlyFavourite: boolean): SortState => ({
  ...s,
  onlyFavourite,
});

export const changeIgnoreArticles = (s: SortState, ignoreArticles: boolean): SortState => ({
  ...s,
  ignoreArticles,
});

export const changeBookType = (s: SortState, bookType: BookFormat | null): SortState => ({
  ...s,
  bookType,
});

export const changeGenres = (s: SortState, genres: SortState['genres']): SortState => ({
  ...s,
  genres,
});

export const changeGroupByGenre = (s: SortState, groupByGenre: boolean): SortState => ({
  ...s,
  groupByGenre,
});

/** The order and the sections stay, and how several tags count. */
export const clearFilters = (s: SortState): SortState => ({
  ...s,
  onlyFavourite: false,
  years: null,
  tags: null,
  bookType: null,
  genres: [],
});

/** `null` (or '') resets the filter. */
export const changeYears = (s: SortState, years: string | null): SortState => ({
  ...s,
  years: years === '' ? null : years,
});

/** `null` (or '') resets the filter. */
export const changeTags = (s: SortState, tags: string | null): SortState => ({
  ...s,
  tags: tags === '' ? null : tags,
});

/** AND and exclude are mutually exclusive: setting AND (either value) clears exclude. */
export const changeFilterTagsAsAnd = (s: SortState, filterTagsAsAnd: boolean): SortState => ({
  ...s,
  filterTagsAsAnd,
  filterOutTags: false,
});

/** Setting exclude (either value) clears AND. */
export const changeFilterOutTags = (s: SortState, filterOutTags: boolean): SortState => ({
  ...s,
  filterOutTags,
  filterTagsAsAnd: false,
});
