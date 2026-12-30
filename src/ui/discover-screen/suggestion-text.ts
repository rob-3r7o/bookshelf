// The words of the Discover pages: shelves, genres, reasons, places in the chart. No Dart counterpart.
import { BookStatus } from '../../core/constants/enums/book-status';
import { formatDate } from '../../core/i18n/dates';
import { td, type DiscoverKey } from '../../core/i18n/discover';
import { t, type StringKey } from '../../core/i18n/en';
import type {
  ChartFacts,
  DataDates,
  DiscoverBook,
  DiscoverFilters,
  Reason,
  ShelfId,
} from '../../logic/discover/contract';
import { activeKinds, type ActiveFilter } from '../../logic/discover/filter-params';
import { WORLD, type ChartRegion } from '../../model/discover/countries';
import type { Genre } from '../../model/discover/genres';
import { DartDateTime } from '../../model/dart-date-time';

export const APPLE_BOOKS = 'Apple Books';
export const OPEN_LIBRARY = 'Open Library';

const GENRE_TEXT: Readonly<Record<Genre, DiscoverKey>> = {
  fantasy: 'bookshelf_discover_genre_fantasy',
  scifi: 'bookshelf_discover_genre_scifi',
  crime: 'bookshelf_discover_genre_crime',
  romance: 'bookshelf_discover_genre_romance',
  horror: 'bookshelf_discover_genre_horror',
  historical: 'bookshelf_discover_genre_historical',
  fiction: 'bookshelf_discover_genre_fiction',
  classics: 'bookshelf_discover_genre_classics',
  youngadult: 'bookshelf_discover_genre_youngadult',
  children: 'bookshelf_discover_genre_children',
  comics: 'bookshelf_discover_genre_comics',
  poetry: 'bookshelf_discover_genre_poetry',
  humour: 'bookshelf_discover_genre_humour',
  biography: 'bookshelf_discover_genre_biography',
  history: 'bookshelf_discover_genre_history',
  science: 'bookshelf_discover_genre_science',
  mind: 'bookshelf_discover_genre_mind',
  business: 'bookshelf_discover_genre_business',
  society: 'bookshelf_discover_genre_society',
  philosophy: 'bookshelf_discover_genre_philosophy',
  leisure: 'bookshelf_discover_genre_leisure',
};
export const genreName = (genre: Genre): string => td(GENRE_TEXT[genre]);

const SHELF_TEXT: Readonly<Record<ShelfId, DiscoverKey>> = {
  foryou: 'bookshelf_discover_shelf_foryou',
  series: 'bookshelf_discover_shelf_series',
  later: 'bookshelf_discover_shelf_later',
  authors: 'bookshelf_discover_shelf_authors',
  new: 'bookshelf_discover_shelf_new',
  climbing: 'bookshelf_discover_shelf_climbing',
  charts: 'bookshelf_discover_shelf_charts',
  trending: 'bookshelf_discover_shelf_trending',
  popular: 'bookshelf_discover_shelf_popular',
};
/** `isStart`: nobody's taste is known, so nothing on the page is said to be to it. */
export function shelfName(id: ShelfId, isStart = false): string {
  if (isStart && id === 'foryou') return td('bookshelf_discover_shelf_start');
  if (isStart && id === 'new') return td('bookshelf_discover_shelf_start_new');
  return td(SHELF_TEXT[id]);
}
export const isShelfId = (value: unknown): value is ShelfId =>
  typeof value === 'string' && Object.hasOwn(SHELF_TEXT, value);

const FROM_TEXT: Readonly<Partial<Record<ShelfId, DiscoverKey>>> = {
  foryou: 'bookshelf_discover_from_foryou',
  series: 'bookshelf_discover_from_series',
  later: 'bookshelf_discover_from_later',
  authors: 'bookshelf_discover_from_authors',
  new: 'bookshelf_discover_from_new',
  trending: 'bookshelf_discover_from_trending',
  popular: 'bookshelf_discover_from_popular',
};

/** All the world, or a country in the app's language; its two letters where the browser has no name for it. */
export function countryName(country: ChartRegion, language: string): string {
  if (country === WORLD) return td('bookshelf_discover_world');
  const code = country.toUpperCase();
  try {
    return new Intl.DisplayNames([language], { type: 'region' }).of(code) ?? code;
  } catch {
    return code;
  }
}

/** A day of the data files, `2026-12-25`, as the app writes dates. */
export const dayText = (day: string): string => formatDate(DartDateTime.parse(day));

export const isChart = (shelf: ShelfId | 'similar'): boolean =>
  shelf === 'charts' || shelf === 'climbing';

/** Where a shelf comes from; the parts are shown with a point between them. */
export function shelfSource(
  id: ShelfId,
  country: ChartRegion,
  dates: DataDates,
  language: string,
): string[] {
  const key = FROM_TEXT[id];
  const day = isChart(id) ? dates.charts : id === 'trending' ? dates.trending : null;
  return [
    ...(isChart(id) ? [APPLE_BOOKS, countryName(country, language)] : []),
    ...(key === undefined ? [] : [td(key)]),
    ...(day === null ? [] : [dayText(day)]),
  ];
}

/** `-380` is the year 380 before our era. */
export function yearText(year: number, language: string): string {
  if (year > 0) return String(year);
  const day = new Date(0);
  day.setUTCFullYear(year + 1); // the calendar of computers has a year 0
  return new Intl.DateTimeFormat(language, {
    year: 'numeric',
    era: 'short',
    timeZone: 'UTC',
    calendar: 'gregory',
    numberingSystem: 'latn',
  }).format(day);
}

