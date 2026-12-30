// Phase 10, contract 9: "For later" on a suggestion and its Undo, over a real in-memory library
// (no network, no canvas: the download and the encoding are doubles).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BookFormat } from '../../../src/core/constants/enums/book-format';
import { BookStatus } from '../../../src/core/constants/enums/book-status';
import { createBackup } from '../../../src/core/helpers/backup/backup-export';
import { restoreBackup } from '../../../src/core/helpers/backup/backup-import';
import type { DiscoverBook } from '../../../src/logic/discover/contract';
import {
  addForLater,
  addSuggestionDeps,
  undoAdd,
  type AddSuggestionDeps,
} from '../../../src/logic/discover/add-suggestion';
import type {
  CoverDownloadResult,
  CoverTarget,
} from '../../../src/logic/open-library/download-cover';
import { Book } from '../../../src/model/book';
import { DartDateTime } from '../../../src/model/dart-date-time';
import { Repository } from '../../../src/resources/repository';
import { createAppStores } from '../../../src/ui/app-shell/app-stores';
import { memoryLibrary, type TestLibrary } from '../../helpers/library';

/** Stands in for the browser's `window`, whose `online` event a failed cover waits for. */
let browser: EventTarget;
beforeEach(() => vi.stubGlobal('window', (browser = new EventTarget())));
afterEach(() => vi.unstubAllGlobals());

const CLOCK = Date.UTC(2026, 11, 25, 10);
const COVER = new Uint8Array(600).fill(7);
const found = (width = 400, height = 600): CoverDownloadResult => ({
  kind: 'found',
  bytes: COVER,
  contentType: 'image/jpeg',
  width,
  height,
});

/** A catalogue book as the engine gives it. */
const suggestion = (fields: Partial<DiscoverBook> = {}): DiscoverBook => ({
  key: 'OL1W',
  title: 'The Salt Crown',
  author: 'Mira Holloway',
  year: 2011,
  pages: 420,
  genres: ['fantasy'],
  cover: { from: 'openlibrary', id: 101 },
  series: { name: 'The Salt Crown', number: 1 },
  work: 'OL1W',
  chart: null,
  own: null,
  reason: null,
  ...fields,
});

/** A book only Apple's chart knows. */
const charted = (fields: Partial<DiscoverBook> = {}): DiscoverBook =>
  suggestion({
    key: '9004',
    title: 'Paper Boats',
    author: 'Lucia Ferri',
    year: 2026,
    pages: null,
    cover: { from: 'apple', path: 'Publication/v4/aa/bb/cc/9004/cover.jpg' },
    series: null,
    work: null,
    chart: {
      id: '9004',
      rank: 4,
      was: null,
      days: 1,
      isbn: '9780000000019',
      publisher: 'Example House',
      released: '2026-11-10',
    },
    ...fields,
  });

interface Setup {
  lib: TestLibrary;
  repo: Repository;
  deps: AddSuggestionDeps;
  download: ReturnType<typeof vi.fn<AddSuggestionDeps['download']>>;
  stores: ReturnType<typeof createAppStores>;
}

async function setup(): Promise<Setup> {
  const lib = await memoryLibrary();
  const stores = createAppStores(lib, { storage: null, warn: () => undefined });
  const download = vi.fn<AddSuggestionDeps['download']>(() => Promise.resolve(found()));
  const deps: AddSuggestionDeps = {
    ...addSuggestionDeps(stores, lib),
    download,
    prepare: (c) => Promise.resolve({ bytes: c.bytes, blurHash: 'LHASH' }),
  };
  deps.defaults = () => ({
    status: BookStatus.forLater,
    bookFormat: stores.defaultFormat.getState().bookFormat,
    tags: stores.defaultTags.getState().tags,
    clock: () => CLOCK,
  });
  return { lib, repo: new Repository(lib), deps, download, stores };
}

