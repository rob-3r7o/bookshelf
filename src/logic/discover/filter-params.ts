// The filters of Discover in the address of its pages (plans/phase-10.md contract 7):
// `?genre=fantasy,crime&length=short&years=new&authors=new`, or `length=320&years=1984`. An address may be old, cut off or typed
// by hand, so whatever is not understood is left out. No Dart counterpart.
import { GENRES, type Genre } from '../../model/discover/genres';
import type { DiscoverFilters, LengthFilter, YearsFilter } from './contract';

export const LENGTHS: readonly Exclude<LengthFilter, number>[] = ['short', 'medium', 'long'];
export const YEARS: readonly Exclude<YearsFilter, number>[] = ['new', 'recent', 'modern', 'old'];

/** Four digits at most, and not 0: an exact year, or an exact number of pages. */
export const exactNumber = (text: string): number | null =>
  /^\d{1,4}$/.test(text) && Number(text) > 0 ? Number(text) : null;
const firstNumber = (words: readonly string[]) =>
  words.map(exactNumber).find((number) => number !== null) ?? null;

export const NO_FILTERS: DiscoverFilters = {
  genres: [],
  length: null,
  years: null,
  newAuthors: false,
};

export function parseFilters(params: URLSearchParams): DiscoverFilters {
  const words = (name: string) =>
    params.getAll(name).flatMap((value) => value.toLowerCase().split(/[\s,]+/));
  const genres = new Set(words('genre'));
  const lengths = words('length');
  const years = words('years');
  return {
    genres: GENRES.filter((genre) => genres.has(genre)),
    length: LENGTHS.find((length) => lengths.includes(length)) ?? firstNumber(lengths),
    years: YEARS.find((year) => years.includes(year)) ?? firstNumber(years),
    newAuthors: words('authors').includes('new'),
  };
}

/** The opposite: `?genre=…`, or nothing without a filter. The same filters give the same text. */
export function filterSearch({ genres, length, years, newAuthors }: DiscoverFilters): string {
  // Written by hand: URLSearchParams would make "%2C" of the commas.
  const parts = [
    genres.length > 0 ? `genre=${GENRES.filter((genre) => genres.includes(genre)).join()}` : '',
    length === null ? '' : `length=${length}`,
    years === null ? '' : `years=${years}`,
    newAuthors ? 'authors=new' : '',
  ].filter((part) => part !== '');
  return parts.length === 0 ? '' : `?${parts.join('&')}`;
}

/** One thing that is filtered by; every genre counts by itself. */
export type ActiveFilter =
  | { kind: 'genre'; value: Genre }
  | { kind: 'length'; value: LengthFilter }
  | { kind: 'years'; value: YearsFilter }
  | { kind: 'authors' };

export function activeFilters({
  genres,
  length,
  years,
  newAuthors,
}: DiscoverFilters): ActiveFilter[] {
  return [
    ...genres.map((value) => ({ kind: 'genre', value }) as const),
    ...(length === null ? [] : [{ kind: 'length', value: length } as const]),
    ...(years === null ? [] : [{ kind: 'years', value: years } as const]),
    ...(newAuthors ? [{ kind: 'authors' } as const] : []),
  ];
}

export function withoutFilter(filters: DiscoverFilters, active: ActiveFilter): DiscoverFilters {
  switch (active.kind) {
    case 'genre':
      return { ...filters, genres: filters.genres.filter((genre) => genre !== active.value) };
    case 'length':
      return { ...filters, length: null };
    case 'years':
      return { ...filters, years: null };
    case 'authors':
      return { ...filters, newAuthors: false };
  }
}

export type FilterKind = ActiveFilter['kind'];

/** Without all filters of a kind: taking away one genre of several would only leave fewer books. */
export const withoutKind = (filters: DiscoverFilters, kind: FilterKind): DiscoverFilters => ({
  genres: kind === 'genre' ? [] : filters.genres,
  length: kind === 'length' ? null : filters.length,
  years: kind === 'years' ? null : filters.years,
  newAuthors: kind === 'authors' ? false : filters.newAuthors,
});

export const activeKinds = (filters: DiscoverFilters): FilterKind[] => [
  ...new Set(activeFilters(filters).map(({ kind }) => kind)),
];
