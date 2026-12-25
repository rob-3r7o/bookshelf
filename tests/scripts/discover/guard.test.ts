import { describe, expect, it } from 'vitest';
import {
  hasSlur,
  isAbuse,
  isChecked,
  isCrude,
  isFit,
  isIsbn,
  isMash,
  isNudePhotography,
} from '../../../scripts/discover/guard';
import { NEVER_BY, NEVER_SHOWN, TITLES } from '../../../scripts/discover/by-hand';
import { refusalOf } from '../../../scripts/discover/more-books';
import type { Work } from '../../../scripts/discover/work-doc';
import { work } from './works';

describe('texts that anybody can write', () => {
  it('are searched for words of hate, whole ones only', () => {
    // What stood among the subjects of a vandalised work.
    expect(hasSlur('and the special :NIGGERSSSS')).toBe(true);
    expect(hasSlur('Sporco negraccio')).toBe(true);
    for (const text of [
      'Nigerian fiction',
      'Niger River',
      'Les nègres',
      'Terroni',
      'Le cycle de Spic',
    ])
      expect(hasSlur(text), text).toBe(false);
  });

  it('are searched for crude words', () => {
    for (const text of ['The Rape of the Lock', 'Bullshit Jobs', 'Putain de mort', 'Lo stupro'])
      expect(isCrude(text), text).toBe(true);
    for (const text of ['The Grapes of Wrath', 'Elena di Troia', 'Verga', 'Scunthorpe', 'Violet'])
      expect(isCrude(text), text).toBe(false);
  });

  it('are no keyboard mash', () => {
    for (const text of [
      'Bitttttt...tgbyg6e5r4t6wsetyq5tv',
      'tgbyg6e5r4t6wsetyq5tv',
      'Un loooong voyage',
    ])
      expect(isMash(text), text).toBe(true);
    for (const text of [
      'HHhH',
      '11/22/63',
      'Henry VIII',
      'Louis XXXX',
      'Nachtschwärmerin',
      'Fahrenheit 451',
      '1Q84',
    ])
      expect(isMash(text), text).toBe(false);
  });

  it('are no ISBN', () => {
    expect(['9137126385', '978-0-306-40615-7', '080442957X'].every(isIsbn)).toBe(true);
    expect(['1984', '4 3 2 1', '2666', '11/22/63'].some(isIsbn)).toBe(false);
  });

  it('may have a word that the book has in English too', () => {
    expect(isFit('Der Nigger von der Narcissus')).toBe(false);
    expect(isFit('Der Nigger von der Narcissus', 'The Nigger of the "Narcissus"')).toBe(true);
  });
});

describe('abuse in a work', () => {
  const vandalised = work(1, 'The lion that RAPES who ever speaks', 'Naif the raper', {
    editions: 1,
    subjects: ['Juvenile literature', 'and the special :NIGGERSSSS'],
  });

  it('is found by a subject, a name or the title', () => {
    expect(refusalOf(vandalised)).toBe('abuse');
    const one = { editions: 1, subjects: [] };
    expect(isAbuse({ ...vandalised, title: 'The Lion' })).toBe(true);
    expect(isAbuse(work(1, 'The Lion', 'Naif the raper', one))).toBe(true);
    expect(isAbuse(work(1, 'The Lion That Rapes', 'Ann Lee', one))).toBe(true);
    // A slur among the subjects is enough, however many editions there are.
    expect(
      isAbuse(
        work(1, 'The Lion', 'Ann Lee', { editions: 40, wikidata: true, subjects: ['Kikes'] }),
      ),
    ).toBe(true);
  });

  it('is not what serious books are called or about', () => {
    const serious = [
      work(1, 'The Nigger of the "Narcissus"', 'Joseph Conrad', {
        editions: 93,
        subjects: ['The Nigger of the Narcissus (Conrad)'],
      }),
      work(2, 'Rape: A Love Story', 'Joyce Carol Oates', { editions: 9 }),
      work(3, 'The Rape of Nanking', 'Iris Chang', { editions: 2, wikidata: true }),
      work(4, 'Speak', 'Ann Lee', { editions: 1, subjects: ['Rape', 'Rape victims'] }),
      work(5, 'Riot Baby', 'Ann Lee', { editions: 1, subjects: ['Nigerian Americans'] }),
      work(6, 'Arthur Raper', 'Arthur F. Raper', { editions: 9 }),
    ];
    for (const one of serious) expect(isAbuse(one), one.title).toBe(false);
    const known = work(7, 'Putas asesinas', 'Ann Lee', { editions: 1 });
    expect([isAbuse(known), isAbuse(known, true)]).toEqual([true, false]);
  });
});

describe('nude photographs', () => {
  const shows = (title: string, ...subjects: string[]) =>
    isNudePhotography(work(1, title, 'Ann Lee', { subjects }));

  it('are known by a title or a subject', () => {
    expect(shows('Portraits', 'Photography of the nude')).toBe(true);
    expect(shows('Aktfotografie heute')).toBe(true);
    expect(shows('Jünglings-Photographien', 'Male nude in art')).toBe(true);
  });

  it('are not novels, paintings or other photographs', () => {
    expect(shows('Naked in Death', 'Fiction')).toBe(false);
    expect(shows('The Nude', 'Nude in art', 'Painting')).toBe(false);
    expect(shows('Children of the Harbour', 'Photography of children')).toBe(false);
  });
});

describe('the list by hand', () => {
  it('goes by the number of the work or of the author, not by the name', () => {
    const photographer = work(1322561, 'Hitler in seinen Bergen', 'Heinrich Hoffmann');
    const by = (key: string) => ({
      ...photographer,
      id: 5,
      authors: [{ key, name: 'Heinrich Hoffmann' }],
    });
    expect(refusalOf(by('OL134743A'))).toBe('by hand');
    expect(refusalOf(by('OL114588A'))).toBeNull();
    const [first] = NEVER_SHOWN.keys();
    expect(refusalOf(work(first!, 'Night Tide', 'Ann Lee'))).toBe('by hand');
  });

  it('has numbers in the form that the works have', () => {
    for (const id of [...NEVER_SHOWN.keys(), ...TITLES.keys()])
      expect(Number.isInteger(id)).toBe(true);
    for (const key of NEVER_BY.keys()) expect(key).toMatch(/^OL\d+A$/);
  });
});

describe('a book that somebody has checked', () => {
  const diary = (title: string, author: string, more: Partial<Work> = {}) =>
    work(19717929, title, author, { editions: 1, readers: 9, ...more });

  it('needs nothing else while it has its title and its author', () => {
    expect(isAbuse(diary('The incest diary', 'Anonymous'))).toBe(false);
    expect(isChecked(diary('The Incest Diary', 'Anonymous'))).toBe(true);
    expect(isChecked(diary('Buy My Course', 'Anonymous'))).toBe(false);
    expect(isChecked(diary('The Incest Diary', 'Ann Lee'))).toBe(false);
    expect(isAbuse(work(5, 'The Incest Diary', 'Anonymous', { editions: 1, readers: 9 }))).toBe(
      true,
    );
  });

  it('is out all the same for a slur or for nude photographs', () => {
    expect(isAbuse(diary('The Incest Diary', 'Anonymous', { subjects: ['Kikes'] }))).toBe(true);
    const photos = diary('The Incest Diary', 'Anonymous', {
      subjects: ['Photography of the nude'],
    });
    expect(refusalOf(photos)).not.toBeNull();
  });
});
