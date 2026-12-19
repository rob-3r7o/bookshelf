// P3-11: download missing covers (plans/phase-3.md contract 11).
import { describe, expect, it, vi } from 'vitest';
import { withLibraryLock } from '../../src/core/helpers/backup/backup-general';
import { restoreBackup } from '../../src/core/helpers/backup/backup-import';
import { BookStatus } from '../../src/core/constants/enums/book-status';
import {
  downloadMissingCovers,
  type MissingCoversDeps,
} from '../../src/logic/download-missing-covers';
import type { CoverDownloadResult } from '../../src/logic/open-library/download-cover';
import { Book } from '../../src/model/book';
import { DartDateTime } from '../../src/model/dart-date-time';
import type { LibraryEvent } from '../../src/resources/library-events';
import { Repository } from '../../src/resources/repository';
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
  download,
  prepare: (c) => Promise.resolve({ bytes: c.bytes, blurHash: 'LMISSING0000' }),
  ...extra,
});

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
      deps(repo, (isbn) => {
        seen.push(isbn);
        if (isbn === '9780306406157') return Promise.resolve({ kind: 'not-found' });
        if (isbn === '0306406152')
          return Promise.resolve({ kind: 'error', reason: 'server', offline: false });
        return Promise.resolve(found());
      }),
      { onProgress: progress },
    );
    expect(res).toEqual({ done: 5, total: 5, found: 1, notFound: 1, skipped: 2, failed: 1 });
    expect(seen.sort()).toEqual(['0306406152', '9780306406157', ISBN_A]); // hyphens removed
    expect(row(lib, a)).toMatchObject({ has_cover: 1, blur_hash: 'LMISSING0000' });
    expect(row(lib, a).date_modified).toBe(before.date_modified);
    expect(Number(row(lib, a).rev)).toBeGreaterThan(Number(before.rev));
    expect(await repo.readCover(a)).toEqual(COVER);
    for (const id of [b, noIsbn, junk, failing]) expect(row(lib, id).has_cover).toBe(0);
    expect(row(lib, deleted).has_cover).toBe(0);
    expect(await repo.readCover(withCover)).toEqual(jpeg(1));
    expect(events).toEqual([expect.objectContaining({ kind: 'books', ids: [a] })]);
    expect(progress).toHaveBeenCalledTimes(5);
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
    expect(res).toMatchObject({ aborted: true, found: 0, failed: 0 });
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
    expect(res.skipped).toBe(1);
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
    expect(await run).toMatchObject({ aborted: true, found: 0 });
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
      found: 0,
      notFound: 0,
      skipped: 0,
      failed: 0,
      aborted: true,
    });
    expect(await commit.mock.results[0]!.value).toBe('cancelled');
    expect(batch).not.toHaveBeenCalled();
    expect(row(lib, id)).toEqual(before);
    expect(await repo.readCover(id)).toBeNull();
    expect(await lib.covers.listFiles(generation)).not.toContain(file);
    expect(events).toEqual([]);
    expect(progress).not.toHaveBeenCalled();
  });
});
