import { describe, expect, it } from 'vitest';
import {
  collectionRows,
  placeInRow,
  survivor,
  type CollectionSection,
} from '../../src/ui/books-screen/collection-rows';
import { makeBooks } from './helpers/books';

const books = makeBooks(7);
const section = (key: string, from: number, to: number): CollectionSection => ({
  key,
  title: key,
  books: books.slice(from, to),
});
const NONE = new Set<string>();
const keys = (rows: ReturnType<typeof collectionRows>) =>
  rows.starts
    .slice(0, -1)
    .map((start, row) => rows.places.slice(start, rows.starts[row + 1]).map(({ key }) => key));

describe('rows of a collection', () => {
  it('without sections: so many cards a row', () => {
    const rows = collectionRows(books, undefined, NONE, 3);
    expect(keys(rows)).toEqual([['1', '2', '3'], ['4', '5', '6'], ['7']]);
    expect(rows.places.map(({ row }) => row)).toEqual([0, 0, 0, 1, 1, 1, 2]);
    expect(keys(collectionRows([], undefined, NONE, 3))).toEqual([]);
  });

  it('with sections: each begins a row, a closed one is its heading, a book has several places', () => {
    const sections = [section('a', 0, 4), section('b', 1, 3), section('', 6, 7)];
    const rows = collectionRows(books, sections, new Set(['b']), 3);
    expect(keys(rows)).toEqual([
      ['["a"]'],
      ['["a",1]', '["a",2]', '["a",3]'],
      ['["a",4]'],
      ['["b"]'],
      ['[""]'],
      ['["",7]'],
    ]);
    expect(rows.indexOf.size).toBe(rows.places.length);
  });

  it('when a place goes, the nearest one in its section takes over, then others', () => {
    const [a, b, c] = [section('a', 0, 2), section('b', 0, 3), section('c', 3, 4)];
    const { places, indexOf } = collectionRows(books, [a, b, c], NONE, 1);
    const from = (key: string, ...left: Parameters<typeof collectionRows>) =>
      survivor({ places, index: indexOf.get(key)! }, collectionRows(...left));
    // Book 1 is deleted: it was in two sections.
    const gone = [a, b, c].map((s) => ({ ...s, books: s.books.filter(({ id }) => id !== 1) }));
    expect(from('["b",1]', books, gone, NONE, 1)).toBe('["b",2]');
    expect(from('["b",3]', books, [a, section('b', 0, 2), c], NONE, 1)).toBe('["b",2]');
    expect(from('["b",1]', books, [a, b, c], new Set(['b']), 1)).toBe('["b"]');
    expect(from('["b",1]', books, [a, c], NONE, 1)).toBe('["c"]');
    expect(from('["c",4]', books, [a], NONE, 1)).toBe('["a",2]');
    expect(from('["b",1]', books, [a, b, c], NONE, 1)).toBe('["b",1]');
    // Another search: nothing to go on from.
    expect(from('["b",1]', books.slice(5), undefined, NONE, 1)).toBeNull();
  });

  it('up and down stay in the column where they can, and end at the ends', () => {
    const rows = collectionRows(books, undefined, NONE, 3);
    expect(placeInRow(rows, 1, 1)).toBe(4);
    expect(placeInRow(rows, 4, 1)).toBe(6);
    expect(placeInRow(rows, 6, 1)).toBe(6);
    expect(placeInRow(rows, 5, -1)).toBe(2);
    expect(placeInRow(rows, 2, -1)).toBe(0);
    expect(placeInRow(rows, 0, 5)).toBe(6);
    const grouped = collectionRows(books, [section('a', 0, 2), section('b', 0, 2)], NONE, 3);
    expect(placeInRow(grouped, 2, 1)).toBe(3); // from a card to the next heading
    expect(placeInRow(grouped, 3, -1)).toBe(1);
  });
});
