import { describe, expect, it } from 'vitest';
import {
  GENRE_SOURCES,
  genresOfApple,
  isErotica,
  NEEDED_CHARTS,
} from '../../../scripts/discover/apple-genres';
import { GENRES } from '../../../src/model/discover/genres';

describe('the genres of Apple', () => {
  it.each([
    ['9032', ['crime']],
    ['10044', ['fantasy']],
    ['11002', ['fantasy']],
    ['10064', ['scifi']],
    ['9020', ['fantasy', 'scifi']],
    ['10047', ['historical', 'fiction']],
    ['10058', ['fantasy', 'romance']],
    ['11183', ['scifi', 'youngadult']],
    ['11120', ['children']],
    ['11341', ['comics']],
    ['10149', ['crime', 'society']],
    ['11059', ['leisure']],
    // Plays: Apple has them among the arts.
    ['10036', ['poetry']],
    // Known, but none of ours: a dictionary, and what only says "nonfiction".
    ['10099', []],
    ['9002', []],
    ['10043', []],
  ])('%s is %j', (number, genres) =>
    expect([...genresOfApple(number)!].sort()).toEqual([...genres].sort()),
  );

  it('that came later are not guessed', () => {
    expect(genresOfApple('50000999')).toBeNull();
    expect(genresOfApple('')).toBeNull();
  });

  it('give every genre of ours a chart of its own', () => {
    expect(Object.keys(GENRE_SOURCES)).toEqual(GENRES);
    for (const genre of GENRES) {
      const { charts, within, above = [], without } = GENRE_SOURCES[genre];
      expect(charts.length, genre).toBeGreaterThan(0);
      for (const number of charts) expect(genresOfApple(number), number).toContain(genre);
      for (const number of [within, without, ...above])
        if (number !== undefined) expect(genresOfApple(number), number).not.toBeNull();
    }
    expect(new Set(NEEDED_CHARTS).size).toBe(NEEDED_CHARTS.length);
    expect(NEEDED_CHARTS).toContain('9020');
  });
});

describe('erotica', () => {
  it.each([
    ['10043', 'A Quiet Evening'],
    ['10056', 'A Quiet Evening'],
    ['50000073', 'A Quiet Evening'],
    // Filed as something milder.
    ['11040', '12 SEX-Geschichten'],
    ['9031', 'Racconti erotici'],
    ['10065', 'Relatos eróticos'],
    ['11342', 'The Slutty Neighbour, Volume 1'],
  ])('is %s "%s"', (number, title) => expect(isErotica(number, title)).toBe(true));

  it.each([
    // A novel may be sexy, and have a word that begins like one of them.
    ['10057', 'Sexy, Rich and Trouble'],
    ['9031', 'The Sextant'],
    ['10042', 'Middlesex'],
    // Books about it, by scholars, doctors and comedians.
    ['10120', 'A Short History of Sex'],
    ['10119', 'Quit Porn'],
    ['9012', 'Sex After Sixty'],
    ['50000999', 'Sex'],
  ])('is not %s "%s"', (number, title) => expect(isErotica(number, title)).toBe(false));
});
