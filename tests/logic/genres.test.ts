import { describe, expect, it } from 'vitest';
import { BookStatus } from '../../src/core/constants/enums/book-status';
import { genresOfBooks, groupByGenre } from '../../src/logic/genres';
import { activeFilterCount } from '../../src/logic/sort/active-filters';
import { applySortAndFilter } from '../../src/logic/sort/apply-sort-and-filter';
import { defaultSortState, NO_GENRE, type SortState } from '../../src/logic/sort/sort-state';
import type { BookGenre } from '../../src/model/book-genre';
import { makeBook } from '../ui/helpers/books';

const book = (id: number, ...genres: BookGenre[]) => makeBook(id, { genres });
const books = [
  book(1, 'g:fantasy', 'c:Epic'),
  book(2),
  book(3, 'c:epic'),
  book(4, 'g:fantasy', 'g:horror'),
];
const shape = (...args: Parameters<typeof groupByGenre>) =>
  Object.fromEntries(groupByGenre(...args).map((g) => [g.genre, g.books.map((b) => b.id)]));

describe('books by genre', () => {
  it('are under each of their genres, once, in the order of the list', () => {
    const all = { 'g:fantasy': [1, 4], 'c:Epic': [1, 3], 'g:horror': [4], '': [2] };
    expect(shape(books)).toEqual(all);
    expect(shape([...books].reverse())).toEqual({
      'g:fantasy': [4, 1],
      'c:Epic': [3, 1],
      'g:horror': [4],
      '': [2],
    });
    // Two spellings that two devices brought together.
    expect(shape([book(5, 'c:Epic', 'c:epic')])).toEqual({ 'c:Epic': [5] });
  });

  it('with a filter only under the chosen ones', () => {
    expect(shape(books, ['c:EPIC'])).toEqual({ 'c:Epic': [1, 3] });
    expect(shape(books, ['g:horror', NO_GENRE])).toEqual({ 'g:horror': [4], '': [2] });
  });

  it('every genre of the library is there in one spelling', () => {
    expect(genresOfBooks(books)).toEqual(['c:Epic', 'g:fantasy', 'g:horror']);
  });
});

describe('the filter', () => {
  const filtered = (genres: SortState['genres'], more: Partial<SortState> = {}) =>
    applySortAndFilter(
      books,
      { ...defaultSortState(BookStatus.read), genres, ...more },
      BookStatus.read,
    )
      .map((b) => b.id)
      .sort();

  it('shows books of any of the genres, "No genre" being one of them', () => {
    expect(filtered([])).toEqual([1, 2, 3, 4]);
    expect(filtered(['g:horror'])).toEqual([4]);
    expect(filtered(['g:horror', 'c:EPIC'])).toEqual([1, 3, 4]);
    expect(filtered([NO_GENRE])).toEqual([2]);
    expect(filtered([NO_GENRE, 'g:fantasy'])).toEqual([1, 2, 4]);
    expect(filtered(['g:poetry'])).toEqual([]);
    expect(filtered(['g:fantasy'], { onlyFavourite: true })).toEqual([]);
  });

  it('counts as one, sections as none', () => {
    const state = { ...defaultSortState(BookStatus.read), groupByGenre: true };
    expect(activeFilterCount(state, BookStatus.read)).toBe(0);
    expect(activeFilterCount({ ...state, genres: ['g:horror', NO_GENRE] }, BookStatus.read)).toBe(
      1,
    );
  });
});
