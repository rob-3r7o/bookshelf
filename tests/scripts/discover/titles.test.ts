import { describe, expect, it } from 'vitest';
import {
  cleanTitle,
  isLatin,
  languagesOf,
  plainTitle,
  shortTitle,
  translatedTitles,
  type Translations,
} from '../../../scripts/discover/titles';
import { titleKey } from '../../../src/model/discover/text-key';

describe('titles', () => {
  it.each([
    ['The Hungry Snail Board Book', 'The Hungry Snail'],
    ['Low Tide: A Novel', 'Low Tide'],
    ['Low Tide (Harbour Tales, #2)', 'Low Tide'],
    ['Nachtflut: Roman', 'Nachtflut'],
    ['The Harbour, 25th Anniversary Edition', 'The Harbour'],
    ['The Harbour (Penguin Classics Deluxe Edition)', 'The Harbour'],
    ['The Harbour: Revised and Updated Edition', 'The Harbour'],
    // Words that belong to the title.
    ['The New Edition', 'The New Edition'],
    ['A Graphic Novel', 'A Graphic Novel'],
    // Another book than the one it is drawn from.
    ['Low Tide: The Graphic Novel', 'Low Tide: The Graphic Novel'],
    ['The Board Book of Tides', 'The Board Book of Tides'],
    ["L' île d' or", "L'île d'or"],
    ["The Boys' Harbour", "The Boys' Harbour"],
  ])('%s is plainly %s', (raw, plain) => expect(plainTitle(raw)).toBe(plain));

  it.each([
    ['The practice of sailing', 'The Practice of Sailing'],
    ['NIGHT TIDE', 'Night Tide'],
    ['Night tide : a novel', 'Night Tide'],
    ['Night Tide [electronic resource]', 'Night Tide'],
    ['Life on the tide: from dusk to dawn', 'Life on the Tide: From Dusk to Dawn'],
    ['Harbour Lights, The', 'The Harbour Lights'],
    ['Low Tide (Harbour Tales', 'Low Tide'],
    ['Low Tide (Harbour Tales #2', 'Low Tide'],
    ['Low Tide = Ebbe', 'Low Tide'],
    ['Life on the tide--and how to live it', 'Life on the Tide – And How to Live It'],
    ['The Harbour. a mystery', 'The Harbour: A Mystery'],
    ['Mr. Harbour', 'Mr. Harbour'],
    ['Tides Rise. Get Used to It.', 'Tides Rise. Get Used to It.'],
    ['Low tide; a novel', 'Low Tide'],
    ['Low Tide (Harbour Tales) (Penguin Classics)', 'Low Tide'],
    ['Poems by Mira Holloway', 'Poems by Mira Holloway'],
    ['The Harbour. Mira Holloway', 'The Harbour'],
  ])('%s becomes %s', (raw, title) => expect(cleanTitle(raw, true, 'Mira Holloway')).toBe(title));

  it('are read by those who know Latin letters', () => {
    for (const title of ['1984', '11/22/63', 'Hawaiʻi', 'Łódź', 'A 100% Life'])
      expect(isLatin(title), title).toBe(true);
    for (const title of ['', '…', 'Прилив', '潮 2', 'น้ำ 3', 'Tide 潮'])
      expect(isLatin(title), title).toBe(false);
  });

  it('leaves the words of other languages as they are', () =>
    expect(cleanTitle('il rumore del mare', false)).toBe('Il rumore del mare'));

  const long = 'The Lean Harbour: How Today’s Captains Use Small Boats to Reach Large Ships';
  const no = () => false;

  it('are short where that is how the book is known', () => {
    expect(shortTitle(long, no, no)).toBe('The Lean Harbour');
    expect(shortTitle('Harbour Lights: A Memoir of the North Sea', no, no)).toBe(
      'Harbour Lights: A Memoir of the North Sea',
    );
    expect(
      shortTitle('Harbour Lights: A Memoir of the North Sea', (short) => short.length > 5, no),
    ).toBe('Harbour Lights');
    expect(shortTitle('What If? Serious Answers to Questions about the Sea', () => true, no)).toBe(
      'What If?',
    );
  });

  it('stay long where the first part is the name of several, or loses the volume', () => {
    expect(
      shortTitle(
        long,
        () => true,
        () => true,
      ),
    ).toBe(long);
    const volume =
      'Tides, Vol. 1: The Tests of the Very Young Sailor from the Small Island in the Sea';
    expect(shortTitle(volume, no, no)).toBe('Tides, Vol. 1');
    const behind = 'Tides: The Tests of the Very Young Sailor from the Small Island, Vol. 3';
    expect(shortTitle(behind, no, no)).toBe(behind);
  });

  it('say which language they may be in', () => {
    expect(languagesOf('The Sound of the Sea')).toEqual(['en']);
    expect(languagesOf('Il rumore del mare')).toEqual(['it']);
    expect(languagesOf('Das Rauschen der See')).toEqual(['de']);
    expect(languagesOf('Momo')).toHaveLength(5);
  });
});

describe('titles in other languages', () => {
  const book = { work: 11, surname: 'lee', title: 'Night Tide' };
  /** The titles that belong to works of the author. */
  const owners = new Map([
    ['night tide', 11],
    ['marea bassa', 12],
    ['ebbe', 12],
  ]);
  const titles = (known: Partial<Translations>) =>
    translatedTitles(book, { labels: {}, editions: {}, original: '', ...known }, (key) =>
      owners.get(key),
    );

  it('come from Wikidata first, then from the original, then from an edition', () => {
    expect(
      titles({
        labels: { it: 'Marea notturna', fr: 'Marée de nuit' },
        original: 'El rumor del mar',
        editions: {
          it: { title: 'Un altro titolo', subtitle: '' },
          es: { title: 'Otro título', subtitle: '' },
          de: { title: 'NACHTFLUT', subtitle: 'Roman' },
        },
      }),
    ).toEqual({
      it: 'Marea notturna',
      fr: 'Marée de nuit',
      es: 'El rumor del mar',
      de: 'Nachtflut',
    });
  });

  it('are never those of another book, nor of another language', () => {
    expect(
      titles({
        labels: { it: 'Marea bassa' },
        editions: {
          de: { title: 'Ebbe', subtitle: '' },
          fr: { title: 'The Tide of the Night', subtitle: '' },
          es: { title: 'Marea nocturna / Marea baja', subtitle: '' },
        },
      }),
    ).toEqual({});
  });

  it('are left out when they are the English one', () => {
    expect(titles({ labels: { it: 'Night Tide', de: 'night tide' } })).toEqual({});
    expect(titleKey('Night Tide')).toBe('night tide');
  });
});
