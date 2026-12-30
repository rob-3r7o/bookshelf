// "Download missing covers" with the shops switched on (plans/phase-11.md, decision 4): the real
// run, a real library in memory and made-up answers, with everything that can happen while a shop is
// being asked.
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { restoreBackup } from '../../../src/core/helpers/backup/backup-import';
import { BookStatus } from '../../../src/core/constants/enums/book-status';
import { withShops } from '../../../src/logic/covers/missing-shop-download';
import { forgetPenguinAnswer } from '../../../src/logic/covers/shop-covers';
import {
  startMissingCovers,
  type MissingCoversProgress,
} from '../../../src/logic/download-missing-covers';
import { createMissingCoversStore } from '../../../src/logic/missing-covers-store';
import { downloadCover } from '../../../src/logic/open-library/download-cover';
import { Book } from '../../../src/model/book';
import { DartDateTime } from '../../../src/model/dart-date-time';
import { OpenLibraryService } from '../../../src/resources/open-library-service';
import { Repository } from '../../../src/resources/repository';
import { undoImport } from '../../../src/resources/undo-import';
import { memoryLibrary } from '../../helpers/library';
import { bookEntry, makeBackup } from '../../helpers/synthetic-backup';
import {
  decode,
  digest,
  fakeFetch,
  MARK,
  picture,
  settle,
  status,
  until,
  type Answer,
} from './helpers';

beforeEach(forgetPenguinAnswer);
const open: (() => void)[] = [];
afterEach(() => open.splice(0).forEach((close) => close()));

const OL_ISBN = 'https://covers.openlibrary.org/b/isbn/';
const AMAZON = 'https://m.media-amazon.com/';
const PENGUIN = 'https://images.penguinrandomhouse.com/';
const CASA = 'https://imagessl3.casadellibro.com/';
const SHOP = /amazon|penguin|casadellibro/;

const isbns = ['9780441013593', '9780306406157', '9780547928227'];
const at = DartDateTime.parse('2026-01-01T00:00:00.000');

function theSwitch(on: boolean) {
  let value = on;
  const listeners = new Set<() => void>();
  return {
    on: () => value,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    turn(next: boolean) {
      value = next;
      listeners.forEach((listener) => listener());
    },
    listeners,
  };
}

async function setup(
  routes: Record<string, () => Answer | Promise<Answer>>,
  { on = true, books = 1 } = {},
) {
  const lib = await memoryLibrary();
  const repo = new Repository(lib);
  // As an import writes them, so that it can be undone.
  const ids = await repo.importAdditionalBooks(
    isbns.slice(0, books).map(
      (isbn, i) =>
        new Book({
          title: `Book ${i}`,
          author: 'A',
          status: BookStatus.read,
          readings: [],
          dateAdded: at,
          dateModified: at,
          isbn,
        }),
    ),
  );
  const net = fakeFetch(routes);
  const service = new OpenLibraryService({ fetch: net.fetch });
  const shops = theSwitch(on);
  const download = withShops(
    (target, signal) => downloadCover(target, { service, signal, decode }),
    shops,
    { fetch: net.fetch, decode, digest },
  );
  const deps = {
    repo,
    events: lib.events,
    connectivity: { isOnline: true, subscribe: () => () => undefined },
    download,
    prepare: (c: { bytes: Uint8Array }) => Promise.resolve({ bytes: c.bytes, blurHash: 'x' }),
    concurrency: 1,
  };
  let last: Readonly<MissingCoversProgress> | undefined;
  const run = () => {
    const started = startMissingCovers(deps, { onProgress: (now) => (last = now) });
    open.push(() => started.cancel());
    return started;
  };
  const covers = () =>
    lib.sql.select('SELECT has_cover FROM booksTable ORDER BY id').map((r) => r.has_cover);
  const toShops = () => net.urls().filter((url) => SHOP.test(url));
  /** The first request to a shop is under way. */
  const toAShop = () => until(() => expect(toShops()).toHaveLength(1));
  const progress = () => last;
  return { lib, repo, ids, net, shops, deps, run, progress, covers, toShops, toAShop };
}

describe('the switch off', () => {
  it('asks no shop', async () => {
    const t = await setup({}, { on: false });
    expect(await t.run().done).toMatchObject({ notFound: 1, found: 0 });
    expect(t.toShops()).toEqual([]);
  });
});

