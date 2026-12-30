// "Find missing genres": which books are asked for and how, what is suggested, and what a save writes.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { withLibraryLock } from '../../src/core/helpers/backup/backup-general';
import { restoreBackup } from '../../src/core/helpers/backup/backup-import';
import { BookStatus } from '../../src/core/constants/enums/book-status';
import { THROTTLE_WAIT_MS } from '../../src/logic/lookup-run';
import {
  expectedRequests,
  listGenreless,
  saveProposals,
  startMissingGenres,
  type GenreProposal,
  type MissingGenresDeps,
  LAST_REQUEST_KEY,
  turnAmongTabs,
} from '../../src/logic/missing-genres';
import { createMissingGenres } from '../../src/logic/missing-genres-store';
import { Book } from '../../src/model/book';
import type { BookGenre } from '../../src/model/book-genre';
import { DartDateTime } from '../../src/model/dart-date-time';
import type { LibraryEvent } from '../../src/resources/library-events';
import { OpenLibraryService } from '../../src/resources/open-library-service';
import { Repository } from '../../src/resources/repository';
import { memoryLibrary, type TestLibrary } from '../helpers/library';
import { bookEntry, makeBackup } from '../helpers/synthetic-backup';

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const d = DartDateTime.parse('2026-01-01T00:00:00.000');
const book = (title: string, more: Partial<ConstructorParameters<typeof Book>[0]> = {}) =>
  new Book({
    title,
    author: 'A',
    status: BookStatus.read,
    readings: [],
    dateAdded: d,
    dateModified: d,
    ...more,
  });

const ISBN = '9780306406157';
const FANTASY = { subjects: ['Fantasy fiction'] };
const CRIME = { subjects: ['Detective and mystery stories'] };
const NOTHING = { subjects: ['Accessible book'] };
const inWork = (work: string, more: object = {}) => ({
  works: [{ key: `/works/${work}` }],
  ...more,
});

/** Open Library with these answers by path; a number is a status, `Error` a lost connection. */
function openLibrary(answers: Record<string, object | number | Error>) {
  const asked: string[] = [];
  const service = new OpenLibraryService({
    fetch: (input) => {
      const { pathname } = new URL(input as string);
      asked.push(pathname);
      const answer = answers[pathname] ?? 404;
      if (answer instanceof Error) return Promise.reject(new TypeError('Failed to fetch'));
      return Promise.resolve(
        typeof answer === 'number'
          ? new Response('', { status: answer })
          : new Response(JSON.stringify(answer), { status: 200 }),
      );
    },
  });
  return { asked, service, answers };
}

async function setup(books: Book[]) {
  const lib = await memoryLibrary();
  const repo = new Repository(lib);
  const ids = books.length > 0 ? await repo.insertBooks(books) : [];
  const events: LibraryEvent[] = [];
  lib.events.subscribe((event) => void events.push(event));
  return { lib, repo, ids, events };
}

const depsOf = (
  lib: TestLibrary,
  service: OpenLibraryService,
  more: Partial<MissingGenresDeps> = {},
): MissingGenresDeps => ({
  events: lib.events,
  connectivity: { isOnline: true, subscribe: () => () => undefined },
  list: (ids) => listGenreless(lib, ids),
  service,
  answers: new Map(),
  onFound: () => undefined,
  gapMs: 0,
  ...more,
});

async function find(lib: TestLibrary, service: OpenLibraryService) {
  const found: GenreProposal[] = [];
  const result = await startMissingGenres(
    depsOf(lib, service, { onFound: (each) => found.push(each) }),
  ).done;
  return { found: found.map((each) => [each.book.id, each.genres]), result, proposals: found };
}

const genresOf = (lib: TestLibrary, id: number) =>
  lib.sql.select('SELECT bs_genres FROM booksTable WHERE id = ?', [id])[0]!.bs_genres;
