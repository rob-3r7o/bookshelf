// The shops asked by ISBN (plans/phase-11.md, decisions 2 to 4), with made-up answers.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  firstShopCover,
  forgetPenguinAnswer,
  PENGUIN_RETRY_MS,
  shopCovers,
  shopsFor,
  type ShopDeps,
} from '../../../src/logic/covers/shop-covers';
import {
  AMAZON,
  CASA,
  decode,
  digest,
  DUNE,
  DUNE_10,
  fakeFetch,
  FRENCH,
  MARK,
  NO_BOOK,
  PENGUIN,
  picture,
  settle,
  status,
  until,
  type Answer,
} from './helpers';

beforeEach(forgetPenguinAnswer);
afterEach(() => vi.restoreAllMocks());

function shops(routes: Record<string, () => Answer | Promise<Answer>>) {
  const net = fakeFetch(routes);
  const deps: ShopDeps = { fetch: net.fetch, decode, digest };
  return { ...net, deps };
}

const all = async (isbn: string, deps: ShopDeps) => {
  const answers: Record<string, unknown> = {};
  for await (const { source, result } of shopCovers(isbn, deps)) answers[source] = result;
  return answers;
};

describe('which shops are asked', () => {
  it('the three by a 978 number, in either form, hyphens or not', () => {
    for (const isbn of [DUNE, DUNE_10, '978-0-441-01359-3'])
      expect(shopsFor(isbn)).toEqual(['amazon', 'penguin', 'casadellibro']);
  });

  it('not Amazon by a 979 number, and none without a right ISBN', () => {
    expect(shopsFor(FRENCH)).toEqual(['penguin', 'casadellibro']);
    for (const isbn of [null, '', '9780441013594', '12345', '../../etc'])
      expect(shopsFor(isbn)).toEqual([]);
  });

  it('by addresses made of the digits alone, from an ISBN-10 too', async () => {
    const { deps, urls, asked } = shops({});
    await all(DUNE_10, deps);
    expect(urls().sort()).toEqual([AMAZON, PENGUIN, CASA].sort());
    for (const { init } of asked)
      expect(init).toMatchObject({ credentials: 'omit', referrerPolicy: 'no-referrer' });
  });

  it('with the check digit X', async () => {
    const { deps, urls } = shops({});
    await all('9780804429573', deps);
    expect(urls()).toContain('https://m.media-amazon.com/images/P/080442957X.01._SCLZZZZZZZ_.jpg');
  });
});

describe('the answers', () => {
  it('each shop on its own: found, none, failed', async () => {
    const { deps } = shops({
      [AMAZON]: () => picture(1),
      [PENGUIN]: () => status(500),
      [CASA]: () => status(404),
    });
    expect(await all(DUNE, deps)).toMatchObject({
      amazon: { kind: 'found', sure: true, cover: { width: 400, height: 600 } },
      penguin: { kind: 'error', reason: 'server' },
      casadellibro: { kind: 'not-found' },
    });
  });

  it("Amazon's empty GIF and Casa del Libro's open book are no covers", async () => {
    const { deps } = shops({
      [AMAZON]: () => picture(1, 10, 10, { type: 'image/gif', length: 43 }),
      [PENGUIN]: () => 'offline',
      [CASA]: () => picture(MARK.casaPlaceholder),
    });
    expect(await all(DUNE, deps)).toMatchObject({
      amazon: { kind: 'not-found' },
      penguin: { kind: 'error', offline: true },
      casadellibro: { kind: 'not-found' },
    });
  });
});

