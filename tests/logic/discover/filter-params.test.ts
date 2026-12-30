import { describe, expect, it } from 'vitest';
import type { DiscoverFilters } from '../../../src/logic/discover/contract';
import { fitsLength, fitsYears } from '../../../src/logic/discover/engine/filters';
import {
  activeFilters,
  activeKinds,
  filterSearch,
  NO_FILTERS,
  parseFilters,
  withoutFilter,
  withoutKind,
} from '../../../src/logic/discover/filter-params';

const read = (search: string) => parseFilters(new URLSearchParams(search));
const ALL: DiscoverFilters = {
  genres: ['fantasy', 'crime'],
  length: 'short',
  years: 'new',
  newAuthors: true,
};

describe('the filters of Discover in the address', () => {
  it('go there and back', () => {
    const search = '?genre=fantasy,crime&length=short&years=new&authors=new';
    expect(filterSearch(ALL)).toBe(search);
    expect(read(search)).toEqual(ALL);
    expect(filterSearch(NO_FILTERS)).toBe('');
    expect(read('')).toEqual(NO_FILTERS);
    for (const length of ['short', 'medium', 'long'] as const)
      expect(read(filterSearch({ ...NO_FILTERS, length }))).toEqual({ ...NO_FILTERS, length });
    for (const years of ['new', 'recent', 'modern', 'old'] as const)
      expect(read(filterSearch({ ...NO_FILTERS, years }))).toEqual({ ...NO_FILTERS, years });
  });

  it('can be an exact year and an exact length', () => {
    const exact = { ...NO_FILTERS, length: 320, years: 1984 };
    expect(filterSearch(exact)).toBe('?length=320&years=1984');
    expect(activeKinds(exact)).toEqual(['length', 'years']);
  });

  it('are the same text in whatever order they were chosen', () => {
    expect(filterSearch({ ...ALL, genres: ['crime', 'fantasy'] })).toBe(filterSearch(ALL));
    expect(read('authors=new&genre=crime,fantasy&years=new&length=short')).toEqual(ALL);
  });

  it.each([
    ['genre=', NO_FILTERS],
    ['genre=cooking&length=tiny&years=soon&authors=all', NO_FILTERS],
    ['length=0&years=20201', NO_FILTERS],
    ['length=-3&years=1e3', NO_FILTERS],
    ['length=320&years=1984', { ...NO_FILTERS, length: 320, years: 1984 }],
    ['genre=crime,cooking,,crime', { ...NO_FILTERS, genres: ['crime'] }],
    ['genre=CRIME%2C%20Fantasy', { ...NO_FILTERS, genres: ['fantasy', 'crime'] }],
    ['genre=crime&genre=fantasy', { ...NO_FILTERS, genres: ['fantasy', 'crime'] }],
    ['genre=__proto__,toString', NO_FILTERS],
    ['length=long&length=nonsense', { ...NO_FILTERS, length: 'long' }],
    ['q=dune&utm_source=x', NO_FILTERS],
  ])('forgive nonsense: %s', (search, filters) => expect(read(search)).toEqual(filters));

  it('can be taken away one by one', () => {
    const one = activeFilters(ALL);
    expect(one).toEqual([
      { kind: 'genre', value: 'fantasy' },
      { kind: 'genre', value: 'crime' },
      { kind: 'length', value: 'short' },
      { kind: 'years', value: 'new' },
      { kind: 'authors' },
    ]);
    expect(withoutFilter(ALL, one[0]!)).toEqual({ ...ALL, genres: ['crime'] });
    expect(one.reduce(withoutFilter, ALL)).toEqual(NO_FILTERS);
  });

  it('and by kind, all genres at once', () => {
    expect(activeKinds(ALL)).toEqual(['genre', 'length', 'years', 'authors']);
    expect(activeKinds(NO_FILTERS)).toEqual([]);
    expect(withoutKind(ALL, 'genre')).toEqual({ ...ALL, genres: [] });
    expect(withoutKind(ALL, 'length')).toEqual({ ...ALL, length: null });
    expect(withoutKind(ALL, 'years')).toEqual({ ...ALL, years: null });
    expect(withoutKind(ALL, 'authors')).toEqual({ ...ALL, newAuthors: false });
  });
});

describe('an exact filter', () => {
  it('lets only that year and that length pass, and nothing whose own is not known', () => {
    expect([1983, 1984, 0].map((year) => fitsYears(1984, year, '2026-12-30'))).toEqual([
      false,
      true,
      false,
    ]);
    expect([319, 320, 0].map((pages) => fitsLength(320, pages))).toEqual([false, true, false]);
  });
});