const setGenres = (lib: TestLibrary, id: number, raw: string | null) =>
  lib.sql.exec('UPDATE booksTable SET bs_genres = ? WHERE id = ?', [raw, id]);

describe('the books that are asked for', () => {
  it('have no genre and are not in the trash; damaged genres are left alone', async () => {
    const { lib, ids } = await setup([
      book('Plain', { olid: 'OL1W', pages: 90 }),
      book('Has one', { genres: ['g:crime'] }),
      book('In the trash', { deleted: true }),
      book('Damaged'),
      book('Emptied'),
    ]);
    setGenres(lib, ids[3]!, '["g:cri');
    setGenres(lib, ids[4]!, '[]');
    const listed = await listGenreless(lib);
    expect(listed.map((each) => each.id)).toEqual([ids[0], ids[4]]);
    expect(listed[0]).toMatchObject({ olid: 'OL1W', isbn: null, pages: 90 });
    expect((await listGenreless(lib, [ids[4]!])).map((each) => each.id)).toEqual([ids[4]]);
  });

  it('are counted with the requests they take', async () => {
    const { lib } = await setup([
      book('Work', { olid: 'OL1W' }),
      book('Edition', { olid: 'OL2M' }),
      book('ISBN', { isbn: ISBN }),
      book('Nothing', { isbn: 'unknown' }),
    ]);
    expect(expectedRequests(await listGenreless(lib))).toEqual({ books: 3, requests: 5 });
  });
});

