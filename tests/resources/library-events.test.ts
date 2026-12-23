// P1-1c: one event per completed write, none on rollback, listener errors isolated.
import { describe, expect, it, vi } from 'vitest';
import { restoreBackup } from '../../src/core/helpers/backup/backup-import';
import { BookStatus } from '../../src/core/constants/enums/book-status';
import { Book } from '../../src/model/book';
import { DartDateTime } from '../../src/model/dart-date-time';
import { LibraryEvents, type LibraryEvent } from '../../src/resources/library-events';
import { Repository } from '../../src/resources/repository';
import { asyncDb, memoryLibrary, onSafetyCopy } from '../helpers/library';
import { bookEntry, makeBackup } from '../helpers/synthetic-backup';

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

async function recorded() {
  const lib = await memoryLibrary();
  const seen: LibraryEvent[] = [];
  lib.events.subscribe((e) => seen.push(e));
  return { lib, seen, repo: new Repository(lib) };
}

describe('LibraryEvents', () => {
  it('unsubscribe stops delivery; a throwing listener does not affect others or the emitter', () => {
    const events = new LibraryEvents();
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const got: string[] = [];
    events.subscribe(() => {
      throw new Error('listener bug');
    });
    const off = events.subscribe((e) => got.push(e.kind));
    expect(() => events.emit({ kind: 'books' })).not.toThrow();
    off();
    events.emit({ kind: 'books' });
    expect(got).toEqual(['books']);
    expect(error).toHaveBeenCalled();
    error.mockRestore();
  });
});

describe('repository, challenges and restore emit through the library', () => {
  it('one event per completed write', async () => {
    const { lib, seen, repo } = await recorded();
    const id = await repo.insertBook(book('a'));
    await repo.importAdditionalBooks([book('b'), book('c')]);
    await repo.updateBook((await repo.getBook(id))!.copyWith({ title: 'a2' }));
    await repo.deleteBooks(new Set([id]));
    await lib.challenges.change(2026, 10, null);
    await restoreBackup(lib, makeBackup({ books: [bookEntry(1)] }), { skipSafetyCopy: true });
    expect(seen.map((e) => e.kind)).toEqual([
      'books',
      'books',
      'books',
      'books',
      'challenges',
      'all',
    ]);
  });

  it('no event when a write fails or a restore is refused', async () => {
    const { lib, seen } = await recorded();
    const failing = new Repository({ ...lib, db: asyncDb(lib.sql, { failBatch: true }) });
    await expect(failing.insertBook(book('x'))).rejects.toThrow();
    await expect(
      restoreBackup(lib, makeBackup({ booksText: '{not json' }), { skipSafetyCopy: true }),
    ).rejects.toThrow();
    expect(seen).toEqual([]);
  });

  it('a throwing listener does not turn a committed write into a failure', async () => {
    const { lib, repo } = await recorded();
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    lib.events.subscribe(() => {
      throw new Error('listener bug');
    });
    await expect(repo.insertBook(book('kept'))).resolves.toBeGreaterThan(0);
    expect((await repo.getAllBooks()).map((b) => b.title)).toEqual(['kept']);
    error.mockRestore();
  });
});

describe('review follow-ups (P1-1c)', () => {
  it('an async listener rejection is logged, not left unhandled', async () => {
    const events = new LibraryEvents();
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    events.subscribe(() => Promise.reject(new Error('async listener bug')));
    events.emit({ kind: 'books' });
    await new Promise((r) => setTimeout(r, 0));
    expect(error).toHaveBeenCalledWith('Library listener failed', expect.any(Error));
    error.mockRestore();
  });

  it('cover composites, saveCovers, challenge save and a refused restore', async () => {
    const { lib, seen, repo } = await recorded();
    const id = await repo.addBook(book('a'), { kind: 'set', bytes: new Uint8Array([1]) });
    await repo.updateBookWithCover((await repo.getBook(id))!, { kind: 'remove' });
    await repo.saveCovers(new Map([[id, { bytes: new Uint8Array([2]), blurHash: null }]]));
    await repo.deleteBooksAndCovers(new Set([id]));
    await lib.challenges.save('{"year":2026,"books":1,"pages":null}');
    await expect(lib.challenges.save('not json')).rejects.toThrow();
    await expect(
      restoreBackup(
        onSafetyCopy(lib, () => Promise.reject(new Error('disk full'))),
        makeBackup({ books: [bookEntry(1)] }),
      ),
    ).rejects.toThrow();
    expect(seen.map((e) => e.kind)).toEqual(['books', 'books', 'books', 'books', 'challenges']);
  });

  it('browserLibrary returns one library (one event source) per database client', async () => {
    const { browserLibrary } = await import('../../src/resources/library');
    const fake = {} as Parameters<typeof browserLibrary>[0];
    expect(browserLibrary(fake)).toBe(browserLibrary(fake));
    expect(browserLibrary(fake).events).toBe(browserLibrary(fake).challenges['events']);
  });
});
