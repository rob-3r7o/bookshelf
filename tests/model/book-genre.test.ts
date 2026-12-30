import { describe, expect, it } from 'vitest';
import {
  genreKey,
  genresFromCell,
  genresToString,
  hasDamagedGenres,
  listedOf,
  parseGenres,
  sortedGenres,
  typedGenre,
} from '../../src/model/book-genre';
import { Book } from '../../src/model/book';
import { genreFromText } from '../../src/logic/genre-lookup';
import { book } from '../core/merge/books';

describe('genres of a book', () => {
  it('are stored in one order, each once, whatever was chosen first', () => {
    const text = '["c:Magical realism","g:fantasy"]';
    expect(genresToString(['g:fantasy', 'c:Magical realism'])).toBe(text);
    expect(
      genresToString(sortedGenres(['c:Magical realism', 'g:fantasy', 'c:magical-REALISM'])),
    ).toBe(text);
    expect(parseGenres(text)).toEqual(['c:Magical realism', 'g:fantasy']);
    expect(genresToString([])).toBeNull();
  });

  it('are the same with other capitals, accents, spaces and hyphens', () => {
    expect(genreKey('c:Fantaisie Épique')).toBe(genreKey('c:fantaisie-epique'));
    expect(sortedGenres(['c:日本文学', 'c:日本'])).toHaveLength(2);
    // Nothing but signs is still a name.
    expect(sortedGenres(['c:!!', 'c:??'])).toHaveLength(2);
    // The reader's own "fantasy" would only be the listed one if the form had said so.
    expect(genreKey('c:fantasy')).not.toBe(genreKey('g:fantasy'));
  });

  it.each([
    ['  Magical   realism ', 'c:Magical realism'],
    ['Cafe\u0301', 'c:Café'],
    ['', null],
    ['   ', null],
    ['a@@@@@b', null],
    ['x'.repeat(65), null],
    ['x'.repeat(64), `c:${'x'.repeat(64)}`],
    ['half \ud83c', null],
    ['bell \u0007', null],
  ])('typed %j is %j', (text, genre) => expect(typedGenre(text)).toBe(genre));

  it('leave out what is damaged, and keep one of a later app', () => {
    expect(parseGenres('["g:fantasy",3,null,"fantasy","c:","c: x","G:Horror"]')).toEqual([
      'g:fantasy',
    ]);
    for (const raw of [null, undefined, '', '{', '{}', '"g:fantasy"', 7])
      expect(parseGenres(raw)).toEqual([]);
    expect(parseGenres('["g:western"]')).toEqual(['g:western']);
    expect(listedOf('g:western')).toBeNull();
    expect(listedOf('g:fantasy')).toBe('fantasy');
    expect(listedOf('g:constructor')).toBeNull();
  });

  it('read the same in browsers that know different editions of Unicode', () => {
    // Whether a new sign counts as one decides whether these two are the same genre, and which of
    // them comes first by their keys: neither may change what is stored.
    const text = '["c:A","c:Ab","c:A\u{1FAEA}"]';
    expect(genresToString(parseGenres(text))).toBe(text);
    const twins = '["c:Epic","c:epic"]';
    expect(genresToString(parseGenres(twins))).toBe(twins);
  });

  it('say when something was left out', () => {
    for (const raw of [undefined, null, '', '[]', '["g:fantasy","c:x"]'])
      expect(hasDamagedGenres(raw)).toBe(false);
    for (const raw of ['["g:fantasy","c:"]', '[', '{}', 7])
      expect(hasDamagedGenres(raw)).toBe(true);
  });

  it('can be plain names in a cell that was written by hand', () => {
    const read = (cell: string) => genresFromCell(cell, (name) => genreFromText(name));
    expect(read('["Fantasía","Space opera"]')).toEqual(['c:Space opera', 'g:fantasy']);
    expect(read('Cucina, viaggi e hobby; Space opera')).toEqual(['c:Space opera', 'g:leisure']);
    expect(read('["g:fantasy","c:x",3,""]')).toEqual(['c:x', 'g:fantasy']);
    expect(read('')).toEqual([]);
  });

  it('go with the book into a row and a backup, and the last one can be taken away', () => {
    const with2 = book({ genres: ['c:Space opera', 'g:scifi'] });
    expect(Book.fromJSON({ ...with2.toJSON() }).genres).toEqual(with2.genres);
    expect(with2.copyWith({ title: 'x' }).genres).toBe(with2.genres);
    const none = with2.copyWith({ genres: [] });
    expect(none.toRow().bs_genres).toBeNull();
    // Openreads gets a book without the field, as always.
    expect(none.toJSON()).not.toHaveProperty('bs_genres');
  });
});