describe('a run', () => {
  it('asks by the work, the edition or else the ISBN, never by the title, and writes nothing', async () => {
    const { lib, ids, events } = await setup([
      book('Work', { olid: 'OL1W', isbn: ISBN }),
      book('Edition', { olid: 'OL2M', isbn: ISBN }),
      book('ISBN', { isbn: '978-0-306-40615-7' }),
      book('No way to ask'),
    ]);
    const { service, asked } = openLibrary({
      '/works/OL1W.json': FANTASY,
      '/books/OL2M.json': inWork('OL2W'),
      '/works/OL2W.json': CRIME,
      [`/isbn/${ISBN}.json`]: inWork('OL3W'),
      '/works/OL3W.json': NOTHING,
    });
    const { found, result } = await find(lib, service);
    expect(asked).toEqual([
      '/works/OL1W.json',
      '/books/OL2M.json',
      '/works/OL2W.json',
      `/isbn/${ISBN}.json`,
      '/works/OL3W.json',
    ]);
    expect(found).toEqual([
      [ids[0], ['g:fantasy']],
      [ids[1], ['g:crime']],
    ]);
    expect(result).toMatchObject({
      ended: 'finished',
      total: 4,
      found: 2,
      notFound: 1,
      skipped: 1,
    });
    expect(events).toEqual([]);
    for (const id of ids) expect(genresOf(lib, id)).toBeNull();
  });

  it('takes the genres of the edition when its work has none, and the ISBN when the id is unknown', async () => {
    const { lib, ids } = await setup([
      book('Own subjects', { olid: 'OL2M' }),
      book('Unknown work', { olid: 'OL9W', isbn: ISBN }),
      book('Unknown edition', { olid: 'OL9M' }),
    ]);
    const { service } = openLibrary({
      '/books/OL2M.json': inWork('OL2W', FANTASY),
      '/works/OL2W.json': NOTHING,
      [`/isbn/${ISBN}.json`]: inWork('OL3W'),
      '/works/OL3W.json': CRIME,
    });
    const { found, result } = await find(lib, service);
    expect(found).toEqual([
      [ids[0], ['g:fantasy']],
      [ids[1], ['g:crime']],
    ]);
    expect(result.notFound).toBe(1);
  });

  it('suggests four genres at most', async () => {
    const { lib } = await setup([book('Many', { olid: 'OL1W' })]);
    const { service } = openLibrary({
      '/works/OL1W.json': {
        subjects: [
          'Fantasy fiction',
          'Science fiction',
          'Detective and mystery stories',
          'Horror tales',
          'Love stories',
          'Poetry',
          'Philosophy',
        ],
      },
    });
    const { proposals } = await find(lib, service);
    expect(proposals[0]!.genres.length).toBeGreaterThan(1);
    expect(proposals[0]!.genres.length).toBeLessThanOrEqual(4);
  });

  it('asks for a work once, however many books are of it', async () => {
    const { lib, ids } = await setup([
      book('One', { olid: 'OL1W' }),
      book('Two', { olid: 'OL1W' }),
      book('Three', { olid: 'OL2M' }),
    ]);
    const { service, asked } = openLibrary({
      '/works/OL1W.json': FANTASY,
      '/books/OL2M.json': inWork('OL1W'),
    });
    const { found } = await find(lib, service);
    expect(asked).toEqual(['/works/OL1W.json', '/books/OL2M.json']);
    expect(found.map(([id]) => id)).toEqual(ids);
  });

  it('sends one request at a time, a second apart, and stops at once', async () => {
    const { lib } = await setup([1, 2, 3].map((n) => book(`Book ${n}`, { olid: `OL${n}W` })));
    const { service, asked } = openLibrary({});
    vi.useFakeTimers();
    const run = startMissingGenres(depsOf(lib, service, { gapMs: 1_000 }));
    await vi.advanceTimersByTimeAsync(900);
    expect(asked).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(1_000);
    expect(asked).toHaveLength(2);
    run.cancel();
    await expect(run.done).resolves.toMatchObject({ ended: 'cancelled', done: 2 });
    await vi.advanceTimersByTimeAsync(5_000);
    expect(asked).toHaveLength(2);
  });

  it('waits when Open Library refuses, and goes on with the same book', async () => {
    const { lib } = await setup([book('Edition', { olid: 'OL2M' })]);
    const mock = openLibrary({ '/books/OL2M.json': inWork('OL2W'), '/works/OL2W.json': 429 });
    vi.useFakeTimers();
    const waits: unknown[] = [];
    const run = startMissingGenres(depsOf(lib, mock.service), {
      onProgress: ({ wait }) => wait && waits.push(wait.reason),
    });
    await vi.advanceTimersByTimeAsync(1_000);
    expect(waits).toEqual(['throttled']);
    mock.answers['/works/OL2W.json'] = CRIME;
    await vi.advanceTimersByTimeAsync(THROTTLE_WAIT_MS);
    await expect(run.done).resolves.toMatchObject({ ended: 'finished', found: 1, failed: 0 });
    // The edition had answered already.
    expect(mock.asked).toEqual(['/books/OL2M.json', '/works/OL2W.json', '/works/OL2W.json']);
  });

  it.each([500, new Error('no connection')])(
    'takes what the edition says when the work cannot be had: %s',
    async (answer) => {
      const { lib } = await setup([book('Edition', { olid: 'OL2M' })]);
      const edition = { ...inWork('OL2W'), subjects: ['Fantasy fiction', 'Dragons'] };
      const { service } = openLibrary({ '/books/OL2M.json': edition, '/works/OL2W.json': answer });
      const { result, proposals } = await find(lib, service);
      expect(result).toMatchObject({ found: 1, failed: 0 });
      expect(proposals[0]!.genres).toEqual(['g:fantasy']);
    },
  );

  it('counts a server error as failed', async () => {
    const { lib } = await setup([book('Broken', { olid: 'OL1W' }), book('Fine', { olid: 'OL2W' })]);
    const { service } = openLibrary({ '/works/OL1W.json': 500, '/works/OL2W.json': FANTASY });
    expect((await find(lib, service)).result).toMatchObject({ failed: 1, found: 1 });
  });
});