function added(result: Awaited<ReturnType<typeof addForLater>>) {
  if (result.kind !== 'added') throw new Error(`Not added: ${result.kind}`);
  return result;
}

const coverFilesOf = (lib: TestLibrary) =>
  [...lib.covers.files.values()].flatMap((generation) => [...generation.keys()]);

const stored = (fields: Partial<ConstructorParameters<typeof Book>[0]> = {}) =>
  new Book({
    title: 'Other',
    author: 'Someone Else',
    status: BookStatus.read,
    readings: [],
    dateAdded: DartDateTime.parse('2026-01-01T10:00:00.000'),
    dateModified: DartDateTime.parse('2026-01-01T10:00:00.000'),
    ...fields,
  });

/** A promise with its resolvers, to hold a step of the cover job. */
function gate<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((a, b) => ((resolve = a), (reject = b)));
  return { promise, resolve, reject };
}

describe('addForLater', () => {
  it('adds a catalogue book for later with what is known, then stores its cover', async () => {
    const { repo, deps, lib, download, stores } = await setup();
    stores.defaultTags.getState().updateTag('to read');
    const events: unknown[] = [];
    lib.events.subscribe((e) => events.push(e));

    const result = added(await addForLater(suggestion(), deps, { description: ' Salt. ' }));
    const before = (await repo.getBook(result.id))!;
    expect(before).toMatchObject({
      title: 'The Salt Crown',
      author: 'Mira Holloway',
      status: BookStatus.forLater,
      olid: 'OL1W',
      publicationYear: 2011,
      pages: 420,
      series: 'The Salt Crown',
      seriesNumber: 1,
      description: 'Salt.',
      isbn: null,
      publisher: null,
      bookFormat: BookFormat.paperback,
      tags: 'to read',
      deleted: false,
      favourite: false,
      rating: null,
      readings: [],
    });
    expect(before.dateAdded.epochMs).toBe(CLOCK);
    expect(events).toHaveLength(1);

    expect(await result.cover).toBe('stored');
    expect(download).toHaveBeenCalledWith({ coverId: 101 }, expect.any(AbortSignal));
    const after = (await repo.getBook(result.id))!;
    expect(after.hasCover).toBe(true);
    expect(after.blurHash).toBe('LHASH');
    expect(await repo.readCover(result.id)).toEqual(COVER);
    expect(events).toHaveLength(2);
    expect(events).toMatchObject([
      { kind: 'books', ids: [result.id] },
      { kind: 'books', ids: [result.id] },
    ]);
  });

  it('takes the ISBN and publisher of a chart book, the ISBN only for e-books', async () => {
    const { repo, deps, stores, download } = await setup();
    const paper = added(await addForLater(charted(), deps));
    expect(await repo.getBook(paper.id)).toMatchObject({
      isbn: null,
      publisher: 'Example House',
      publicationYear: null, // the e-book's release day is not the year of the book
      pages: null,
      olid: null,
    });
    await paper.cover;
    expect(download).toHaveBeenLastCalledWith(
      { apple: 'Publication/v4/aa/bb/cc/9004/cover.jpg' },
      expect.any(AbortSignal),
    );

    stores.defaultFormat.getState().setBookFormat(BookFormat.ebook);
    const ebook = added(
      await addForLater(charted({ title: 'Other Boats', chart: charted().chart }), deps),
    );
    expect(await repo.getBook(ebook.id)).toMatchObject({
      isbn: '9780000000019',
      bookFormat: BookFormat.ebook,
    });
  });

  it('keeps texts within the limits of the form and free of the backup separator', async () => {
    const { repo, deps } = await setup();
    const authors = Array.from({ length: 20 }, (_, i) => `Author Number ${i}`).join(', ');
    const result = added(
      await addForLater(
        suggestion({
          title: `T${'x'.repeat(400)}`,
          author: authors,
          series: { name: 'A@@@@@@B', number: 2 },
        }),
        deps,
        { description: `@@@@@ ${'d'.repeat(60_000)}` },
      ),
    );
    const book = (await repo.getBook(result.id))!;
    expect(book.title).toHaveLength(255);
    expect(book.author.length).toBeLessThanOrEqual(255);
    expect(authors.startsWith(`${book.author}, `)).toBe(true); // cut between names
    expect(book.series).toBe('A@@@@B');
    expect(book.description!.length).toBeLessThanOrEqual(50_000);
    expect(book.description).not.toContain('@@@@@');
  });

  it('cuts no character in half at the limit of the description', async () => {
    const { repo, deps } = await setup();
    const result = added(
      await addForLater(suggestion({ cover: null }), deps, {
        description: `${'d'.repeat(49_999)}\u{1F600}`,
      }),
    );
    expect((await repo.getBook(result.id))!.description).toBe('d'.repeat(49_999));
  });

  it.each([
    ['the same work', { title: 'Another title', author: 'x', olid: 'OL1W' }],
    ['the same title and author', { title: 'the salt crown', author: 'Mira  Holloway' }],
    ['the title with its article and accents', { title: 'Salt Crown', author: 'M. Holloway' }],
    ['the author in the other order', { title: 'The Salt Crown', author: 'Holloway, Mira' }],
  ])('finds it in the library: %s', async (_, fields) => {
    const { repo, deps, download } = await setup();
    const id = await repo.insertBook(stored(fields));
    expect(await addForLater(suggestion(), deps)).toEqual({ kind: 'present', id });
    expect(await repo.getAllBooks()).toHaveLength(1);
    expect(download).not.toHaveBeenCalled();
  });

  it('finds a chart book by its ISBN, and the library copy that the engine saw', async () => {
    const { repo, deps } = await setup();
    const byIsbn = await repo.insertBook(stored({ isbn: '978-0-00-000001-9' }));
    expect(await addForLater(charted(), deps)).toEqual({ kind: 'present', id: byIsbn });
    const seen = await repo.insertBook(stored({ title: 'Barche di carta' }));
    const own = charted({
      chart: null,
      key: 'x',
      title: 'Nothing alike',
      own: { id: seen, status: BookStatus.read },
    });
    expect(await addForLater(own, deps)).toEqual({ kind: 'present', id: seen });
  });

  it('adds what only looks alike: another author, a longer title, a book in the trash', async () => {
    const { repo, deps } = await setup();
    await repo.insertBook(stored({ title: 'The Salt Crown', author: 'John Holloway' }));
    await repo.insertBook(stored({ title: 'The Salt Crown: The Glass Harbour', author: 'x' }));
    await repo.insertBook(
      stored({ title: 'The Salt Crown', author: 'Mira Holloway', deleted: true, olid: 'OL1W' }),
    );
    expect((await addForLater(suggestion(), deps)).kind).toBe('added');
    expect(await repo.getAllBooks()).toHaveLength(4);
  });

  it('two quick taps add the book once', async () => {
    const { repo, deps } = await setup();
    const [first, second] = await Promise.all([
      addForLater(suggestion(), deps),
      addForLater(suggestion(), deps),
    ]);
    expect(first.kind).toBe('added');
    expect(second).toEqual({ kind: 'present', id: (first as { id: number }).id });
    expect(await repo.getAllBooks()).toHaveLength(1);
  });

  it('two quick taps add a book without an author once too', async () => {
    const { repo, deps } = await setup();
    const results = await Promise.all([
      addForLater(charted({ author: '', chart: null, title: '?!' }), deps),
      addForLater(charted({ author: '', chart: null, title: '?!' }), deps),
    ]);
    expect(results.map((r) => r.kind)).toEqual(['added', 'present']);
    expect(await repo.getAllBooks()).toHaveLength(1);
  });

  it('a book without a cover needs no download', async () => {
    const { deps, download } = await setup();
    const result = added(await addForLater(suggestion({ cover: null }), deps));
    expect(await result.cover).toBe('none');
    expect(download).not.toHaveBeenCalled();
  });

  it.each<[string, CoverDownloadResult, 'none' | 'failed']>([
    ['there is none', { kind: 'not-found' }, 'none'],
    ['it only says "No image available"', found(60, 40), 'none'],
    ['offline', { kind: 'error', reason: 'network', offline: true }, 'failed'],
    ['the server fails', { kind: 'error', reason: 'server', offline: false }, 'failed'],
    ['not an image', { kind: 'error', reason: 'bad-data', offline: false }, 'failed'],
  ])('keeps the book when the cover cannot be had: %s', async (_, outcome, expected) => {
    const { repo, deps, download } = await setup();
    download.mockResolvedValue(outcome);
    const result = added(await addForLater(suggestion(), deps));
    expect(await result.cover).toBe(expected);
    expect((await repo.getBook(result.id))!.hasCover).toBe(false);
  });

  it('never rejects: a download, the encoding or the storage can fail', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const { repo, deps, lib, download } = await setup();
    download.mockRejectedValueOnce(new Error('boom'));
    const one = added(await addForLater(suggestion(), deps));
    expect(await one.cover).toBe('failed');

    deps.prepare = () => Promise.reject(new Error('no canvas'));
    const two = added(await addForLater(charted(), deps));
    expect(await two.cover).toBe('failed');

    deps.prepare = (c) => Promise.resolve({ bytes: c.bytes, blurHash: null });
    lib.covers.failWritesAfter = 0; // the storage is full
    const three = added(await addForLater(charted({ title: 'Third', chart: null }), deps));
    expect(await three.cover).toBe('failed');
    expect((await repo.getAllBooks()).map((b) => b.hasCover)).toEqual([false, false, false]);
    warn.mockRestore();
  });

  it('does not overwrite a cover the reader set meanwhile, nor a changed book', async () => {
    const { repo, deps, download } = await setup();
    const held = gate<CoverDownloadResult>();
    download.mockReturnValue(held.promise);
    const mine = added(await addForLater(suggestion(), deps));
    const own = new Uint8Array(700).fill(1);
    await repo.saveCovers(new Map([[mine.id, { bytes: own, blurHash: 'own' }]]));
    held.resolve(found());
    expect(await mine.cover).toBe('none');
    expect(await repo.readCover(mine.id)).toEqual(own);
  });

  it('gives a changed title its cover, not a changed work or ISBN', async () => {
    const { repo, deps, download } = await setup();
    const held = gate<CoverDownloadResult>();
    download.mockReturnValue(held.promise);
    const one = added(await addForLater(suggestion(), deps));
    const two = added(await addForLater(charted({ work: 'OL2W', key: 'OL2W' }), deps));
    const [first, second] = [(await repo.getBook(one.id))!, (await repo.getBook(two.id))!];
    await repo.updateBook(first.copyWith({ title: 'Renamed' }));
    await repo.updateBook(second.copyWith({ olid: 'OL3W' }));
    held.resolve(found());
    expect(await one.cover).toBe('stored');
    expect(await two.cover).toBe('none');
  });

  it('drops the cover of a book that is deleted or restored away meanwhile', async () => {
    const { repo, deps, lib, download } = await setup();
    const held = gate<CoverDownloadResult>();
    download.mockReturnValue(held.promise);
    const gone = added(await addForLater(suggestion(), deps));
    await repo.deleteBooksAndCovers(new Set([gone.id]));
    held.resolve(found());
    expect(await gone.cover).toBe('none');
    expect(coverFilesOf(lib)).toEqual([]);

    const again = gate<CoverDownloadResult>();
    download.mockReturnValue(again.promise);
    const before = added(await addForLater(suggestion(), deps));
    await restoreBackup(lib, (await createBackup(lib)).bytes);
    again.resolve(found());
    expect(await before.cover).toBe('none');
    expect((await repo.getAllBooks()).map((b) => b.hasCover)).toEqual([false]);
    expect(coverFilesOf(lib)).toEqual([]);
  });
});

