import { describe, expect, it } from 'vitest';
import { normalizeForSearch } from '../../src/core/helpers/helpers';
import { genreTexts } from '../../src/core/i18n/genres';
import { loadTexts, OWN_TEXTS } from '../../src/core/i18n/languages';
import { GENRE_NAMES, genreFromText, genreToAdd, matchesGenre } from '../../src/logic/genre-lookup';
import { MAX_GENRES, type BookGenre } from '../../src/model/book-genre';
import { GENRES } from '../../src/model/discover/genres';

describe('a typed genre', () => {
  it('is the listed one by its name in every language that has names for them', async () => {
    const all = [genreTexts, ...(await Promise.all(Object.keys(OWN_TEXTS).map(loadTexts)))];
    expect(all).toHaveLength(5);
    for (const texts of all as Record<string, string>[])
      for (const genre of GENRES)
        expect(genreFromText(texts[`bookshelf_discover_genre_${genre}`]!)).toBe(`g:${genre}`);
  });

  it('means one genre only: no name is that of two', () => {
    const names = GENRES.flatMap((genre) => [
      ...new Set(GENRE_NAMES[genre].split(' | ').map(normalizeForSearch)),
    ]);
    expect(names.filter((name, i) => names.indexOf(name) !== i)).toEqual([]);
  });

  it.each([
    ['fantascienza', 'g:scifi'],
    [' SCI-FI ', 'g:scifi'],
    ['Fantasia', 'g:fantasy'],
    ['giallo', 'g:crime'],
    ['Historical novels', 'g:historical'], // its English name until 2026-12-30
    ['Dark fantasy', 'c:Dark fantasy'],
    ['  ', null],
  ])('%j is %j', (text, genre) => expect(genreFromText(text)).toBe(genre));

  it('of the reader keeps the spelling it has already', () => {
    expect(genreFromText('SPACE-opera', ['c:Space opera'])).toBe('c:Space opera');
  });
});

describe('adding a typed genre', () => {
  it('is the genre, nothing, or a mistake to be told', () => {
    expect(genreToAdd('Fantasía', [], [])).toEqual({ genre: 'g:fantasy' });
    expect(genreToAdd('space OPERA', [], ['c:Space opera'])).toEqual({ genre: 'c:Space opera' });
    expect(genreToAdd('  ', [], [])).toBeNull();
    expect(genreToAdd('fantascienza', ['g:scifi'], [])).toBeNull();
    expect(genreToAdd('Épic', ['c:epic'], [])).toBeNull();
    expect(genreToAdd('a@@@@@b', [], [])).toEqual({ mistake: 'invalid' });
    expect(genreToAdd('a|b', [], [])).toEqual({ mistake: 'invalid' });
    // Not even around the name of a listed one.
    expect(genreToAdd('Fantasy@@@@@', [], [])).toEqual({ mistake: 'invalid' });
    expect(genreToAdd(`Horror${'!'.repeat(64)}`, [], [])).toEqual({ mistake: 'too-long' });
    expect(genreToAdd('x'.repeat(64), [], [])).toEqual({ genre: `c:${'x'.repeat(64)}` });
    expect(genreToAdd('x'.repeat(65), [], [])).toEqual({ mistake: 'too-long' });
    const full = Array.from({ length: MAX_GENRES }, (_, i): BookGenre => `c:${i}`);
    expect(genreToAdd('one more', full, [])).toEqual({ mistake: 'too-many' });
    expect(genreToAdd('3', full, [])).toBeNull();
  });

  it('is looked for in the name shown and at the start of the other ones', () => {
    expect(matchesGenre('g:scifi', 'Science fiction', 'FICT')).toBe(true);
    expect(matchesGenre('g:scifi', 'Science fiction', 'fantasci')).toBe(true);
    expect(matchesGenre('g:scifi', 'Science fiction', 'ntasci')).toBe(false);
    expect(matchesGenre('c:Épique', 'Épique', 'epi')).toBe(true);
    expect(matchesGenre('c:Épique', 'Épique', '')).toBe(true);
  });
});
