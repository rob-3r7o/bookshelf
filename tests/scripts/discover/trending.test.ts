import { describe, expect, it } from 'vitest';
import { fetchTrending } from '../../../scripts/discover/trending';
import { fakeInternet, page } from './internet';

describe('the trending list of Open Library', () => {
  it('gives the numbers of the works, each once, in their order', async () => {
    const web = fakeInternet();
    const more = Array.from({ length: 20 }, (_, i) => ({ key: `/works/OL${i + 1}W` }));
    web.trending = [
      { key: '/works/OL17930368W', title: 'Paper Boats' },
      { key: '/works/OL5W' },
      { key: '/works/OL17930368W' },
      // An edition, a work without a number, and what is no work at all.
      { key: '/books/OL7M' },
      { key: '/works/OL0W' },
      { title: 'Tides' },
      null,
      ...more,
    ];
    const works = await fetchTrending(web.client());
    expect(works.slice(0, 4)).toEqual([17930368, 5, 1, 2]);
    expect(works).toHaveLength(21);
  });

  it.each<[string, () => Response]>([
    ['a page', () => page()],
    ['nothing', () => page(404)],
    ['another form', () => new Response('[]')],
    ['a short list', () => new Response('{"works":[{"key":"/works/OL5W"}]}')],
  ])('is none when Open Library sends %s', async (_, answer) => {
    const web = fakeInternet();
    web.instead.set('openlibrary.org', answer);
    await expect(fetchTrending(web.client())).rejects.toThrow('openlibrary.org');
  });
});
