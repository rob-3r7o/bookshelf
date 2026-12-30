import { describe, expect, it } from 'vitest';
import { normalizeForSearch } from '../../src/core/helpers/helpers';
import { genreTexts } from '../../src/core/i18n/genres';
import { loadTexts, OWN_TEXTS } from '../../src/core/i18n/languages';
import { GENRE_NAMES, genreFromText } from '../../src/logic/genre-lookup';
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
    ['Dark fantasy', 'c:Dark fantasy'],
    ['  ', null],
  ])('%j is %j', (text, genre) => expect(genreFromText(text)).toBe(genre));

  it('of the reader keeps the spelling it has already', () => {
    expect(genreFromText('SPACE-opera', ['c:Space opera'])).toBe('c:Space opera');
  });
});
