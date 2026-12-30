import { describe, expect, it, vi } from 'vitest';
import type { Catalogue } from '../../../src/model/discover/catalogue';
import { OLSearchResultDoc } from '../../../src/model/ol-search-result';
import { appleSpelling, isPoor, isSpellable } from '../../../src/logic/search-names/correction';
import { createNames } from '../../../src/logic/search-names/names-client';
import type { NamesRequest } from '../../../src/logic/search-names/names-messages';
import { createNamesIndex } from '../../../src/logic/search-names/names-index';
import { OpenLibraryService } from '../../../src/resources/open-library-service';
import { distance } from '../../../src/logic/search-names/spelling';

const BOOKS: [title: string, author: number, readers: number, italian?: string][] = [
  ['Brave New World', 0, 90, 'Il mondo nuovo'],
  ['Brave New World Revisited', 0, 40],
  ['The Lord of the Rings', 1, 95, 'Il Signore degli Anelli'],
  ['The Hobbit', 1, 97],
  ['The Name of the Rose', 2, 80, 'Il nome della rosa'],
  ['The Stand', 3, 85],
  ['The Sand', 4, 5],
  ['1984', 5, 98],
  ['1Q84', 6, 80],
  ['Brazen', 4, 20],
  ['Perché leggere i classici', 7, 30],
];
const AUTHORS = [
  ...['Aldous Huxley', 'J.R.R. Tolkien', 'Umberto Eco', 'Stephen King', 'Nobody Known'],
  ...['George Orwell', 'Haruki Murakami', 'Italo Calvino'],
];
const catalogue = {
  title: BOOKS.map(([title]) => title),
  author: BOOKS.map(([, author]) => author),
  readers: BOOKS.map(([, , readers]) => readers),
  authors: AUTHORS,
  titles: {
    it: Object.fromEntries(BOOKS.flatMap(([, , , it], at) => (it ? [[String(at), it]] : []))),
  },
  also: [],
} as unknown as Catalogue;
const names = createNamesIndex(catalogue, 'en');
const suggested = (text: string, scope: 'all' | 'title' | 'author' = 'all') =>
  names.suggest(text, scope, 6).map((s) => (s.kind === 'author' ? `@${s.name}` : s.title));

describe('distance', () => {
  it.each([
    ['ne', 'new', 1],
    ['gmaes', 'games', 1],
    ['poter', 'potter', 1],
    ['dostoevski', 'dostoyevsky', 2],
    ['same', 'same', 0],
    ['cat', 'dog', Infinity],
  ])('%s, %s', (a, b, steps) => {
    expect(distance(a, b, 2)).toBe(steps);
    expect(distance(b, a, 2)).toBe(steps);
  });
});

describe('suggest', () => {
  it('finds a book from its first letters, the best known first', () => {
    expect(suggested('bra')[0]).toBe('Brave New World');
    expect(suggested('bra')).toHaveLength(3);
    expect(suggested('brave ne')).toEqual(['Brave New World', 'Brave New World Revisited']);
  });
  it('forgives a mistake, also in the word that is being typed', () => {
    expect(suggested('brave ne world')[0]).toBe('Brave New World');
    expect(suggested('tolkein')[0]).toBe('@J.R.R. Tolkien');
    expect(suggested('lord of the rngs')).toEqual(['The Lord of the Rings']);
    expect(suggested('il nome dela rosa')).toEqual(['Il nome della rosa']);
  });
  it('does not guess where there is a real one', () => {
    expect(suggested('the sand')).toEqual(['The Sand']);
    expect(suggested('1984')).toEqual(['1984']);
  });
  it('has the best known books of an author after the author', () => {
    expect(suggested('tolkien')).toEqual([
      '@J.R.R. Tolkien',
      'The Hobbit',
      'The Lord of the Rings',
    ]);
    expect(suggested('tolkien', 'author')).toEqual(['@J.R.R. Tolkien']);
  });
  it('finds a book by title and author together, and each kind by itself', () => {
    expect(suggested('huxley brave')[0]).toBe('Brave New World');
    expect(suggested('huxley', 'author')).toEqual(['@Aldous Huxley']);
    expect(suggested('huxley', 'title')).toEqual([]);
  });
  it('has nothing for a letter or for nonsense', () => {
    expect(suggested('b')).toEqual([]);
    expect(suggested('asdfgh qwerty')).toEqual([]);
    expect(suggested('')).toEqual([]);
  });
});