describe('undoAdd', () => {
  it('takes back the book at once, while the cover is on its way, and nothing is left', async () => {
    const { repo, deps, lib, download } = await setup();
    const held = gate<CoverDownloadResult>();
    let signal: AbortSignal | undefined;
    download.mockImplementation((_, s) => {
      signal = s;
      return held.promise;
    });
    const events: unknown[] = [];
    lib.events.subscribe((e) => events.push(e));
    const result = added(await addForLater(suggestion(), deps));
    expect(await undoAdd(result.id, deps)).toBe('removed');
    expect(signal!.aborted).toBe(true);
    held.resolve(found()); // too late
    expect(await result.cover).toBe('none');
    expect(await repo.getAllBooks()).toEqual([]);
    expect(coverFilesOf(lib)).toEqual([]);
    expect(events).toHaveLength(2);
    expect(await lib.db.select('SELECT * FROM web_covers')).toEqual([]);
  });

  it('takes back the book and its cover once the cover is stored', async () => {
    const { repo, deps, lib } = await setup();
    const result = added(await addForLater(suggestion(), deps));
    expect(await result.cover).toBe('stored');
    expect(coverFilesOf(lib)).toHaveLength(1);
    expect(await undoAdd(result.id, deps)).toBe('removed');
    expect(await repo.getAllBooks()).toEqual([]);
    expect(coverFilesOf(lib)).toEqual([]);
    expect(await undoAdd(result.id, deps)).toBe('missing');
  });

  it('works at every moment of the cover job', async () => {
    for (const moment of ['prepare', 'write'] as const) {
      const { repo, deps, lib, download } = await setup();
      const held = gate<void>();
      const reached = gate<void>();
      download.mockResolvedValue(found());
      if (moment === 'prepare') {
        deps.prepare = async (c) => {
          reached.resolve();
          await held.promise;
          return { bytes: c.bytes, blurHash: 'x' };
        };
      } else {
        const write = deps.repo.setCoverIfStillMissing;
        deps.repo = {
          write: deps.repo.write.bind(deps.repo),
          setCoverIfStillMissing: async (...args) => {
            reached.resolve();
            await held.promise;
            return write(...args);
          },
        };
      }
      const result = added(await addForLater(suggestion(), deps));
      await reached.promise;
      expect(await undoAdd(result.id, deps), moment).toBe('removed');
      held.resolve();
      expect(await result.cover, moment).toBe('none');
      expect(await repo.getAllBooks(), moment).toEqual([]);
      expect(coverFilesOf(lib), moment).toEqual([]);
    }
  });

  it('two Undos at once remove it once', async () => {
    const { deps } = await setup();
    const result = added(await addForLater(suggestion(), deps));
    const both = await Promise.all([undoAdd(result.id, deps), undoAdd(result.id, deps)]);
    expect(both).toEqual(['removed', 'missing']);
  });

  it('can take back the latest twenty, not more', async () => {
    const { deps } = await setup();
    const ids: number[] = [];
    for (let i = 0; i < 21; i++) {
      const book = suggestion({ title: `Book ${i}`, work: `OL${i + 1}W`, cover: null });
      ids.push(added(await addForLater(book, deps)).id);
    }
    expect(await undoAdd(ids[0]!, deps)).toBe('changed');
    expect(await undoAdd(ids[1]!, deps)).toBe('removed');
  });

  it('works with deps made again for the same library', async () => {
    const { deps, lib, stores } = await setup();
    const result = added(await addForLater(suggestion({ cover: null }), deps));
    expect(await undoAdd(result.id, addSuggestionDeps(stores, lib))).toBe('removed');
  });

  it.each<[string, (book: Book, repo: Repository) => Promise<unknown>]>([
    ['its title', (b, r) => r.updateBook(b.copyWith({ title: 'Mine' }))],
    ['its list', (b, r) => r.updateBook(b.copyWith({ status: BookStatus.inProgress }))],
    ['the favourite star', (b, r) => r.updateBook(b.copyWith({ favourite: true }))],
    ['a move to the trash', (b, r) => r.bulkSetDeleted(new Set([b.id!]), true)],
    [
      'a cover of their own',
      (b, r) =>
        r.saveCovers(new Map([[b.id!, { bytes: new Uint8Array(600).fill(9), blurHash: null }]])),
    ],
    ['removing its cover', (b, r) => r.updateBookWithCover(b, { kind: 'remove' })],
  ])('keeps a book whose reader changed %s', async (_, change) => {
    const { repo, deps } = await setup();
    const result = added(await addForLater(suggestion(), deps));
    await result.cover;
    await change((await repo.getBook(result.id))!, repo);
    expect(await undoAdd(result.id, deps)).toBe('changed');
    expect(await repo.getBook(result.id)).not.toBeNull();
  });

  it('keeps the book and lets the cover come when it was changed before the cover', async () => {
    const { repo, deps, download } = await setup();
    const held = gate<CoverDownloadResult>();
    download.mockReturnValue(held.promise);
    const result = added(await addForLater(suggestion(), deps));
    const book = (await repo.getBook(result.id))!;
    await repo.updateBook(book.copyWith({ favourite: true }));
    expect(await undoAdd(result.id, deps)).toBe('changed');
    held.resolve(found());
    expect(await result.cover).toBe('stored');
  });

  it('ignores what a computed blurhash adds', async () => {
    const { deps, lib } = await setup();
    const result = added(await addForLater(suggestion({ cover: null }), deps));
    lib.sql.select('UPDATE booksTable SET blur_hash = ? WHERE id = ?', ['late', result.id]);
    expect(await undoAdd(result.id, deps)).toBe('removed');
  });

  it('takes nothing back after a restore, even of the same book', async () => {
    const { repo, deps, lib } = await setup();
    const result = added(await addForLater(suggestion(), deps));
    await result.cover;
    await restoreBackup(lib, (await createBackup(lib)).bytes);
    expect(await undoAdd(result.id, deps)).toBe('changed');
    expect(await repo.getAllBooks()).toHaveLength(1);
  });

  it('knows nothing of a book it did not add', async () => {
    const { repo, deps } = await setup();
    const id = await repo.insertBook(stored());
    expect(await undoAdd(id, deps)).toBe('changed');
    expect(await undoAdd(id + 1, deps)).toBe('missing');
    expect(await repo.getAllBooks()).toHaveLength(1);
  });
});