describe('the turns of several tabs', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('are a second apart together, and end with the run that waits', async () => {
    const kept = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => kept.get(key) ?? null,
      setItem: (key: string, value: string) => void kept.set(key, value),
    });
    let queue: Promise<unknown> = Promise.resolve();
    vi.stubGlobal('navigator', {
      locks: {
        request: (_name: string, _options: unknown, work: () => Promise<void>) =>
          (queue = queue.then(work)),
      },
    });
    vi.useFakeTimers();
    const start = Date.now();
    const { signal } = new AbortController();
    const at: number[] = [];
    const turn = () => turnAmongTabs(1_000, signal).then(() => at.push(Date.now() - start));
    void Promise.all([turn(), turn(), turn()]);
    await vi.advanceTimersByTimeAsync(5_000);
    expect(at).toEqual([0, 1_000, 2_000]);

    // The clock was a day ahead when the last one was noted.
    kept.set(LAST_REQUEST_KEY, String(Date.now() + 86_400_000));
    void turn();
    await vi.advanceTimersByTimeAsync(1_000);
    expect(at).toHaveLength(4);

    const run = new AbortController();
    let isOver = false;
    void turnAmongTabs(60_000, run.signal).then(() => (isOver = true));
    run.abort();
    await vi.advanceTimersByTimeAsync(0);
    expect(isOver).toBe(true);
  });
});

describe('saving', () => {
  const proposalsFor = async (lib: TestLibrary, genres: readonly BookGenre[] = ['g:crime']) =>
    (await listGenreless(lib)).map((each) => ({ book: each, genres }));

  it('writes all of them in one go, with one event, and leaves the rest of the book', async () => {
    const { lib, ids, events } = await setup([book('One'), book('Two')]);
    const before = await new Repository(lib).getBook(ids[0]!);
    expect(await saveProposals(lib, await proposalsFor(lib, ['g:fantasy', 'g:crime']))).toEqual({
      saved: 2,
      changed: 0,
    });
    for (const id of ids) expect(genresOf(lib, id)).toBe('["g:crime","g:fantasy"]');
    expect(events).toMatchObject([{ kind: 'books', ids }]);
    const after = await new Repository(lib).getBook(ids[0]!);
    expect(after!.copyWith({ genres: [] }).toJSON(false)).toEqual(before!.toJSON(false));
  });

  it('leaves out what has a genre by now, is gone, in the trash or another book', async () => {
    const { lib, repo, ids } = await setup(
      [
        'Given one',
        'Damaged',
        'Deleted',
        'Trash',
        'Other ISBN',
        'Other id',
        'Other length',
        'Same',
      ].map((title) => book(title, { isbn: ISBN, olid: 'OL1W', pages: 180 })),
    );
    const proposals = await proposalsFor(lib);
    // As another tab does it: nobody here is told.
    setGenres(lib, ids[0]!, '["c:Mine"]');
    setGenres(lib, ids[1]!, '["g:cri');
    await repo.deleteBook(ids[2]!);
    await repo.bulkSetDeleted(new Set([ids[3]!]), true);
    lib.sql.exec("UPDATE booksTable SET isbn = '9780441013593' WHERE id = ?", [ids[4]!]);
    lib.sql.exec("UPDATE booksTable SET olid = 'OL2W' WHERE id = ?", [ids[5]!]);
    // Whether it is for children goes by the length too.
    lib.sql.exec('UPDATE booksTable SET pages = 320 WHERE id = ?', [ids[6]!]);
    expect(await saveProposals(lib, proposals)).toEqual({ saved: 1, changed: 7 });
    expect(ids.filter((_, i) => i !== 2).map((id) => genresOf(lib, id))).toEqual([
      '["c:Mine"]',
      '["g:cri',
      null,
      null,
      null,
      null,
      '["g:crime"]',
    ]);
  });

  it('checks when it has the lock, not when it is asked', async () => {
    const { lib, ids } = await setup([book('One')]);
    const proposals = await proposalsFor(lib);
    let saving: ReturnType<typeof saveProposals>;
    await withLibraryLock(async () => {
      saving = saveProposals(lib, proposals);
      await Promise.resolve();
      setGenres(lib, ids[0]!, '["g:horror"]');
    });
    expect(await saving!).toEqual({ saved: 0, changed: 1 });
    expect(genresOf(lib, ids[0]!)).toBe('["g:horror"]');
  });

  it('writes nothing at all when one book cannot be written', async () => {
    const { lib, ids, events } = await setup([book('One'), book('Two')]);
    lib.sql.exec(
      'CREATE TRIGGER refuse BEFORE UPDATE OF bs_genres ON booksTable ' +
        `WHEN NEW.id = ${ids[1]!} BEGIN SELECT RAISE(ABORT, 'refused'); END`,
    );
    await expect(saveProposals(lib, await proposalsFor(lib))).rejects.toThrow();
    for (const id of ids) expect(genresOf(lib, id)).toBeNull();
    expect(events).toEqual([]);
  });

  it('gives nothing to the books of a restored library', async () => {
    const { lib } = await setup([book('One')]);
    const proposals = await proposalsFor(lib);
    await restoreBackup(lib, makeBackup({ books: [bookEntry(proposals[0]!.book.id)] }));
    expect(await saveProposals(lib, proposals)).toEqual({ saved: 0, changed: 1 });
  });
});

