// P3-11: download missing covers (plans/phase-3.md contract 11).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { withLibraryLock } from '../../src/core/helpers/backup/backup-general';
import { restoreBackup } from '../../src/core/helpers/backup/backup-import';
import { BookStatus } from '../../src/core/constants/enums/book-status';
import {
  startMissingCovers,
  THROTTLE_WAIT_MS,
  type MissingCoversProgress,
  type MissingCoversDeps,
} from '../../src/logic/download-missing-covers';
import type { CoverDownloadResult, CoverTarget } from '../../src/logic/open-library/download-cover';
import { Book } from '../../src/model/book';
import { DartDateTime } from '../../src/model/dart-date-time';
import type { LibraryEvent } from '../../src/resources/library-events';
import { Repository } from '../../src/resources/repository';
import { undoImport } from '../../src/resources/undo-import';
import { memoryLibrary, type TestLibrary } from '../helpers/library';
import { bookEntry, jpeg, makeBackup } from '../helpers/synthetic-backup';

const d = DartDateTime.parse('2026-01-01T00:00:00.000');
const book = (
  title: string,
  isbn: string | null,
  extra: Partial<ConstructorParameters<typeof Book>[0]> = {},
) =>
  new Book({
    title,
    author: 'A',
    status: BookStatus.read,
    readings: [],
    dateAdded: d,
    dateModified: d,
    isbn,
    ...extra,
  });

const ISBN_A = '9780441013593';
const ISBN_B = '978-0-306-40615-7';
const COVER = new Uint8Array(600).fill(5);
const found = (bytes = COVER): CoverDownloadResult => ({
  kind: 'found',
  bytes,
  contentType: 'image/jpeg',
  width: 300,
  height: 450,
});

const isbnIn = (target: CoverTarget) => ('isbn' in target ? (target.isbn ?? '') : '');

async function setup() {
  const lib = await memoryLibrary();
  const repo = new Repository(lib);
  const events: LibraryEvent[] = [];
  lib.events.subscribe((e) => void events.push(e));
  return { lib, repo, events };
}
const row = (lib: TestLibrary, id: number) =>
  lib.sql.select(
    'SELECT has_cover, blur_hash, date_modified, (SELECT rev FROM web_book_rev WHERE book_id = id) AS rev FROM booksTable WHERE id = ?',
    [id],
  )[0]!;

const deps = (
  repo: Repository,
  download: MissingCoversDeps['download'] = () => Promise.resolve(found()),
  extra: Partial<MissingCoversDeps> = {},
): MissingCoversDeps => ({
  repo,
  events: repo['lib'].events,
  connectivity: { isOnline: true, subscribe: () => () => undefined },
  download,
  prepare: (c) => Promise.resolve({ bytes: c.bytes, blurHash: 'LMISSING0000' }),
  ...extra,
});

/** A whole run; `signal` cancels it. */
function downloadMissingCovers(
  d: MissingCoversDeps,
  opts: {
    ids?: number[];
    onProgress?: (p: Readonly<MissingCoversProgress>) => void;
    signal?: AbortSignal;
  } = {},
) {
  const { signal, ...rest } = opts;
  const run = startMissingCovers(d, rest);
  signal?.addEventListener('abort', () => run.cancel());
  return run.done;
}