describe('a cover that had no connection', () => {
  const OFFLINE: CoverDownloadResult = { kind: 'error', reason: 'network', offline: true };
  const reconnect = () => browser.dispatchEvent(new Event('online'));
  /** Time enough for a retry that must not happen. */
  const settle = () => new Promise((resolve) => setTimeout(resolve, 20));
  const offlineOnce = async () => {
    const all = await setup();
    all.download.mockResolvedValueOnce(OFFLINE);
    const result = added(await addForLater(charted(), all.deps));
    expect(await result.cover).toBe('failed'); // at once: nothing has reconnected
    return { ...all, id: result.id };
  };

  it('comes when the connection does, and the book can still be taken back', async () => {
    const { repo, deps, download, lib, id } = await offlineOnce();
    expect((await repo.getBook(id))!.hasCover).toBe(false);
    const events: unknown[] = [];
    lib.events.subscribe((event) => events.push(event));
    reconnect();
    await vi.waitFor(async () => expect((await repo.getBook(id))!.hasCover).toBe(true));
    expect(events).toEqual([expect.objectContaining({ kind: 'books', ids: [id] })]);
    expect(download).toHaveBeenCalledTimes(2);
    expect(await undoAdd(id, deps)).toBe('removed');
    expect(coverFilesOf(lib)).toEqual([]);
  });

  it('is tried once more, not for ever', async () => {
    const { repo, download, id } = await offlineOnce();
    download.mockResolvedValueOnce(OFFLINE);
    reconnect();
    await vi.waitFor(() => expect(download).toHaveBeenCalledTimes(2));
    await settle();
    reconnect();
    await settle();
    expect(download).toHaveBeenCalledTimes(2);
    expect((await repo.getBook(id))!.hasCover).toBe(false);
  });

  it('is waited for too when the browser says it is offline', async () => {
    vi.stubGlobal('navigator', { onLine: false });
    const { deps, download } = await setup();
    download.mockResolvedValueOnce({ kind: 'error', reason: 'timeout', offline: false });
    const result = added(await addForLater(charted(), deps));
    expect(await result.cover).toBe('failed');
    reconnect();
    await vi.waitFor(() => expect(download).toHaveBeenCalledTimes(2));
  });

  it('is not waited for when something else failed', async () => {
    const { deps, download } = await setup();
    download.mockResolvedValueOnce({ kind: 'error', reason: 'server', offline: false });
    const result = added(await addForLater(charted(), deps));
    expect(await result.cover).toBe('failed');
    reconnect();
    await settle();
    expect(download).toHaveBeenCalledTimes(1);
  });

  it('is waited for no more once the book is taken back', async () => {
    const { deps, download, id } = await offlineOnce();
    expect(await undoAdd(id, deps)).toBe('removed');
    reconnect();
    await settle();
    expect(download).toHaveBeenCalledTimes(1);
  });

  it('is still waited for when the book was kept, and leaves another cover alone', async () => {
    const { repo, deps, download, id } = await offlineOnce();
    const own = new Uint8Array(600).fill(9);
    await repo.saveCovers(new Map([[id, { bytes: own, blurHash: null }]]));
    expect(await undoAdd(id, deps)).toBe('changed');
    reconnect();
    await vi.waitFor(() => expect(download).toHaveBeenCalledTimes(2));
    await settle();
    expect(await repo.readCover(id)).toEqual(own);
  });

  it.each(['before', 'after'])(
    'is waited for no more when the book leaves the latest twenty %s the failure',
    async (when) => {
      const { deps, download } = await setup();
      const held = gate<CoverDownloadResult>();
      download.mockReturnValueOnce(held.promise);
      const first = added(await addForLater(charted(), deps));
      const addTwenty = async () => {
        for (let i = 0; i < 20; i++) {
          const book = suggestion({ title: `Book ${i}`, work: `OL${i + 1}W`, cover: null });
          await addForLater(book, deps);
        }
      };
      if (when === 'before') await addTwenty();
      held.resolve(OFFLINE);
      expect(await first.cover).toBe('failed');
      if (when === 'after') await addTwenty();
      reconnect();
      await settle();
      expect(download).toHaveBeenCalledTimes(1);
    },
  );
});

describe('addSuggestionDeps', () => {
  it('reads the preferences when the reader acts', async () => {
    const lib = await memoryLibrary();
    const stores = createAppStores(lib, { storage: null, warn: () => undefined });
    const deps = addSuggestionDeps(stores, lib);
    stores.defaultFormat.getState().setBookFormat(BookFormat.audiobook);
    expect(deps.defaults()).toMatchObject({
      status: BookStatus.forLater,
      bookFormat: BookFormat.audiobook,
    });
    expect(deps.download).toBeTypeOf('function');
  });

  it('downloads with the signal it is given', async () => {
    const lib = await memoryLibrary();
    const stores = createAppStores(lib, { storage: null, warn: () => undefined });
    const { download } = addSuggestionDeps(stores, lib);
    const target: CoverTarget = { coverId: 1 };
    const abort = new AbortController();
    abort.abort();
    await expect(download(target, abort.signal)).resolves.toMatchObject({
      kind: 'error',
      reason: 'aborted',
    });
  });
});