describe('the switch on', () => {
  it('asks the shops only after Open Library said it has no cover for the ISBN', async () => {
    const t = await setup({
      [OL_ISBN]: () => status(404),
      [PENGUIN]: () => status(404),
      [CASA]: () => picture(1),
    });
    expect(await t.run().done).toMatchObject({ found: 1, notFound: 0 });
    expect(t.net.urls().map((url) => new URL(url).hostname)).toEqual([
      'covers.openlibrary.org',
      'm.media-amazon.com',
      'images.penguinrandomhouse.com',
      'imagessl3.casadellibro.com',
    ]);
    expect(t.covers()).toEqual([1]);
  });

  it('asks none when Open Library has the cover', async () => {
    const t = await setup({ [OL_ISBN]: () => picture(3) });
    expect(await t.run().done).toMatchObject({ found: 1 });
    expect(t.toShops()).toEqual([]);
  });

  it.each(['offline', 'server'] as const)(
    "asks none when Open Library's answer is a failure (%s)",
    async (how) => {
      const t = await setup({ [OL_ISBN]: () => (how === 'offline' ? 'offline' : status(500)) });
      await t.run().done;
      expect(t.toShops()).toEqual([]);
    },
  );

  it('never stores a placeholder, and a failing shop never pauses the run', async () => {
    const t = await setup(
      {
        [AMAZON]: () => 'offline',
        [PENGUIN]: () => picture(MARK.penguinPlaceholder),
        [CASA]: () => picture(MARK.casaPlaceholder),
      },
      { books: 3 },
    );
    const run = t.run();
    expect(await run.done).toMatchObject({ notFound: 3, failed: 0, found: 0, wait: null });
    expect(t.covers()).toEqual([0, 0, 0]);
  });

  it('turned off in the middle: the request is given up, the book has no cover', async () => {
    const t = await setup({ [AMAZON]: () => 'hang' }, { books: 2 });
    const run = t.run();
    await t.toAShop();
    t.shops.turn(false);
    expect(await run.done).toMatchObject({ notFound: 2, found: 0, ended: 'finished' });
    expect(t.net.asked.find((a) => SHOP.test(a.url))!.signal.aborted).toBe(true);
    // No next shop, and none for the next book.
    expect(t.toShops()).toHaveLength(1);
    expect(t.shops.listeners.size).toBe(0);
  });

  it('turned on in the middle: asked for the books still to come', async () => {
    const t = await setup(
      { [OL_ISBN]: () => status(404), [CASA]: () => picture(1) },
      { on: false },
    );
    t.shops.turn(true);
    expect(await t.run().done).toMatchObject({ found: 1 });
  });

  it.each(['cancel', 'restore'] as const)(
    '%s during a shop request: aborted, no next shop, nothing written',
    async (how) => {
      const t = await setup({ [AMAZON]: () => 'hang' }, { books: 2 });
      const run = t.run();
      await t.toAShop();
      if (how === 'cancel') run.cancel();
      else await restoreBackup(t.lib, makeBackup({ books: [bookEntry(1, { isbn: isbns[0]! })] }));
      expect(await run.done).toMatchObject({
        ended: how === 'cancel' ? 'cancelled' : 'restored',
        found: 0,
      });
      await settle();
      expect(t.net.asked.find((a) => SHOP.test(a.url))!.signal.aborted).toBe(true);
      expect(t.toShops()).toHaveLength(1);
      expect(t.covers()).not.toContain(1);
      expect(t.shops.listeners.size).toBe(0);
    },
  );

  it('an import undone during a shop request: its books leave the run, nothing written', async () => {
    let answer: (a: Answer) => void = () => {};
    const t = await setup(
      { [AMAZON]: () => new Promise<Answer>((resolve) => (answer = resolve)) },
      { books: 2 },
    );
    const run = t.run();
    await t.toAShop();
    expect(await undoImport(t.lib, t.ids[0]!)).toEqual({ removed: 2, kept: 0 });
    answer(picture(1));
    expect(await run.done).toMatchObject({ total: 0, found: 0, ended: 'finished' });
    expect(t.covers()).toEqual([]);
    // The other book of the import is not asked for.
    expect(t.toShops()).toHaveLength(1);
  });

  it("pauses at Open Library's limit as before, and goes on to the shops", async () => {
    let limited = true;
    const t = await setup(
      {
        [OL_ISBN]: () => status(limited ? 403 : 404),
        [CASA]: () => picture(1),
      },
      { books: 2 },
    );
    const run = t.run();
    await until(() => expect(t.progress()?.wait).toMatchObject({ reason: 'throttled' }));
    // Nothing is asked of a shop for a book Open Library has not answered about.
    expect(t.toShops()).toEqual([]);
    limited = false;
    run.continueNow();
    expect(await run.done).toMatchObject({ found: 2, notFound: 0 });
  });

  it('books imported during a shop request join the run and are asked the same way', async () => {
    let answer: (a: Answer) => void = () => {};
    let held = false;
    const t = await setup({
      [AMAZON]: () => {
        if (held) return status(404);
        held = true;
        return new Promise<Answer>((resolve) => (answer = resolve));
      },
      [CASA]: () => picture(1),
    });
    const store = createMissingCoversStore(t.lib.events, () => Promise.resolve(t.deps));
    store.getState().start();
    await t.toAShop();
    const added = await t.repo.importAdditionalBooks([
      new Book({
        title: 'Imported',
        author: 'A',
        status: BookStatus.read,
        readings: [],
        dateAdded: at,
        dateModified: at,
        isbn: isbns[1]!,
      }),
    ]);
    store.getState().addImported(added);
    answer(status(404));
    await expect.poll(() => store.getState().phase).toBe('finished');
    // Penguin has none and Casa del Libro gives both their picture.
    expect(store.getState().progress).toMatchObject({ total: 2, found: 2 });
  });
});