describe('downloadMissingCovers', () => {
  it('writes covers and hashes, counts every outcome, keeps date_modified, bumps the revision', async () => {
    const { lib, repo, events } = await setup();
    const a = await repo.addBook(book('a', ISBN_A), { kind: 'keep' });
    const b = await repo.addBook(book('b', ISBN_B), { kind: 'keep' });
    const noIsbn = await repo.addBook(book('c', null), { kind: 'keep' });
    const junk = await repo.addBook(book('d', '12'), { kind: 'keep' });
    const failing = await repo.addBook(book('e', '0306406152'), { kind: 'keep' });
    const withCover = await repo.addBook(book('f', ISBN_A), { kind: 'set', bytes: jpeg(1) });
    const deleted = await repo.addBook(book('g', ISBN_A, { deleted: true }), { kind: 'keep' });
    const before = row(lib, a);
    events.length = 0;
    const seen: string[] = [];
    const progress = vi.fn();
    const res = await downloadMissingCovers(
      deps(repo, (target) => {
        const isbn = isbnIn(target);
        seen.push(isbn);
        if (isbn === '9780306406157') return Promise.resolve({ kind: 'not-found' });
        if (isbn === '0306406152')
          return Promise.resolve({ kind: 'error', reason: 'server', offline: false });
        return Promise.resolve(found());
      }),
      { onProgress: progress },
    );
    expect(res).toEqual({
      done: 5,
      total: 5,
      lookups: 3,
      found: 1,
      notFound: 1,
      skipped: 2,
      failed: 1,
      written: [a],
      wait: null,
      ended: 'finished',
    });
    expect(seen.sort()).toEqual(['0306406152', '9780306406157', ISBN_A]); // hyphens removed
    expect(row(lib, a)).toMatchObject({ has_cover: 1, blur_hash: 'LMISSING0000' });
    expect(row(lib, a).date_modified).toBe(before.date_modified);
    expect(Number(row(lib, a).rev)).toBeGreaterThan(Number(before.rev));
    expect(await repo.readCover(a)).toEqual(COVER);
    for (const id of [b, noIsbn, junk, failing]) expect(row(lib, id).has_cover).toBe(0);
    expect(row(lib, deleted).has_cover).toBe(0);
    expect(await repo.readCover(withCover)).toEqual(jpeg(1));
    expect(events).toEqual([expect.objectContaining({ kind: 'books', ids: [a] })]);
    expect(progress).toHaveBeenCalledTimes(6); // the list, then each book
    expect(progress.mock.calls.at(-1)![0]).toMatchObject({ done: 5, total: 5 });
  });

  it('only the given ids', async () => {
    const { repo } = await setup();
    const a = await repo.addBook(book('a', ISBN_A), { kind: 'keep' });
    await repo.addBook(book('b', ISBN_A), { kind: 'keep' });
    const res = await downloadMissingCovers(deps(repo), { ids: [a] });
    expect(res).toMatchObject({ total: 1, found: 1 });
    expect(await downloadMissingCovers(deps(repo), { ids: [] })).toMatchObject({ total: 0 });
  });

  it('at most 4 downloads at a time', async () => {
    const { repo } = await setup();
    for (let i = 0; i < 12; i++) await repo.addBook(book(`b${i}`, ISBN_A), { kind: 'keep' });
    let running = 0;
    let peak = 0;
    const res = await downloadMissingCovers(
      deps(repo, async () => {
        peak = Math.max(peak, ++running);
        await new Promise((r) => setTimeout(r, 5));
        running--;
        return found();
      }),
    );
    expect(peak).toBe(4);
    expect(res.found).toBe(12);
  });

  it('abort stops the run; in-flight downloads see the signal; nothing more is written', async () => {
    const { lib, repo } = await setup();
    const ids: number[] = [];
    for (let i = 0; i < 8; i++)
      ids.push(await repo.addBook(book(`b${i}`, ISBN_A), { kind: 'keep' }));
    const controller = new AbortController();
    const signals: AbortSignal[] = [];
    const res = await downloadMissingCovers(
      deps(repo, (_isbn, signal) => {
        signals.push(signal);
        if (signals.length === 2) controller.abort();
        return new Promise((resolve) =>
          signal.aborted
            ? resolve({ kind: 'error', reason: 'aborted', offline: false })
            : signal.addEventListener('abort', () =>
                resolve({ kind: 'error', reason: 'aborted', offline: false }),
              ),
        );
      }),
      { signal: controller.signal },
    );
    expect(res).toMatchObject({ ended: 'cancelled', found: 0, failed: 0 });
    expect(signals.every((s) => s.aborted)).toBe(true);
    expect(ids.every((id) => row(lib, id).has_cover === 0)).toBe(true);
  });

  it('a failing preparation is a failure, not a crash', async () => {
    const { repo } = await setup();
    await repo.addBook(book('a', ISBN_A), { kind: 'keep' });
    const res = await downloadMissingCovers(
      deps(repo, undefined, { prepare: () => Promise.reject(new Error('decode')) }),
    );
    expect(res).toMatchObject({ failed: 1, found: 0 });
  });
});

