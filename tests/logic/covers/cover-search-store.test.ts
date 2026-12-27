// The state of one search (plans/phase-11.md, decision 2): order, each source on its own, and a
// new search or the end of the dialog aborting what is under way.
import { beforeEach, describe, expect, it } from 'vitest';
import { createCoverSearchStore } from '../../../src/logic/covers/cover-search-store';
import { forgetPenguinAnswer } from '../../../src/logic/covers/shop-covers';
import {
  AMAZON,
  CASA,
  decode,
  deferred,
  digest,
  DUNE,
  DUNE_10,
  fakeFetch,
  FRENCH,
  json,
  PENGUIN,
  picture,
  settle,
  status,
  type Answer,
} from './helpers';

beforeEach(forgetPenguinAnswer);

/** A wait for the covers by words that a test outlasts, or does not. */
const SHORT = 100;
const LONG = 60_000;
const past = () => new Promise((resolve) => setTimeout(resolve, SHORT + 50));

const APPLE = 'https://itunes.apple.com/search';
const OL = 'https://openlibrary.org/search.json';

const apple = (...names: string[]) =>
  json({
    results: names.map((name) => ({
      trackName: name,
      // Every word searched here: a book that has none of them is left out.
      artistName: 'Dune first second',
      artworkUrl100: `https://is1-ssl.mzstatic.com/image/thumb/a/b/${name}.jpg/100x100bb.jpg`,
    })),
  });
const openLibrary = (...ids: number[]) =>
  json({ docs: ids.map((id) => ({ title: `T${id}`, cover_i: id })) });

type Routes = Record<string, () => Answer | Promise<Answer>>;

function search(routes: Routes = {}, isbn: string | null = DUNE, holdMs = LONG) {
  const net = fakeFetch({
    [AMAZON]: () => picture(1),
    [PENGUIN]: () => status(404),
    [CASA]: () => picture(2),
    [APPLE]: () => apple('a', 'b', 'c'),
    [OL]: () => openLibrary(1),
    ...routes,
  });
  const store = createCoverSearchStore(
    { isbn, country: 'it' },
    { fetch: net.fetch, decode, digest, holdMs },
  );
  const state = () => store.getState();
  const keys = () => state().hits.map((hit) => hit.key);
  return { ...net, state, keys };
}