describe('the suggestions', () => {
  const answers = { '/works/OL1W.json': FANTASY, '/works/OL2W.json': CRIME };
  const ended = (made: ReturnType<typeof createMissingGenres>, phase = 'finished') =>
    vi.waitFor(() => expect(made.run.getState().phase).toBe(phase));

  async function finder() {
    const { lib, ids } = await setup([
      book('One', { olid: 'OL1W' }),
      book('Two', { olid: 'OL2W' }),
    ]);
    const mock = openLibrary(answers);
    const made = createMissingGenres(lib, (own) =>
      Promise.resolve({ ...depsOf(lib, mock.service), ...own }),
    );
    return { lib, ids, made, ...mock };
  }

  it('are saved for the books that are still chosen; the others stay', async () => {
    const { lib, ids, made } = await finder();
    const state = () => made.suggestions.getState();
    state().start();
    expect(made.isBusy()).toBe(true);
    await ended(made);
    expect(made.isBusy()).toBe(false);
    state().choose([ids[0]!], false);
    const saving = state().save(ids);
    expect(made.isBusy()).toBe(true);
    void state().save(ids); // a double click
    await saving;
    expect(state().saved).toEqual({ saved: 1, changed: 0 });
    expect(state().proposals.map((each) => each.book.id)).toEqual([ids[0]]);
    expect(ids.map((id) => genresOf(lib, id))).toEqual([null, '["g:crime"]']);
    // Only what is on the screen is saved.
    state().choose(ids, true);
    await state().save([]);
    expect(genresOf(lib, ids[0]!)).toBeNull();
  });

  it('come back without new requests when the search is started again', async () => {
    const { made, asked } = await finder();
    made.suggestions.getState().start();
    await ended(made);
    made.suggestions.getState().start();
    expect(made.suggestions.getState().proposals).toEqual([]);
    await ended(made);
    expect(made.suggestions.getState().proposals).toHaveLength(2);
    expect(asked).toHaveLength(2);
  });

  it('stay when they could not be saved', async () => {
    const { lib, ids, made } = await finder();
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    made.suggestions.getState().start();
    await ended(made);
    vi.spyOn(lib.db, 'batch').mockRejectedValue(new Error('disk full'));
    await made.suggestions.getState().save(ids);
    expect(made.suggestions.getState()).toMatchObject({ saved: 'failed', saving: false });
    expect(made.suggestions.getState().proposals).toHaveLength(2);
  });

  it('go with a restore', async () => {
    const { lib, made } = await finder();
    made.suggestions.getState().start();
    await ended(made);
    lib.events.emit({ kind: 'all' });
    expect(made.suggestions.getState().proposals).toEqual([]);
    expect(made.run.getState().phase).toBe('idle');
  });
});
