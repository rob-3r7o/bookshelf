import { describe, expect, it } from 'vitest';
import {
  isTranslated,
  cleanTitle,
  isLatin,
  languagesOf,
  languagesOfTranslation,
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
    ['Nachtflut. 3 CDs', 'Nachtflut'],
    ['Nachtflut: Großdruck', 'Nachtflut'],
    ['Nachtflut. Jubiläumsausg.', 'Nachtflut'],
    ['Pack Marea - Tapa Dura', 'Pack Marea'],
    ['Un pez en mi bolsillo', 'Un pez en mi bolsillo'],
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
    ['The Harbour by Mira Holloway', 'The Harbour'],
    ['The Harbour by Holloway, Mira', 'The Harbour'],
    ['The Harbour (Tides #1) by Mira Holloway, Jon Reed (Illustrator)', 'The Harbour'],
    ['Day by Day', 'Day by Day'],
    ['Taken by Mira', 'Taken by Mira'],
    ['Mira Holloway by Mira Holloway', 'Mira Holloway by Mira Holloway'],
    ['The Harbour M/TV', 'The Harbour'],
    ['The Harbour =', 'The Harbour'],
    ['The Harbour [with many pictures', 'The Harbour'],
    ['The\\Harbour', 'The Harbour'],
    ['« The Harbour »', 'The Harbour'],
    ['"Tide" and "Ebb"', '"Tide" and "Ebb"'],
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
    expect(languagesOfTranslation("Mira's Harbour")).toEqual(['en']);
    expect(languagesOfTranslation("S'en aller")).not.toContain('en');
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

  it('come from the Wikipedia, then from the label, then from an edition', () => {
    const labels = { en: 'Night Tide', it: 'Night Tide', de: 'Nachtflut', fr: 'Night Tide' };
    const known = {
      labels,
      articles: { it: 'Marea notturna', de: 'Die Flut', fr: 'Night Tide' },
      editions: {
        it: { title: 'Un altro titolo', subtitle: '' },
        fr: { title: 'Marée de nuit', subtitle: '' },
        es: { title: 'Night Tide', subtitle: '' },
      },
    };
    expect(titles(known)).toEqual({ it: 'Marea notturna', de: 'Die Flut', fr: 'Marée de nuit' });
    // So the editions are asked for in French and Spanish.
    const translated = (['it', 'de', 'fr', 'es'] as const).filter((language) =>
      isTranslated('Night Tide', known, language),
    );
    expect(translated).toEqual(['it', 'de']);
    expect(isTranslated('Night Tide', null, 'it')).toBe(false);
    // The checks are the same as for a label.
    expect(titles({ articles: { it: 'Marea bassa', de: 'Den lille tidevand' } })).toEqual({});
    // A label is changed in a moment, and few see it.
    expect(titles({ labels: { it: 'Marea di Alex' }, articles: { it: 'Marea notturna' } })).toEqual(
      {
        it: 'Marea notturna',
      },
    );
  });

  it('are not a variant of the English one that everybody else uses', () => {
    const of = (title: string, labels: Translations['labels'] = { it: 'Night Tide' }) =>
      titles({ labels, editions: { it: { title, subtitle: '' } } }).it;
    expect(of('Night Tide racconta')).toBeUndefined();
    expect(of('Nigt Tide')).toBeUndefined();
    expect(of('Marea notturna')).toBe('Marea notturna');
    // Nothing says that it has the English title there.
    expect(of('Night Tide racconta', {})).toBe('Night Tide racconta');
  });

  it('may differ from the English one by the article alone', () => {
    const hobbit = (known: Partial<Translations>) =>
      translatedTitles(
        { work: 11, surname: 'lee', title: 'The Hobbit' },
        { labels: {}, editions: {}, original: '', ...known },
        () => 11,
      );
    expect(
      hobbit({
        labels: { it: 'Lo Hobbit', de: 'Hobbit', fr: 'The Hobbit' },
        editions: { es: { title: 'El hobbit', subtitle: '' } },
      }),
    ).toEqual({ it: 'Lo Hobbit', es: 'El hobbit' });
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

  it('are not those of a third language, nor English ones that nobody translated', () => {
    const edition = (title: string) => ({ title, subtitle: '' });
    expect(
      titles({
        labels: {
          de: 'Den lille tidevand',
          es: 'Night Tide: The Science of the Harbour',
          fr: 'Mar\u00c3\u00a9e (nouvelle \u00c3dition)',
        },
      }),
    ).toEqual({});
    expect(
      titles({ editions: { de: edition('Het tij'), es: edition('A noite e uma mar\u00e9') } }),
    ).toEqual({});
    expect(titles({ original: 'Den Lille Pige med Tidevand' })).toEqual({});
    // Wikidata has the English name of the work in every language, and here it is not the book's.
    const label = 'The Sound of the Harbour';
    expect(
      titles({
        labels: { en: label, es: label, de: label },
        editions: { es: edition('El puerto') },
      }),
    ).toEqual({ es: 'El puerto' });
    // A French title that the Spanish label repeats.
    expect(
      titles({ labels: { fr: 'Les marées de la nuit', es: 'Les marées de la nuit' } }),
    ).toEqual({
      fr: 'Les marées de la nuit',
    });
    // Words that German has as well, and an English title that both languages took.
    expect(
      titles({ labels: { de: 'Lärm um die Flut', fr: 'Will & Will', es: 'Will & Will' } }),
    ).toEqual({
      de: 'Lärm um die Flut',
      fr: 'Will & Will',
      es: 'Will & Will',
    });
    // The English title with a subtitle of its own is one.
    expect(titles({ labels: { it: 'Night Tide - Siamo noi a dire basta' } })).toEqual({
      it: 'Night Tide - Siamo noi a dire basta',
    });
  });

  it('are in order: the article in front, no number of the series, one language', () => {
    const of = (language: 'es' | 'de' | 'fr', title: string) =>
      titles({ editions: { [language]: { title, subtitle: '' } } })[language];
    expect(of('es', 'Marea, La')).toBe('La Marea');
    expect(of('es', 'NOCHE DEL PUERTO, la')).toBe('La noche del puerto');
    expect(of('de', "Holloway's Lives")).toBeUndefined();
    expect(of('es', 'Marea Mortal - 11, La')).toBe('La Marea Mortal');
    expect(of('es', 'Marea Mortal - 8')).toBe('Marea Mortal');
    expect(of('es', 'Los Puertos nº 02/04 Noche sin olas')).toBe('Noche sin olas');
    expect(of('es', 'Marea Mortal/ The Sea at Night')).toBe('Marea Mortal');
    expect(of('es', 'Marea Mortal /Sheltering Sea')).toBe('Marea Mortal');
    expect(of('de', 'Sturm/Die Flut')).toBe('Sturm/Die Flut');
    expect(of('de', 'Nachtflut. Roman.')).toBe('Nachtflut');
    expect(of('fr', 'Le Cycle du port, I')).toBe('Le Cycle du port, I');
  });

  it('are not used with broken letters, nor in Catalan for Spanish', () => {
    const labels = { de: 'Nachtf"ahre', es: 'La marea amb vent' };
    expect(titles({ labels })).toEqual({});
    expect(titles({ labels: { es: 'La història de la marea' } })).toEqual({});
    expect(
      titles({ editions: { es: { title: 'Marea MortalA Night Tide', subtitle: '' } } }).es,
    ).toBe('Marea Mortal');
  });

  it('are neither the name of the author nor a number where there is more', () => {
    const edition = { title: 'Mira Holloway', subtitle: '' };
    const poems = { work: 1, surname: 'holloway', author: 'Mira Holloway', title: 'Poems' };
    const none = () => undefined;
    expect(
      translatedTitles(poems, { labels: {}, editions: { fr: edition }, original: '' }, none),
    ).toEqual({});
    expect(
      titles({ labels: { fr: 'La Marée haute' }, articles: { fr: 'Le Port : Tome 1' } }).fr,
    ).toBe('La Marée haute');
  });

  it('keep all volumes of the label where the article is about one of them', () => {
    const labels = { fr: 'Le Port / La Marée haute' };
    expect(titles({ labels, articles: { fr: 'La Marée haute' } }).fr).toBe(labels.fr);
    expect(titles({ labels, articles: { fr: 'Les Vagues' } }).fr).toBe('Les Vagues');
  });

  it('are neither Portuguese nor Spanish where another language is meant', () => {
    const edition = (title: string) => ({ title, subtitle: '' });
    for (const title of ['Ensaio Sobre a Cegueira', 'Manual do guerreiro', 'As Marés da Noite'])
      expect(titles({ editions: { es: edition(title), it: edition(title) } }), title).toEqual({});
    expect(titles({ editions: { fr: edition('La trompeta del cisne') } })).toEqual({});
    expect(titles({ editions: { it: edition('Il viaggio del mare') } })).toEqual({
      it: 'Il viaggio del mare',
    });
  });

  it('are without the remarks of an edition', () => {
    const title = (text: string) => plainTitle(text);
    expect(title('Avversario segreto (traduzione 2022) (lettura Facile, Carattere 12pt)')).toBe(
      'Avversario segreto',
    );
    expect(title("Si salvi chi può; Italian edition of 'The Long Tide'")).toBe('Si salvi chi può');
    expect(title('Innocent - Nouvelle édition avec bandeau')).toBe('Innocent');
    expect(title('Ojos de la noche - 146 - 7 - 4ta Edicion')).toBe('Ojos de la noche');
    expect(title('Das Schwert. ( Ab 12 J.).')).toBe('Das Schwert.');
    expect(title('Trilogia - 3 romanzi')).toBe('Trilogia - 3 romanzi');
  });

  it('are repaired when somebody read them with the wrong letters', () => {
    expect(
      titles({
        labels: { fr: 'Mar\u00c3\u00a9e de nuit' },
        editions: { es: { title: 'La ni\u00c3\u00b1a del mar', subtitle: '' } },
      }),
    ).toEqual({ fr: 'Marée de nuit', es: 'La niña del mar' });
  });

  it('are without the English one that stands behind them', () => {
    const edition = (title: string) => ({ es: { title, subtitle: '' } });
    for (const title of ['Marea de noche/ Night Tide', 'Marea de nocheNight Tide'])
      expect(titles({ editions: edition(title) }), title).toEqual({ es: 'Marea de noche' });
    expect(titles({ editions: edition('Night Tide/night Tide') })).toEqual({});
  });

  it('are left out when they are the English one', () => {
    expect(titles({ labels: { it: 'Night Tide', de: 'night tide' } })).toEqual({});
    expect(titleKey('Night Tide')).toBe('night tide');
  });
});
