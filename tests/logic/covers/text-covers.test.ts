// Covers found by words (plans/phase-11.md, decision 2): what is asked, and that nothing from
// outside reaches an address unchecked.
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  appleCovers,
  coverCountry,
  openLibraryCovers,
} from '../../../src/logic/covers/text-covers';
import { OpenLibraryService } from '../../../src/resources/open-library-service';
import { fakeFetch, json, status, type Answer } from './helpers';

afterEach(() => vi.unstubAllGlobals());

function answering(routes: Record<string, () => Answer>) {
  const net = fakeFetch(routes);
  return { ...net, service: new OpenLibraryService({ fetch: net.fetch }) };
}

const APPLE = 'https://itunes.apple.com/search';
const OL = 'https://openlibrary.org/search.json';
const art = (path: string) => `https://is1-ssl.mzstatic.com/image/thumb/${path}/100x100bb.jpg`;

describe('Apple Books', () => {
  it('asks for e-books of the country, and takes the picture apart', async () => {
    const net = answering({
      [APPLE]: () =>
        json({
          results: [
            { trackName: 'Dune', artistName: 'Frank Herbert', artworkUrl100: art('a/b/c.jpg') },
          ],
        }),
    });
    expect(await appleCovers('dune & co', 'it', net)).toEqual({
      kind: 'found',
      hits: [
        {
          kind: 'text',
          key: 'apple:a/b/c.jpg',
          source: 'apple',
          title: 'Dune',
          author: 'Frank Herbert',
          target: { apple: 'a/b/c.jpg' },
          thumb: 'https://is1-ssl.mzstatic.com/image/thumb/a/b/c.jpg/200x300bb.jpg',
        },
      ],
    });
    expect(net.urls()).toEqual([`${APPLE}?term=dune+%26+co&country=it&media=ebook&limit=24`]);
    expect(net.asked[0]!.init).toMatchObject({
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
    });
  });

  it("leaves out what is not one of Apple's pictures", async () => {
    const hostile = [
      'https://evil.example/image/thumb/a/b/c.jpg/100x100bb.jpg',
      'https://is1-ssl.mzstatic.com.evil.example/image/thumb/a/b/c.jpg/100x100bb.jpg',
      'http://is1-ssl.mzstatic.com/image/thumb/a/b/c.jpg/100x100bb.jpg',
      art('a/../../x'),
      art('a/b?x=<script>'),
      42,
      undefined,
    ];
    const net = answering({
      [APPLE]: () =>
        json({
          results: [
            ...hostile.map((artworkUrl100) => ({ trackName: 'x', artworkUrl100 })),
            { artworkUrl100: art('a/b/no-title.jpg') },
            null,
            'text',
          ],
        }),
    });
    expect(await appleCovers('x', 'it', net)).toEqual({ kind: 'found', hits: [] });
  });
});

describe("Apple's books that have nothing to do with the words", () => {
  /** The titles kept of an answer with these books. */
  async function kept(words: string, ...books: [title: string, author: string][]) {
    const net = answering({
      [APPLE]: () =>
        json({
          results: books.map(([trackName, artistName], i) => ({
            trackName,
            artistName,
            artworkUrl100: art(`a/b/${i}.jpg`),
          })),
        }),
    });
    const answer = await appleCovers(words, 'it', net);
    return answer.kind === 'found' ? answer.hits.map((hit) => hit.title) : answer;
  }

  it('are left out: those with no word of theirs in title or author', async () => {
    expect(
      await kept(
        'Vieni, torniamo a casa Fabio Volo',
        ['Vieni, torniamo a casa', 'Fabio Volo'],
        ['¡Vamos a pensar!', 'Ana Ruiz'],
        ['Cartas a Dios', 'Juan Pérez'],
        ['La strada', 'Fabio Volo'],
        ['Volontari', 'Carla Fabiani'],
      ),
    ).toEqual(['Vieni, torniamo a casa', 'La strada']);
  });

  it('are compared without case and accents', async () => {
    const books: [string, string][] = [
      ['PERCHÉ NO', 'x'],
      ['Sì', 'y'],
    ];
    expect(await kept('perche', ...books)).toEqual(['PERCHÉ NO']);
    expect(await kept('Citta', ['La città vecchia', 'x'])).toEqual(['La città vecchia']);
  });

  it('are looked for inside, where words are written without spaces', async () => {
    const books: [string, string][] = [
      ['ノルウェイの森（上）', '村上 春樹'],
      ['こころ', '夏目漱石'],
      ['Cartas a Dios', 'Juan Pérez'],
    ];
    expect(await kept('ノルウェイの森', ...books)).toEqual(['ノルウェイの森（上）']);
    // Title and author typed as one.
    expect(await kept('村上春樹ノルウェイの森', ...books)).toEqual(['ノルウェイの森（上）']);
  });

  it('all stay when no word is long enough to judge by', async () => {
    expect(await kept('it 22', ['Misery', 'Stephen King'], ['Emma', 'Jane Austen'])).toEqual([
      'Misery',
      'Emma',
    ]);
  });
});

describe('Open Library', () => {
  it('asks by the words and keeps books with a cover, one for each cover', async () => {
    const net = answering({
      [OL]: () =>
        json({
          docs: [
            { title: 'Dune', author_name: ['Frank Herbert', 'Brian Herbert'], cover_i: 7 },
            { title: 'Dune again', cover_i: 7 },
            { title: 'No cover' },
            { title: 'Bad', cover_i: -1 },
            { title: 'Worse', cover_i: '8' },
            { cover_i: 9 },
          ],
        }),
    });
    const answer = await openLibraryCovers('dune #1', net);
    expect(answer).toMatchObject({
      hits: [
        {
          key: 'openlibrary:7',
          author: '',
          target: { coverId: 7 },
          thumb: 'https://covers.openlibrary.org/b/id/7-M.jpg',
        },
      ],
    });
    expect(net.urls()).toEqual([`${OL}?q=dune+%231&limit=24&fields=key,title,author_name,cover_i`]);
    expect(net.asked[0]!.init).toMatchObject({
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
    });
  });

  it('cuts long texts', async () => {
    const net = answering({
      [OL]: () => json({ docs: [{ title: 'x'.repeat(5000), cover_i: 1 }] }),
    });
    const answer = await openLibraryCovers('x', net);
    expect(answer.kind === 'found' && answer.hits[0]!.title).toHaveLength(300);
  });

  it.each([
    ['no JSON', () => new Response('<html>'), 'bad-data'],
    ['no list', () => json({ docs: 'none' }), 'bad-data'],
    ['refused', () => status(429), 'throttled'],
    ['unreachable', () => 'offline' as const, 'network'],
  ])('is a failure when the answer is %s', async (_, route, reason) => {
    const net = answering({ [OL]: route });
    expect(await openLibraryCovers('x', net)).toMatchObject({ kind: 'error', reason });
  });
});

describe("Apple's country", () => {
  it("is Discover's, else the browser's as Discover works it out", () => {
    vi.stubGlobal('navigator', { languages: ['de-AT'] });
    expect(coverCountry('it')).toBe('it');
    expect(coverCountry(null)).toBe('at');
    expect(coverCountry('zz')).toBe('at');
  });
});