/** "1969 · 304 pages · Science fiction": what is known of these. */
export const factsOf = (
  { year, pages, genres }: DiscoverBook,
  language: string,
  maxGenres = 2,
): string[] => [
  ...(year === null ? [] : [yearText(year, language)]),
  ...(pages === null ? [] : [`${pages} ${t('pages_lowercase')}`]),
  ...(genres.length === 0 || maxGenres === 0
    ? []
    : [genres.slice(0, maxGenres).map(genreName).join(', ')]),
];

/** "No. 2 · up 39": the place in the chart and where it was a week ago. */
export function placeText({ rank, was, days }: ChartFacts): string | null {
  if (rank === null) return null;
  if (was !== null && was > rank) return td('bookshelf_discover_rank_up', [rank, was - rank]);
  if (was !== null && was < rank) return td('bookshelf_discover_rank_down', [rank, rank - was]);
  // It was not there about a week ago: new, unless it is back after a while or nobody knows.
  if (was === null && days !== null && days <= 7) return td('bookshelf_discover_rank_new', [rank]);
  return td('bookshelf_discover_rank', [rank]);
}

/** "No. 2 in the Apple Books chart: Italy, December 25, 2026". */
export function chartPlaceText(
  { rank }: ChartFacts,
  country: ChartRegion,
  day: string | null,
  language: string,
): string | null {
  if (day === null) return null;
  const where = [countryName(country, language), dayText(day)];
  return rank === null
    ? td('bookshelf_discover_chart_only_genre', where)
    : td('bookshelf_discover_chart_place', [rank, ...where]);
}

/** Higher in the chart than a week ago. */
export const isRising = (shelf: ShelfId | 'similar', { chart }: DiscoverBook): boolean =>
  isChart(shelf) &&
  chart !== null &&
  chart.rank !== null &&
  chart.was !== null &&
  chart.was > chart.rank;

/** The one line that a small card has beside title and author. */
export function lineOf(shelf: ShelfId | 'similar', book: DiscoverBook, language: string): string {
  const facts = book.year === null ? [] : [yearText(book.year, language)];
  switch (shelf) {
    case 'climbing':
    case 'charts':
      return (book.chart && placeText(book.chart)) ?? facts[0] ?? '';
    case 'series':
      return book.series === null ? (facts[0] ?? '') : seriesPlace(book.series);
    case 'new':
      // Of a book that only the chart knows, there is the day of the e-book.
      return facts[0] ?? book.chart?.released?.slice(0, 4) ?? '';
    default:
      return facts[0] ?? '';
  }
}

export const seriesPlace = ({ name, number }: { name: string; number: number }): string =>
  td('bookshelf_discover_because_series', [number, name]);

const BECAUSE: Readonly<Record<Extract<Reason, { kind: 'because' }>['how'], DiscoverKey>> = {
  liked: 'bookshelf_discover_because_liked',
  read: 'bookshelf_discover_because_read',
  reading: 'bookshelf_discover_because_reading',
  later: 'bookshelf_discover_because_later',
};

/**
 * Why a book is suggested. `about` is the name in it, shown in bold and with its own direction: it
 * goes where `{}` stands.
 */
export function reasonOf(reason: Reason): { text: string; about: string | null } {
  switch (reason.kind) {
    case 'because':
      return { text: td(BECAUSE[reason.how]), about: reason.title };
    case 'author':
      return { text: td('bookshelf_discover_because_author'), about: reason.name };
    case 'genre':
      return { text: td('bookshelf_discover_because_genre'), about: genreName(reason.genre) };
    case 'series':
      return { text: td('bookshelf_discover_because_series', [reason.number]), about: reason.name };
    case 'popular':
      return { text: td('bookshelf_discover_because_popular'), about: null };
  }
}

const STATUS_TEXT: Readonly<Record<BookStatus, StringKey>> = {
  [BookStatus.read]: 'book_status_finished',
  [BookStatus.inProgress]: 'book_status_in_progress',
  [BookStatus.forLater]: 'book_status_for_later',
  [BookStatus.unfinished]: 'book_status_unfinished',
};
export const statusName = (status: BookStatus): string => t(STATUS_TEXT[status]);

const LENGTH_TEXT = {
  short: 'bookshelf_discover_length_short',
  medium: 'bookshelf_discover_length_medium',
  long: 'bookshelf_discover_length_long',
} as const;
const YEARS_TEXT = {
  new: 'bookshelf_discover_years_new',
  recent: 'bookshelf_discover_years_recent',
  modern: 'bookshelf_discover_years_modern',
  old: 'bookshelf_discover_years_old',
} as const;

export function filterName(filter: ActiveFilter): string {
  switch (filter.kind) {
    case 'genre':
      return genreName(filter.value);
    case 'length':
      return typeof filter.value === 'number'
        ? `${filter.value} ${t('pages_lowercase')}`
        : td(LENGTH_TEXT[filter.value]);
    case 'years':
      return typeof filter.value === 'number' ? String(filter.value) : td(YEARS_TEXT[filter.value]);
    case 'authors':
      return td('bookshelf_discover_new_authors');
  }
}

/** Why there is no book: what the page says, and what its live region says. */
export const nothingText = (filters: DiscoverFilters): string =>
  td(
    activeKinds(filters).length > 0 ? 'bookshelf_discover_none' : 'bookshelf_discover_shelf_empty',
  );