describe('a search', () => {
  it('starts idle', () => {
    const { state, urls } = search();
    expect(state()).toMatchObject({ query: null, hits: [], searching: false, failure: null });
    expect(Object.values(state().sources)).toEqual(Array(5).fill('idle'));
    expect(urls()).toEqual([]);
  });

  it('shows the covers by ISBN first, then Apple and Open Library in turn', async () => {
    const casa = deferred<Answer>();
    const { state, keys } = search({ [CASA]: () => casa.promise });
    state().search('Dune Herbert');
    expect(state().searching).toBe(true);
    await settle();
    expect(state().sources.casadellibro).toBe('loading');
    casa.resolve(picture(2));
    await settle();
    expect(keys()).toEqual([
      `amazon:${DUNE}`,
      `casadellibro:${DUNE}`,
      'apple:a/b/a.jpg',
      'openlibrary:1',
      'apple:a/b/b.jpg',
      'apple:a/b/c.jpg',
    ]);
    expect(state()).toMatchObject({
      searching: false,
      failure: null,
      sources: { penguin: 'done', casadellibro: 'done', apple: 'done', openlibrary: 'done' },
    });
  });

  it('holds the covers by words until the shops have answered: those come in front', async () => {
    const casa = deferred<Answer>();
    const { state, keys } = search({ [CASA]: () => casa.promise });
    state().search('Dune');
    await settle();
    expect(keys()).toEqual([`amazon:${DUNE}`]);
    casa.resolve(picture(2));
    await settle();
    expect(keys().slice(0, 3)).toEqual([
      `amazon:${DUNE}`,
      `casadellibro:${DUNE}`,
      'apple:a/b/a.jpg',
    ]);
  });

  it('after its wait, shows them, and a shop that comes later goes after them', async () => {
    const casa = deferred<Answer>();
    const { state, keys } = search({ [CASA]: () => casa.promise }, DUNE, SHORT);
    state().search('Dune');
    await past();
    const before = keys();
    expect(before).toEqual([
      `amazon:${DUNE}`,
      'apple:a/b/a.jpg',
      'openlibrary:1',
      'apple:a/b/b.jpg',
      'apple:a/b/c.jpg',
    ]);
    casa.resolve(picture(2));
    await settle();
    expect(keys()).toEqual([...before, `casadellibro:${DUNE}`]);
    // In a new search the shops' covers, which stay, are in front again.
    state().search('Dune Messiah');
    expect(keys()).toEqual([`amazon:${DUNE}`, `casadellibro:${DUNE}`]);
  });

  it('waits for the other catalogue too, so that the two come in turn, but not for ever', async () => {
    const slow = deferred<Answer>();
    const { state, keys } = search({ [OL]: () => slow.promise }, null, SHORT);
    state().search('Dune');
    await settle();
    expect(keys()).toEqual([]);
    await past();
    expect(keys()).toEqual(['apple:a/b/a.jpg', 'apple:a/b/b.jpg', 'apple:a/b/c.jpg']);
    slow.resolve(openLibrary(1));
    await settle();
    expect(keys().at(-1)).toBe('openlibrary:1');
  });

  it('lets each source fail alone', async () => {
    const { state, keys } = search({ [APPLE]: () => status(403), [AMAZON]: () => 'offline' });
    state().search('Dune');
    await settle();
    expect(state().sources).toMatchObject({ amazon: 'failed', apple: 'failed' });
    expect(state().failure).toBeNull();
    expect(keys()).toEqual([`casadellibro:${DUNE}`, 'openlibrary:1']);
  });

  it('reports a failure only when all asked have failed: offline when none was reached', async () => {
    const off = () => 'offline' as const;
    const { state } = search({
      [AMAZON]: off,
      [PENGUIN]: off,
      [CASA]: off,
      [APPLE]: off,
      [OL]: off,
    });
    state().search('Dune');
    await settle();
    expect(state().failure).toMatchObject({ reason: 'network', offline: true });
  });

  it('is not offline when one of them answered with a failure', async () => {
    const off = () => 'offline' as const;
    const { state } = search({
      [AMAZON]: off,
      [PENGUIN]: off,
      [CASA]: off,
      [APPLE]: () => status(500),
      [OL]: off,
    });
    state().search('Dune');
    await settle();
    expect(state().failure).toMatchObject({ reason: 'server', offline: false });
  });

  it('retry asks again what failed', async () => {
    let down = true;
    const off = () => (down ? ('offline' as const) : status(404));
    const { state, urls } = search({
      [AMAZON]: off,
      [PENGUIN]: off,
      [CASA]: off,
      [APPLE]: () => (down ? 'offline' : apple('a')),
      [OL]: () => (down ? 'offline' : openLibrary(1)),
    });
    state().search('Dune');
    await settle();
    expect(state().failure).not.toBeNull();
    down = false;
    const before = urls().length;
    state().retry();
    expect(state()).toMatchObject({ failure: null, searching: true });
    await settle();
    expect(urls()).toHaveLength(before + 5);
    expect(state().hits).toHaveLength(2);
  });

  it('keeps the covers by ISBN, without asking again, when the words change', async () => {
    const { state, keys, urls } = search();
    state().search('Dune');
    await settle();
    state().search('Dune Messiah');
    expect(keys()).toEqual([`amazon:${DUNE}`, `casadellibro:${DUNE}`]);
    await settle();
    expect(urls().filter((url) => url.startsWith(AMAZON))).toHaveLength(1);
    expect(keys()).toHaveLength(6);
  });

  it('a new search aborts the words of the one before, not the shops of the same ISBN', async () => {
    const first = deferred<Answer>();
    let asked = 0;
    const {
      state,
      asked: requests,
      keys,
    } = search(
      {
        [APPLE]: () => (asked++ === 0 ? first.promise : apple('second')),
        [CASA]: () => 'hang',
      },
      DUNE,
      SHORT,
    );
    state().search('first');
    await settle();
    state().search('second');
    first.resolve(apple('first'));
    await past();
    const of = (start: string) => requests.filter((r) => r.url.startsWith(start));
    expect(of(APPLE).map((r) => r.signal.aborted)).toEqual([true, false]);
    expect(of(CASA).map((r) => r.signal.aborted)).toEqual([false]);
    expect(keys()).toContain('apple:a/b/second.jpg');
    expect(keys()).not.toContain('apple:a/b/first.jpg');
  });

  it('takes words that are an ISBN as one: the shops alone, their covers instead', async () => {
    const other = '9780306406157';
    const { state, keys, urls, asked } = search({ [CASA]: () => 'hang' });
    state().search('Dune');
    await settle();
    state().search('978-0-306-40615-7');
    await settle();
    expect(asked.find((r) => r.url === CASA)!.signal.aborted).toBe(true);
    expect(state().sources).toMatchObject({ apple: 'skipped', openlibrary: 'skipped' });
    expect(keys().filter((key) => key.endsWith(DUNE))).toEqual([]);
    expect(urls()).toContain(`https://images.penguinrandomhouse.com/cover/${other}`);
    expect(urls().filter((url) => url.startsWith(APPLE))).toHaveLength(1);
    // And back to the book's own number with other words.
    state().search('Dune');
    await settle();
    expect(keys()).toContain(`amazon:${DUNE}`);
  });

  it('skips what there is nothing to ask with', () => {
    const no = search({}, null);
    no.state().search('  ');
    expect(Object.values(no.state().sources)).toEqual(Array(5).fill('skipped'));
    expect(no.state()).toMatchObject({ searching: false, failure: null });
    expect(no.urls()).toEqual([]);

    const french = search({}, FRENCH);
    french.state().search('');
    expect(french.state().sources).toMatchObject({ amazon: 'skipped', penguin: 'loading' });

    const ten = search({}, DUNE_10);
    ten.state().search('');
    expect(ten.urls()).toContain(AMAZON);
  });

  it('cuts the words to 256', () => {
    const { state } = search({}, null);
    state().search('x'.repeat(300));
    expect(state().query).toHaveLength(256);
  });

  it('close aborts everything, and nothing comes after it', async () => {
    const hang = () => 'hang' as const;
    const { state, asked, urls } = search({
      [AMAZON]: hang,
      [PENGUIN]: hang,
      [CASA]: hang,
      [APPLE]: hang,
      [OL]: hang,
    });
    state().search('Dune');
    await settle();
    const before = state().hits;
    state().close();
    await settle();
    expect(asked.map((r) => r.signal.aborted)).toEqual(Array(5).fill(true));
    state().search('again');
    state().retry();
    expect(urls()).toHaveLength(5);
    expect(state().hits).toBe(before);
  });
});