describe("Penguin's picture for no book", () => {
  const penguin = async (deps: ShopDeps) => (await all(DUNE, deps))['penguin'];

  it('is asked about only when Penguin gave something', async () => {
    const { deps, urls } = shops({});
    await all(DUNE, deps);
    expect(urls()).not.toContain(NO_BOOK);
  });

  it('refuses the same picture, although it is not the known one', async () => {
    const { deps } = shops({ [PENGUIN]: () => picture(9), [NO_BOOK]: () => picture(9) });
    expect(await penguin(deps)).toEqual({ kind: 'not-found' });
  });

  it('is sure of another picture, and asks once in a session', async () => {
    const { deps, urls } = shops({ [PENGUIN]: () => picture(1), [NO_BOOK]: () => picture(9) });
    expect(await penguin(deps)).toMatchObject({ kind: 'found', sure: true });
    expect(await penguin(deps)).toMatchObject({ kind: 'found', sure: true });
    expect(urls().filter((url) => url === NO_BOOK)).toHaveLength(1);
  });

  it('is sure when Penguin now answers "not found" for no book', async () => {
    const { deps } = shops({ [PENGUIN]: () => picture(1) });
    expect(await penguin(deps)).toMatchObject({ kind: 'found', sure: true });
  });

  it.each([
    ['fails', () => status(500)],
    ['has no connection', () => 'offline' as const],
    ['answers with a page', () => new Response('<html>'.repeat(200))],
  ])('when the question %s the picture is shown, but not sure, for 5 minutes', async (_, no) => {
    const now = vi.spyOn(Date, 'now').mockReturnValue(1000);
    let down = true;
    const { deps, urls } = shops({
      [PENGUIN]: () => picture(1),
      [NO_BOOK]: () => (down ? no() : picture(9)),
    });
    const questions = () => urls().filter((url) => url === NO_BOOK).length;
    expect(await penguin(deps)).toMatchObject({ kind: 'found', sure: false });
    down = false;
    now.mockReturnValue(1000 + PENGUIN_RETRY_MS - 1);
    expect(await penguin(deps)).toMatchObject({ kind: 'found', sure: false });
    expect(questions()).toBe(1);
    now.mockReturnValue(1000 + PENGUIN_RETRY_MS);
    expect(await penguin(deps)).toMatchObject({ kind: 'found', sure: true });
    expect(questions()).toBe(2);
  });

  it('a failed question is not repeated for the next books of an automatic run', async () => {
    // The first route that matches answers: the question's own comes first.
    const run = shops({
      [NO_BOOK]: () => status(500),
      'https://images.penguinrandomhouse.com/cover/': () => picture(1),
    });
    for (const isbn of [DUNE, '9780306406157', '9780547928227'])
      expect(await firstShopCover(isbn, run.deps)).toEqual({ kind: 'not-found' });
    expect(run.urls().filter((url) => url === NO_BOOK)).toHaveLength(1);
  });

  it('one question for searches at the same time', async () => {
    const { deps, urls } = shops({ [PENGUIN]: () => picture(1), [NO_BOOK]: () => picture(9) });
    const both = await Promise.all([penguin(deps), penguin(deps), penguin(deps)]);
    expect(both.map((a) => (a as { sure: boolean }).sure)).toEqual([true, true, true]);
    expect(urls().filter((url) => url === NO_BOOK)).toHaveLength(1);
  });

  it('a question given up by one search is asked by the next', async () => {
    let asked = 0;
    const { deps, urls } = shops({
      [PENGUIN]: () => picture(1),
      [NO_BOOK]: () => (asked++ === 0 ? 'hang' : picture(9)),
    });
    const stop = new AbortController();
    const first = all(DUNE, { ...deps, signal: stop.signal });
    await until(() => expect(asked).toBe(1));
    const second = penguin(deps);
    await until(() => expect(urls().filter((url) => url === PENGUIN)).toHaveLength(2));
    await settle(); // It asks no question of its own while the other is under way.
    expect(asked).toBe(1);
    stop.abort();
    expect(await first).toMatchObject({ penguin: { reason: 'aborted' } });
    expect(await second).toMatchObject({ kind: 'found', sure: true });
    expect(urls().filter((url) => url === NO_BOOK)).toHaveLength(2);
  });
});

describe('firstShopCover, for the automatic run', () => {
  it('asks the shops one after the other and takes the first', async () => {
    const { deps, urls } = shops({ [AMAZON]: () => picture(1), [CASA]: () => picture(2) });
    expect(await firstShopCover(DUNE, deps)).toMatchObject({ kind: 'found', width: 400 });
    expect(urls()).toEqual([AMAZON]);
  });

  it('a shop that fails or has a narrow picture has none', async () => {
    const { deps, urls } = shops({
      [AMAZON]: () => picture(1, 149, 220),
      [PENGUIN]: () => status(429),
      [CASA]: () => picture(2, 150, 220),
    });
    expect(await firstShopCover(DUNE, deps)).toMatchObject({ kind: 'found', width: 150 });
    expect(urls()).toEqual([AMAZON, PENGUIN, CASA]);
  });

  it('does not take a picture of Penguin that it is not sure of', async () => {
    const { deps } = shops({ [PENGUIN]: () => picture(1), [NO_BOOK]: () => status(500) });
    expect(await firstShopCover(DUNE, deps)).toEqual({ kind: 'not-found' });
  });

  it('never a placeholder', async () => {
    const { deps } = shops({
      [PENGUIN]: () => picture(MARK.penguinPlaceholder),
      [CASA]: () => picture(MARK.casaPlaceholder),
    });
    expect(await firstShopCover(DUNE, deps)).toEqual({ kind: 'not-found' });
  });

  it('asks nothing when not allowed, before every request', async () => {
    let allowed = true;
    const { deps, urls } = shops({
      [AMAZON]: () => {
        allowed = false;
        return status(404);
      },
    });
    expect(await firstShopCover(DUNE, { ...deps, allowed: () => allowed })).toEqual({
      kind: 'not-found',
    });
    expect(urls()).toEqual([AMAZON]);
  });

  it('an abort stops the request and starts no next one', async () => {
    const { deps, urls, asked } = shops({ [AMAZON]: () => 'hang' });
    const stop = new AbortController();
    const result = firstShopCover(DUNE, { ...deps, signal: stop.signal });
    await until(() => expect(asked).toHaveLength(1));
    stop.abort();
    expect(await result).toMatchObject({ kind: 'error', reason: 'aborted' });
    expect(asked[0]!.signal.aborted).toBe(true);
    expect(urls()).toEqual([AMAZON]);
  });
});
