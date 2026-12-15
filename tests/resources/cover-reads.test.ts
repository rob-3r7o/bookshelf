// P1-1d: cover reads hold the library lock in shared mode; mutations, GC and restore exclusive.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { withLibraryLock } from '../../src/core/helpers/backup/backup-general';
import { restoreBackup } from '../../src/core/helpers/backup/backup-import';
import { BookStatus } from '../../src/core/constants/enums/book-status';
import { Book } from '../../src/model/book';
import { DartDateTime } from '../../src/model/dart-date-time';
import { Repository } from '../../src/resources/repository';
import { memoryLibrary } from '../helpers/library';
import { bookEntry, jpeg, makeBackup } from '../helpers/synthetic-backup';

const d = DartDateTime.parse('2026-01-01T00:00:00.000');
const book = (title: string) =>
  new Book({
    title,
    author: 'A',
    status: BookStatus.read,
    readings: [],
    dateAdded: d,
    dateModified: d,
  });
const bytes = (n: number) => new Uint8Array([0xff, 0xd8, n]);
const tick = () => new Promise((r) => setTimeout(r, 15));

function gate() {
  let open!: () => void;
  const opened = new Promise<void>((r) => (open = r));
  return { open, opened };
}

// Run the lock tests with Web Locks (when the runtime has them) and with the Node fallback.
const backends = [
  ['web locks', () => undefined],
  [
    'fallback queue',
    () => {
      vi.stubGlobal('navigator', { ...globalThis.navigator, locks: undefined });
      return () => vi.unstubAllGlobals();
    },
  ],
] as const;

describe.each(backends)('readers–writer library lock (%s)', (_name, install) => {
  let restore: (() => void) | undefined;
  beforeEach(() => {
    restore = install() ?? undefined;
  });
  afterEach(() => restore?.());

  it('shared holders run together; exclusive waits for them and blocks new readers (FIFO)', async () => {
    const log: string[] = [];
    const r1 = gate();
    const reader1 = withLibraryLock(
      async () => {
        log.push('r1 in');
        await r1.opened;
        log.push('r1 out');
      },
      { mode: 'shared' },
    );
    const reader2 = withLibraryLock(
      () => {
        log.push('r2');
        return Promise.resolve();
      },
      { mode: 'shared' },
    );
    await tick();
    const writer = withLibraryLock(() => {
      log.push('w');
      return Promise.resolve();
    });
    const reader3 = withLibraryLock(
      () => {
        log.push('r3');
        return Promise.resolve();
      },
      { mode: 'shared' },
    );
    await tick();
    expect(log).toEqual(['r1 in', 'r2']);
    r1.open();
    await Promise.all([reader1, reader2, writer, reader3]);
    expect(log).toEqual(['r1 in', 'r2', 'r1 out', 'w', 'r3']);
  });

  it('a failing holder releases the lock', async () => {
    await expect(
      withLibraryLock(() => Promise.reject(new Error('x')), { mode: 'shared' }),
    ).rejects.toThrow();
    await expect(withLibraryLock(() => Promise.resolve(1))).resolves.toBe(1);
  });
});

describe('readCover never overlaps a replacement or a restore', () => {
  it('a read started during a cover replacement waits and returns the new cover', async () => {
    const lib = await memoryLibrary();
    const repo = new Repository(lib);
    const id = await repo.addBook(book('a'), { kind: 'set', bytes: bytes(1) });
    const g = gate();
    const entered = gate();
    const batch = lib.db.batch.bind(lib.db);
    const slow = new Repository({
      ...lib,
      db: {
        select: lib.db.select.bind(lib.db),
        batch: async (s) => {
          entered.open();
          await g.opened;
          return batch(s);
        },
      },
    });
    const replacing = slow.updateBookWithCover((await repo.getBook(id))!, {
      kind: 'set',
      bytes: bytes(2),
    });
    await entered.opened;
    let result: Uint8Array | null | undefined;
    const reading = repo.readCover(id).then((r) => (result = r));
    await tick();
    expect(result).toBeUndefined(); // waiting for the exclusive holder
    g.open();
    await replacing;
    await reading;
    expect(result).toEqual(bytes(2));
  });

  it('a read started during a restore waits and sees the restored generation', async () => {
    const lib = await memoryLibrary();
    const repo = new Repository(lib);
    await repo.addBook(book('old'), { kind: 'set', bytes: bytes(1) });
    const g = gate();
    const entered = gate();
    const restoring = restoreBackup(
      lib,
      makeBackup({ books: [bookEntry(1, { has_cover: 1 })], covers: { 1: jpeg(1) } }),
      {
        saveSafetyCopy: async () => {
          entered.open();
          await g.opened;
        },
      },
    );
    await entered.opened;
    let result: Uint8Array | null | undefined;
    const reading = repo.readCover(1).then((r) => (result = r));
    await tick();
    expect(result).toBeUndefined();
    g.open();
    await restoring;
    await reading;
    expect(result).toEqual(jpeg(1));
  });

  it('events carry an increasing revision', async () => {
    const lib = await memoryLibrary();
    const repo = new Repository(lib);
    const seen: number[] = [];
    lib.events.subscribe((e) => seen.push(e.revision));
    const start = lib.events.revision;
    await repo.insertBook(book('a'));
    await repo.insertBook(book('b'));
    expect(seen).toEqual([start + 1, start + 2]);
    expect(lib.events.revision).toBe(start + 2);
  });
});

describe('reads that start first hold off replacement, GC and restore', () => {
  async function pausedRead() {
    const lib = await memoryLibrary();
    const repo = new Repository(lib);
    const id = await repo.addBook(book('a'), { kind: 'set', bytes: bytes(1) });
    const g = gate();
    const reading = gate();
    const readFile = lib.covers.readFile.bind(lib.covers);
    lib.covers.readFile = async (gen, name) => {
      reading.open();
      await g.opened;
      return readFile(gen, name);
    };
    const result = repo.readCover(id);
    await reading.opened;
    lib.covers.readFile = readFile;
    return { lib, repo, id, release: g.open, result };
  }

  it('a replacement waits until the read finished; the read gets the old bytes', async () => {
    const { lib, repo, id, release, result } = await pausedRead();
    let written = 0;
    const writeFile = lib.covers.writeFile.bind(lib.covers);
    lib.covers.writeFile = (g, n, b) => {
      written++;
      return writeFile(g, n, b);
    };
    const replacing = repo.updateBookWithCover((await repo.getBook(id))!, {
      kind: 'set',
      bytes: bytes(2),
    });
    await tick();
    expect(written).toBe(0);
    release();
    expect(await result).toEqual(bytes(1));
    await replacing;
    expect(await repo.readCover(id)).toEqual(bytes(2));
  });

  it('a restore waits until the read finished', async () => {
    const { lib, release, result } = await pausedRead();
    let started = false;
    const restoring = restoreBackup(lib, makeBackup({ books: [bookEntry(1)] }), {
      saveSafetyCopy: () => {
        started = true;
        return Promise.resolve();
      },
    });
    await tick();
    expect(started).toBe(false);
    release();
    expect(await result).toEqual(bytes(1));
    await restoring;
  });
});