describe('setCoverIfStillMissing barriers (between download and commit)', () => {
  /** Runs the action once the download has finished and before the commit. */
  async function between(
    action: (ctx: { repo: Repository; lib: TestLibrary; id: number }) => Promise<void>,
    isbn = ISBN_A,
  ) {
    const ctx = await setup();
    const id = await ctx.repo.addBook(book('a', isbn), { kind: 'keep' });
    const res = await downloadMissingCovers(
      deps(ctx.repo, undefined, {
        prepare: async (c) => {
          await action({ ...ctx, id });
          return { bytes: c.bytes, blurHash: 'LMISSING0000' };
        },
      }),
    );
    return { ...ctx, id, res };
  }

  it('an edit that keeps the ISBN still gets the cover', async () => {
    const { lib, id, res } = await between(async ({ repo, id }) => {
      await repo.updateBook((await repo.getBook(id))!.copyWith({ title: 'renamed' }));
    });
    expect(res.found).toBe(1);
    expect(row(lib, id).has_cover).toBe(1);
  });

  it('an ISBN change skips it', async () => {
    const { lib, id, res } = await between(async ({ repo, id }) => {
      await repo.updateBook((await repo.getBook(id))!.copyWith({ isbn: '9780306406157' }));
    });
    expect(res).toMatchObject({ found: 0, skipped: 1 });
    expect(row(lib, id).has_cover).toBe(0);
  });

  it('a cover set meanwhile is kept', async () => {
    const { repo, id, res } = await between(async ({ repo, id }) => {
      await repo.updateBookWithCover((await repo.getBook(id))!, {
        kind: 'set',
        bytes: jpeg(9),
      });
    });
    expect(res.skipped).toBe(1);
    expect(await repo.readCover(id)).toEqual(jpeg(9));
  });

  it('a deletion (trash or permanent) skips it', async () => {
    const trash = await between(async ({ repo, id }) => {
      await repo.updateBook((await repo.getBook(id))!.copyWith({ deleted: true }));
    });
    expect(trash.res.skipped).toBe(1);
    const gone = await between(async ({ repo, id }) => {
      await repo.deleteBooksAndCovers(new Set([id]));
    });
    expect(gone.res.skipped).toBe(1);
  });

  it('a restore in between skips it, even for the same id and ISBN', async () => {
    const { lib, res } = await between(async ({ lib }) => {
      await restoreBackup(
        lib,
        makeBackup({ books: [bookEntry(1, { isbn: ISBN_A, has_cover: 0 })] }),
        { skipSafetyCopy: true },
      );
    });
    expect(res).toMatchObject({ ended: 'restored', found: 0 });
    expect(row(lib, 1).has_cover).toBe(0);
  });

  it('an abort while the commit waits for the lock writes nothing', async () => {
    const { lib, repo } = await setup();
    const id = await repo.addBook(book('a', ISBN_A), { kind: 'keep' });
    const controller = new AbortController();
    let release!: () => void;
    let held!: () => void;
    const isHeld = new Promise<void>((r) => (held = r));
    const commit = vi.spyOn(repo, 'setCoverIfStillMissing');
    const run = downloadMissingCovers(
      deps(repo, undefined, {
        prepare: async (c) => {
          void withLibraryLock(
            () =>
              new Promise<void>((r) => {
                release = r;
                held();
              }),
          );
          await isHeld;
          return { bytes: c.bytes, blurHash: null };
        },
      }),
      { signal: controller.signal },
    );
    await vi.waitFor(() => expect(commit).toHaveBeenCalled());
    controller.abort();
    release();
    expect(await run).toMatchObject({ ended: 'cancelled', found: 0 });
    expect(row(lib, id).has_cover).toBe(0);
  });

  it('an abort during the cover file write removes the file without committing', async () => {
    const { lib, repo, events } = await setup();
    const id = await repo.addBook(book('a', ISBN_A), { kind: 'keep' });
    const before = row(lib, id);
    events.length = 0;
    const controller = new AbortController();
    let release!: () => void;
    let written!: () => void;
    const isWritten = new Promise<void>((resolve) => (written = resolve));
    const barrier = new Promise<void>((resolve) => (release = resolve));
    const writeFile = lib.covers.writeFile.bind(lib.covers);
    const write = vi.spyOn(lib.covers, 'writeFile').mockImplementation(async (...args) => {
      await writeFile(...args);
      written();
      await barrier;
    });
    const commit = vi.spyOn(repo, 'setCoverIfStillMissing');
    const batch = vi.spyOn(lib.db, 'batch');
    const progress = vi.fn();
    const run = downloadMissingCovers(deps(repo), {
      signal: controller.signal,
      onProgress: progress,
    });
    await isWritten;
    const [generation, file] = write.mock.calls[0]!;
    expect(await lib.covers.readFile(generation, file)).toEqual(COVER);
    controller.abort();
    release();
    expect(await run).toEqual({
      done: 0,
      total: 1,
      lookups: 1,
      found: 0,
      notFound: 0,
      skipped: 0,
      failed: 0,
      written: [],
      wait: null,
      ended: 'cancelled',
    });
    expect(await commit.mock.results[0]!.value).toBe('cancelled');
    expect(batch).not.toHaveBeenCalled();
    expect(row(lib, id)).toEqual(before);
    expect(await repo.readCover(id)).toBeNull();
    expect(await lib.covers.listFiles(generation)).not.toContain(file);
    expect(events).toEqual([]);
    expect(progress).toHaveBeenCalledTimes(1); // the list only
  });
});