describe('correct', () => {
  it.each([
    ['brave ne world', 'brave new world', true],
    ['Brave ne world', 'Brave New World', true],
    ['brave ne world huxley', 'brave new world huxley', true],
    ['lord of the rngs', 'lord of the rings', true],
    ['il nome dela rosa', 'il nome della rosa', true],
    ['perche leggere i clasici', 'perche leggere i classici', true],
    ['umberto ecco', 'umberto eco', true],
    // One word alone may be another one: it is only offered.
    ['tolkein', 'tolkien', false],
    // A mistake in two words, or a part of a title.
    ['brve ne world', 'brave new world', false],
    ['brave new wrld revisited huxley', 'brave new world revisited huxley', true],
  ])('%s is %s', (text, better, isSure) => {
    expect(names.correct(text, 'all')).toEqual({ text: better, isSure });
  });
  it.each(['brave new world', 'the stand', 'the sand', 'huxley', '1985', '1q85', 'asdfgh', 'ne'])(
    'leaves %s alone',
    (text) => expect(names.correct(text, 'all')).toBeNull(),
  );
  it('is not sure between two', () => {
    const two = createNamesIndex(
      {
        ...catalogue,
        title: ['Silent Storm', 'Silent Stork'],
        author: [0, 1],
        readers: [90, 10],
        titles: {},
      },
      'en',
    );
    expect(two.correct('silent stor', 'title')?.isSure).toBe(false);
    expect(two.correct('silent stora', 'title')).toEqual({ text: 'silent storm', isSure: false });
  });
  it('is not sure which of two words is the wrong one', () => {
    const parks = { ...catalogue, title: ['Park Bark', 'Dark Park'], author: [0, 1], titles: {} };
    const index = createNamesIndex({ ...parks, readers: [90, 10] }, 'en');
    expect(index.correct('dark bark', 'title')?.isSure).toBe(false);
  });
});

describe('the client', () => {
  it('asks for the last text only of those typed meanwhile; a correction does not wait', async () => {
    const sent: NamesRequest[] = [];
    const worker = {
      postMessage: (data: NamesRequest | object) => 'call' in data && sent.push(data),
      terminate: () => undefined,
    } as unknown as Worker;
    const client = createNames({ language: 'en', mayDownload: false }, () => worker);
    const answer = (at: number, result: unknown) =>
      void worker.onmessage!({ data: { call: sent[at]!.call, result } } as MessageEvent);
    const asked = ['br', 'bra', 'brav'].map((text) => client.suggest(text, 'all', 6));
    const better = client.correct('brave ne world', 'all');
    expect(sent.map(({ text }) => text)).toEqual(['br', 'brave ne world']);
    answer(1, null);
    expect(await better).toBeNull();
    answer(0, []);
    expect(await asked[1]).toEqual([]);
    await vi.waitFor(() => expect(sent.at(-1)!.text).toBe('brav'));
    const found = [{ kind: 'author', name: 'Somebody' }];
    answer(2, found);
    expect(await asked[2]).toEqual(found);
    const last = client.suggest('x y', 'all', 6);
    client.close();
    expect(await last).toEqual([]);
    expect(await client.suggest('later', 'all', 6)).toEqual([]);
  });
});

const doc = (title: string, ...authorName: string[]) =>
  new OLSearchResultDoc({ title, authorName });

describe('isPoor', () => {
  const wrong = [doc('The Conspirators Hierarchy', 'John Coleman'), doc('Humble hearts')];
  it('sees that no result has the words', () => {
    expect(isPoor(wrong, 'brave ne world', 'all')).toBe(true);
    expect(isPoor([], 'anything', 'all')).toBe(true);
  });
  it('is content with one that has them, by title and author', () => {
    const good = [...wrong, doc('Brave New World', 'Aldous Huxley')];
    expect(isPoor(good, 'Huxley: brave world', 'all')).toBe(false);
    expect(isPoor(good, 'huxley', 'title')).toBe(true);
    expect(isPoor(good, 'brave', 'author')).toBe(true);
  });
});

describe('isSpellable', () => {
  it.each(['"brave ne world"', 'title:dune', 'har*', '三体', '1984', ' '])('not %s', (text) =>
    expect(isSpellable(text)).toBe(false),
  );
  it('a name', () => expect(isSpellable('Brave ne world')).toBe(true));
});

describe('appleSpelling', () => {
  const ask = (text: string, results: object[], status = 200) => {
    const fetch = vi.fn(() =>
      Promise.resolve(new Response(JSON.stringify({ results }), { status })),
    );
    return appleSpelling(text, 'all', 'it', { service: new OpenLibraryService({ fetch }) });
  };
  const guide = { trackName: 'Guida a Il pendolo di Foucault (Analisi)', artistName: 'Un Altro' };
  it('takes only the spelling of the words that were typed', async () => {
    expect(await ask('il pendolo di foucalt', [guide])).toEqual({
      text: 'il pendolo di foucault',
      isSure: false,
    });
  });
  it('has nothing where the words fit no name, are right, or Apple does not answer', async () => {
    expect(await ask('una cosa diversa', [guide])).toBeNull();
    expect(await ask('pendolo di foucault', [guide])).toBeNull();
    expect(await ask('il pendolo di foucalt', [], 500)).toBeNull();
  });
});