// P5A-3b: the queue under Open Library's limit (plans/phase-5a.md contract 9), with a fake clock.
describe('throttling, network errors and appending', () => {
  const error = (reason: 'throttled' | 'network' | 'timeout' | 'server'): CoverDownloadResult => ({
    kind: 'error',
    reason,
    offline: reason === 'network',
  });
  const isbnOf = (n: number) => String(1_000_000_000 + n); // a plausible shape is enough here

  async function start(
    count: number,
    answer: (n: number, request: number) => CoverDownloadResult | Promise<CoverDownloadResult>,
    extra: Partial<MissingCoversDeps> = {},
  ) {
    const { lib, repo } = await setup();
    const ids = await repo.importAdditionalBooks(
      Array.from({ length: count }, (_, i) => book(`b${i + 1}`, isbnOf(i + 1))),
    );
    const requests: number[] = [];
    const seen: MissingCoversProgress[] = [];
    const run = startMissingCovers(
      deps(
        repo,
        async (target) => {
          const isbn = isbnIn(target);
          const n = Number(isbn) - 1_000_000_000;
          requests.push(n);
          return answer(n, requests.length);
        },
        extra,
      ),
      { onProgress: (p) => void seen.push(p) },
    );
    return { lib, repo, ids, requests, seen, run, last: () => seen.at(-1)! };
  }
  const settle = () => vi.advanceTimersByTimeAsync(50);

  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  it('a throttle lets requests in flight finish, waits 5 minutes and goes on with the rest', async () => {
    let open = false;
    let releaseSlow!: (r: CoverDownloadResult) => void;
    const slow = new Promise<CoverDownloadResult>((r) => (releaseSlow = r));
    const t = await start(10, (n) => (open ? found() : n === 1 ? slow : error('throttled')));
    await settle();
    expect(t.requests).toEqual([1, 2, 3, 4]); // nothing new after the first 403
    expect(t.last().wait).toBeNull(); // one is still in flight
    releaseSlow(found());
    await settle();
    expect(t.last()).toMatchObject({
      done: 1,
      found: 1,
      failed: 0,
      total: 10,
      written: [t.ids[0]],
    });
    expect(t.last().wait).toMatchObject({ reason: 'throttled' });
    const left = t.last().wait!.until! - Date.now();
    expect(left).toBeGreaterThan(THROTTLE_WAIT_MS - 1000);

    open = true;
    await vi.advanceTimersByTimeAsync(left - 1000);
    expect(t.requests).toHaveLength(4);
    await vi.advanceTimersByTimeAsync(2000);
    expect(await t.run.done).toMatchObject({ done: 10, found: 10, failed: 0, ended: 'finished' });
    expect(t.requests.slice(4)).toEqual([2, 3, 4, 5, 6, 7, 8, 9, 10]);
  });

  it('throttled again after some answers waits again; throttled at once leaves it to the user', async () => {
    let allowed = 2;
    const t = await start(6, () => (allowed-- > 0 ? found() : error('throttled')), {
      concurrency: 1,
    });
    await settle();
    expect(t.last()).toMatchObject({ found: 2 });
    allowed = 1;
    await vi.advanceTimersByTimeAsync(THROTTLE_WAIT_MS);
    expect(t.last()).toMatchObject({ found: 3 });
    expect(t.last().wait!.until).not.toBeNull();
    allowed = 0;
    await vi.advanceTimersByTimeAsync(THROTTLE_WAIT_MS);
    expect(t.last().wait).toEqual({ reason: 'throttled', until: null });
    const sent = t.requests.length;
    await vi.advanceTimersByTimeAsync(10 * THROTTLE_WAIT_MS);
    expect(t.requests).toHaveLength(sent);

    allowed = 99;
    t.run.continueNow();
    await settle();
    expect(await t.run.done).toMatchObject({ found: 6, failed: 0, total: 6, ended: 'finished' });
    expect(new Set(t.requests).size).toBe(6);
  });

  it('"Continue now" ends the wait early', async () => {
    let open = false;
    const t = await start(3, () => (open ? found() : error('throttled')));
    await settle();
    open = true;
    t.run.continueNow();
    await settle();
    expect(await t.run.done).toMatchObject({ found: 3 });
  });

  it('a book whose cover was not found is not asked for again after a wait', async () => {
    let open = false;
    const t = await start(3, (n) =>
      n === 1 ? { kind: 'not-found' } : open ? found() : error('throttled'),
    );
    await settle();
    open = true;
    t.run.continueNow();
    await settle();
    expect(await t.run.done).toMatchObject({ done: 3, found: 2, notFound: 1 });
    expect(t.requests.filter((n) => n === 1)).toHaveLength(1);
  });

  it('403 without CORS headers: 4 network errors in a row count as a throttle', async () => {
    let open = false;
    const t = await start(8, () => (open ? found() : error('network')));
    await settle();
    // The pause comes with the 4th error; up to 3 more requests were in flight by then.
    expect(t.requests.length).toBeLessThan(8);
    expect(t.last()).toMatchObject({ done: 0, failed: 0, wait: { reason: 'throttled' } });
    open = true;
    await vi.advanceTimersByTimeAsync(THROTTLE_WAIT_MS);
    expect(await t.run.done).toMatchObject({ found: 8, failed: 0 });
  });

  it('network errors between real answers are failures of those books', async () => {
    const t = await start(9, (n) => (n % 3 === 0 ? found() : error('timeout')), { concurrency: 1 });
    await settle();
    expect(await t.run.done).toMatchObject({ done: 9, found: 3, failed: 6 });
    expect(t.requests).toHaveLength(9);
  });

  it('fewer than 4 network errors at the end are failures', async () => {
    const t = await start(3, () => error('network'));
    await settle();
    expect(await t.run.done).toMatchObject({ done: 3, failed: 3, ended: 'finished' });
  });

  it('offline in mid-run waits until online, without losing a book', async () => {
    let online = true;
    let drops = 1; // the connection goes away once, during book 3
    const listeners = new Set<() => void>();
    const t = await start(
      5,
      (n) => {
        if (n === 3 && drops-- > 0) online = false;
        return online ? found() : error('network');
      },
      {
        concurrency: 1,
        connectivity: {
          get isOnline() {
            return online;
          },
          subscribe: (l) => {
            const entry = () => l([]);
            listeners.add(entry);
            return () => listeners.delete(entry);
          },
        },
      },
    );
    await settle();
    expect(t.last()).toMatchObject({ found: 2, wait: { reason: 'offline', until: null } });
    await vi.advanceTimersByTimeAsync(3 * THROTTLE_WAIT_MS);
    expect(t.requests).toEqual([1, 2, 3]);
    online = true;
    for (const l of [...listeners]) l();
    await settle();
    expect(await t.run.done).toMatchObject({ found: 5, failed: 0, ended: 'finished' });
    expect(t.requests).toEqual([1, 2, 3, 3, 4, 5]);
    expect(listeners.size).toBe(0);
  });

  it('back online while another request is finishing: goes on at once', async () => {
    let online = true;
    let release!: (r: CoverDownloadResult) => void;
    const t = await start(
      3,
      (n, request) => {
        if (request === 1) return new Promise<CoverDownloadResult>((r) => (release = r));
        if (request === 2) {
          online = false;
          return error('network');
        }
        return found();
      },
      {
        concurrency: 2,
        connectivity: {
          get isOnline() {
            return online;
          },
          subscribe: () => () => undefined, // only changes are reported, and it came earlier
        },
      },
    );
    await settle();
    online = true;
    release(found());
    await settle();
    expect(await t.run.done).toMatchObject({ found: 3, failed: 0 });
  });

  it('a slow answer to an older request does not make blocked books failures', async () => {
    let open = false;
    let release!: (r: CoverDownloadResult) => void;
    const t = await start(6, (n) => {
      if (n === 1) return new Promise<CoverDownloadResult>((r) => (release = r));
      if (n === 4 && !open) release(found()); // sent before the block, answered after 2 and 3 failed
      return open ? found() : error('network');
    });
    await settle();
    expect(t.last()).toMatchObject({ found: 1, failed: 0, wait: { reason: 'throttled' } });
    open = true;
    await vi.advanceTimersByTimeAsync(THROTTLE_WAIT_MS);
    expect(await t.run.done).toMatchObject({ found: 6, failed: 0 });
  });

  it('an early "Continue now" that is throttled again still goes on by itself later', async () => {
    const t = await start(3, () => error('throttled'));
    await settle();
    t.run.continueNow();
    await settle();
    expect(t.last().wait!.until).not.toBeNull();
    t.run.cancel();
    await t.run.done;
  });

  it('cancel while the books are listed; a listing that fails', async () => {
    const { repo } = await setup();
    const cancelled = startMissingCovers(deps(repo));
    cancelled.cancel();
    expect(await cancelled.done).toMatchObject({ ended: 'cancelled', done: 0 });
    const broken = { ...repo, listBooksMissingCovers: () => Promise.reject(new Error('no db')) };
    const run = startMissingCovers({ ...deps(repo), repo: broken });
    run.append([1]);
    await expect(run.done).rejects.toThrow('no db');
  });

  it('a cover committed while the run is cancelled counts', async () => {
    const t = await start(1, () => found());
    const batch = t.lib.db.batch.bind(t.lib.db);
    vi.spyOn(t.lib.db, 'batch').mockImplementation((statements) => {
      t.run.cancel();
      return batch(statements);
    });
    await settle();
    expect(await t.run.done).toMatchObject({ ended: 'cancelled', found: 1, written: t.ids });
    expect(row(t.lib, t.ids[0]!).has_cover).toBe(1);
  });

  it('cancel during a wait ends at once', async () => {
    const t = await start(3, () => error('throttled'));
    await settle();
    t.run.cancel();
    expect(await t.run.done).toMatchObject({ ended: 'cancelled', done: 0, wait: null });
    expect(t.run.append([1])).toBe(false);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('a committed restore ends the run, also during a wait; a failed one does not', async () => {
    const t = await start(3, () => error('throttled'));
    await settle();
    await expect(restoreBackup(t.lib, new Uint8Array(3))).rejects.toThrow();
    expect(t.last().wait).not.toBeNull();
    await restoreBackup(t.lib, makeBackup({ books: [bookEntry(1)] }));
    expect(await t.run.done).toMatchObject({ ended: 'restored' });
  });

  it('books appended during a run or a wait join it once', async () => {
    let open = false;
    const t = await start(2, () => (open ? found() : error('throttled')));
    await settle();
    const more = await t.repo.importAdditionalBooks([book('x', isbnOf(50)), book('y', isbnOf(51))]);
    expect(t.run.append(more)).toBe(true);
    expect(t.run.append(more)).toBe(true);
    await settle();
    expect(t.last()).toMatchObject({ total: 4, done: 0 });
    open = true;
    t.run.continueNow();
    await settle();
    const result = await t.run.done;
    expect(result).toMatchObject({ total: 4, found: 4, ended: 'finished' });
    expect([...result.written].sort((a, b) => a - b)).toEqual([...t.ids, ...more]);
  });

  it('books appended while the last one is written still belong to the run', async () => {
    let release!: (r: CoverDownloadResult) => void;
    const t = await start(1, (n) =>
      n === 1 ? new Promise<CoverDownloadResult>((r) => (release = r)) : found(),
    );
    await settle();
    const more = await t.repo.importAdditionalBooks([book('x', isbnOf(50))]);
    release(found());
    expect(t.run.append(more)).toBe(true);
    await settle();
    expect(await t.run.done).toMatchObject({ total: 2, found: 2 });
  });

  describe('an import that is undone', () => {
    /** Answers when told to. */
    const later = () => {
      const answers: ((r: CoverDownloadResult) => void)[] = [];
      const answer = () => new Promise<CoverDownloadResult>((r) => void answers.push(r));
      return { answers, answer };
    };
    const covers = (lib: TestLibrary) => [...lib.covers.files.values()].flatMap((m) => [...m]);

    it('takes its books out of the run; those done before still count', async () => {
      const { answers, answer } = later();
      const t = await start(6, (n) => (n <= 1 ? found() : answer()), { concurrency: 2 });
      await settle();
      expect(t.requests).toEqual([1, 2, 3]);
      const own = await t.repo.insertBooks([book('own', isbnOf(50))]);
      t.run.append(own);
      await settle();
      expect(t.last()).toMatchObject({ total: 7, lookups: 7, done: 1 });

      expect(await undoImport(t.lib, t.ids[0]!)).toEqual({ removed: 6, kept: 0 });
      expect(t.last()).toMatchObject({ total: 4, lookups: 4, done: 1, found: 1 });
      for (const release of answers.splice(0)) release(found()); // they were under way
      await settle();
      expect(t.last()).toMatchObject({ total: 2, lookups: 2, done: 1, skipped: 0 });
      expect(t.requests).toEqual([1, 2, 3, 50]);
      answers[0]!(found());
      await settle();
      expect(await t.run.done).toMatchObject({
        total: 2,
        done: 2,
        found: 2,
        written: [own[0], t.ids[0]],
        ended: 'finished',
      });
      expect((await t.repo.getAllBooks()).map((b) => b.title)).toEqual(['own']);
      expect(covers(t.lib)).toHaveLength(1);
      expect(t.lib.sql.select('SELECT book_id FROM web_covers')).toEqual([{ book_id: own[0] }]);
    });

    it('keeps in it the books that stay because they were changed', async () => {
      const { answers, answer } = later();
      const t = await start(3, answer, { concurrency: 1 });
      await settle();
      await t.repo.bulkUpdateBookAuthor(new Set([t.ids[2]!]), 'B');
      await undoImport(t.lib, t.ids[0]!);
      answers[0]!(found());
      await settle();
      expect(t.requests).toEqual([1, 3]);
      answers[1]!(found());
      await settle();
      expect(await t.run.done).toMatchObject({ total: 1, found: 1, written: [t.ids[2]] });
    });

    it('ends a wait that nothing is left for', async () => {
      const t = await start(3, () => error('throttled'));
      await settle();
      expect(t.last().wait).not.toBeNull();
      await undoImport(t.lib, t.ids[0]!);
      await settle();
      expect(await t.run.done).toMatchObject({ total: 0, done: 0, wait: null, ended: 'finished' });
      expect(vi.getTimerCount()).toBe(0);
    });

    it.each(['throttled', 'network', 'server'] as const)(
      'and answers that come later (%s) start no wait and count for nothing',
      async (reason) => {
        const { answers, answer } = later();
        const t = await start(6, answer);
        await settle();
        await undoImport(t.lib, t.ids[0]!);
        for (const release of answers) release(error(reason));
        await settle();
        expect(await t.run.done).toMatchObject({
          total: 0,
          lookups: 0,
          done: 0,
          failed: 0,
          ended: 'finished',
        });
        expect(t.requests).toHaveLength(4);
      },
    );

    it('while its books are being listed: they do not come in any more', async () => {
      const { lib, repo } = await setup();
      const ids = await repo.importAdditionalBooks([book('a', ISBN_A)]);
      let go!: () => void;
      const gate = new Promise<void>((r) => (go = r));
      const download = vi.fn(() => Promise.resolve(found()));
      const slow = {
        listBooksMissingCovers: async (only?: readonly number[]) => {
          const items = await repo.listBooksMissingCovers(only);
          await gate;
          return items;
        },
        setCoverIfStillMissing: repo.setCoverIfStillMissing,
      };
      const run = startMissingCovers({ ...deps(repo, download), repo: slow }, { ids });
      await undoImport(lib, ids[0]!);
      go();
      expect(await run.done).toMatchObject({ total: 0, done: 0, ended: 'finished' });
      expect(download).not.toHaveBeenCalled();
    });
  });
});

it('40,000 ids fit in one list query', async () => {
  const { repo } = await setup();
  const id = await repo.addBook(book('a', ISBN_A), { kind: 'keep' });
  const ids = Array.from({ length: 40_000 }, (_, i) => i + 1);
  expect((await repo.listBooksMissingCovers(ids)).map((b) => b.id)).toEqual([id]);
  expect(await repo.listBooksMissingCovers([])).toEqual([]);
});

describe('covers by Open Library edition', () => {
  const EDITION = 'OL7353617M';
  const asked = (answers: (target: CoverTarget) => CoverDownloadResult) => {
    const targets: CoverTarget[] = [];
    const download: MissingCoversDeps['download'] = (target) => {
      targets.push(target);
      return Promise.resolve(answers(target));
    };
    return { targets, download };
  };

  it('asks by edition and not by ISBN, which the limit counts', async () => {
    const { lib, repo } = await setup();
    const id = await repo.addBook(book('a', ISBN_A, { olid: EDITION }), { kind: 'keep' });
    const { targets, download } = asked(() => found());
    const res = await downloadMissingCovers(deps(repo, download));
    expect(targets).toEqual([{ edition: EDITION }]);
    expect(res).toMatchObject({ found: 1, lookups: 0, ended: 'finished' });
    expect(row(lib, id).has_cover).toBe(1);
  });

  it('falls back to the ISBN when the edition has no cover', async () => {
    const { repo } = await setup();
    await repo.addBook(book('a', ISBN_A, { olid: EDITION }), { kind: 'keep' });
    await repo.addBook(book('b', null, { olid: 'OL5M' }), { kind: 'keep' });
    const { targets, download } = asked((t) => ('edition' in t ? { kind: 'not-found' } : found()));
    const res = await downloadMissingCovers(deps(repo, download, { concurrency: 1 }));
    expect(targets).toEqual([{ edition: EDITION }, { edition: 'OL5M' }, { isbn: ISBN_A }]);
    expect(res).toMatchObject({ found: 1, notFound: 1, lookups: 1 });
  });

  it('a work id is no edition: the ISBN is asked, and such books come last', async () => {
    const { repo } = await setup();
    await repo.addBook(book('a', ISBN_A, { olid: 'OL1W' }), { kind: 'keep' });
    await repo.addBook(book('b', ISBN_B, { olid: EDITION }), { kind: 'keep' });
    await repo.addBook(book('c', null, { olid: 'OL2W' }), { kind: 'keep' });
    const { targets, download } = asked(() => found());
    const res = await downloadMissingCovers(deps(repo, download, { concurrency: 1 }));
    expect(targets).toEqual([{ edition: EDITION }, { isbn: ISBN_A }]);
    expect(res).toMatchObject({ found: 2, skipped: 1, lookups: 1 });
  });

  it('a book of an undone import is not asked for by ISBN after its edition', async () => {
    const { lib, repo } = await setup();
    const [id] = await repo.importAdditionalBooks([book('a', ISBN_A, { olid: EDITION })]);
    const targets: CoverTarget[] = [];
    const res = await downloadMissingCovers(
      deps(repo, async (target) => {
        targets.push(target);
        await undoImport(lib, id!);
        return { kind: 'not-found' };
      }),
    );
    expect(targets).toEqual([{ edition: EDITION }]);
    expect(res).toMatchObject({ total: 0, lookups: 0, notFound: 0, ended: 'finished' });
  });

  it('a book given another edition meanwhile is skipped', async () => {
    const { lib, repo } = await setup();
    const id = await repo.addBook(book('a', null, { olid: EDITION }), { kind: 'keep' });
    const res = await downloadMissingCovers(
      deps(repo, async () => {
        await repo.updateBook((await repo.getBook(id))!.copyWith({ olid: 'OL9M' }));
        return found();
      }),
    );
    expect(res).toMatchObject({ found: 0, skipped: 1 });
    expect(row(lib, id).has_cover).toBe(0);
  });

  it('a book whose ISBN changed meanwhile is skipped, though its edition stayed', async () => {
    const { repo } = await setup();
    const id = await repo.addBook(book('a', ISBN_A, { olid: EDITION }), { kind: 'keep' });
    const res = await downloadMissingCovers(
      deps(repo, async () => {
        await repo.updateBook((await repo.getBook(id))!.copyWith({ isbn: ISBN_B }));
        return found();
      }),
    );
    expect(res).toMatchObject({ found: 0, skipped: 1 });
  });

  // Every other edition has no cover, and Open Library stops answering by ISBN after 5 requests.
  it.each(['throttled', 'network'] as const)(
    'all editions are done before the limit pauses the run, and no blocked book fails (%s)',
    async (reason) => {
      const { repo } = await setup();
      await repo.importAdditionalBooks(
        Array.from({ length: 40 }, (_, i) =>
          book(`b${i}`, String(1_000_000_000 + i), { olid: `OL${i + 1}M` }),
        ),
      );
      let editions = 0;
      let isbns = 0;
      const paused = new Promise<Readonly<MissingCoversProgress>>((resolve) => {
        const run = startMissingCovers(
          deps(repo, async (target) => {
            await Promise.resolve();
            if ('edition' in target && target.edition)
              return ++editions % 2 ? found() : { kind: 'not-found' };
            return ++isbns <= 5 ? found() : { kind: 'error', reason, offline: false };
          }),
          {
            onProgress: (p) => {
              if (!p.wait) return;
              run.cancel();
              resolve(p);
            },
          },
        );
      });
      expect(await paused).toMatchObject({ failed: 0, found: 25, done: 25, lookups: 20 });
      expect(editions).toBe(40);
    },
  );
});
