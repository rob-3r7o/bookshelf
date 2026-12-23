// P5A-3b: the content revision grows with every change worth a new backup, in the same
// transaction, and with nothing else (plans/phase-5a.md contract 10).
import { describe, expect, it } from 'vitest';
import { createBackup } from '../../src/core/helpers/backup/backup-export';
import { restoreBackup } from '../../src/core/helpers/backup/backup-import';
import { cleanupCoverGenerations } from '../../src/resources/storage-cleanup';
import { BookStatus } from '../../src/core/constants/enums/book-status';
import { openBooksDatabase } from '../../src/database/database-provider';
import { Book } from '../../src/model/book';
import { DartDateTime } from '../../src/model/dart-date-time';
import { contentRevision } from '../../src/resources/content-revision';
import { Repository } from '../../src/resources/repository';
import { asyncDb, memoryLibrary, reopenableLibrary, type TestLibrary } from '../helpers/library';
import { bookEntry, jpeg, makeBackup } from '../helpers/synthetic-backup';

const now = DartDateTime.parse('2026-01-01T00:00:00.000');
const book = (title: string) =>
  new Book({
    title,
    author: 'A',
    status: BookStatus.read,
    readings: [],
    dateAdded: now,
    dateModified: now,
    isbn: '9780441013593',
  });

describe('content revision', () => {
  it('grows with every kind of change', async () => {
    const lib = await memoryLibrary();
    const repo = new Repository(lib);
    const id = await repo.insertBook(book('a'));
    const generation = (await repo.listBooksMissingCovers())[0]!.generation;
    const changes: [string, () => Promise<unknown>][] = [
      ['insert', () => repo.insertBook(book('b'))],
      ['edit', async () => repo.updateBook((await repo.getBook(id))!.copyWith({ title: 'c' }))],
      ['trash', () => repo.bulkSetDeleted(new Set([id]), true)],
      ['untrash', () => repo.bulkSetDeleted(new Set([id]), false)],
      [
        'downloaded cover',
        () =>
          repo.setCoverIfStillMissing(
            id,
            { isbn: '9780441013593', coversGeneration: generation },
            jpeg(1),
            null,
          ),
      ],
      ['other cover', () => repo.saveCovers(new Map([[id, { bytes: jpeg(2), blurHash: null }]]))],
      ['goal set', () => lib.challenges.change(2026, 5, null)],
      ['goal changed', () => lib.challenges.change(2026, 6, null)],
      ['goals removed', () => lib.challenges.save(null)],
      ['delete', () => repo.deleteBooksAndCovers(new Set([id]))],
      ['import', () => repo.importAdditionalBooks([book('z')])],
      ['restore', () => restoreBackup(lib, makeBackup({ books: [bookEntry(1)] }))],
    ];
    for (const [name, change] of changes) {
      const before = await contentRevision(lib.db);
      await change();
      expect(await contentRevision(lib.db), name).toBeGreaterThan(before);
    }
  });

  it('stays with a blurhash, a backup, a startup cleanup, a failed write or a failed restore', async () => {
    const lib = await memoryLibrary();
    const repo = new Repository(lib);
    await repo.addBook(book('a'), { kind: 'set', bytes: jpeg(1) });
    const before = await contentRevision(lib.db);
    const [missing] = await repo.listBooksMissingBlurHash(0, 1);
    expect(
      await repo.setBlurHashesIfCoversUnchanged([
        { id: missing!.id, token: missing!.token, blurHash: 'LKO2?U%2Tw=w' },
      ]),
    ).toEqual([missing!.id]);
    await createBackup(lib);
    await cleanupCoverGenerations(lib);
    const failing = { ...lib, db: asyncDb(lib.sql, { failAfterStatements: 1 }) };
    await expect(new Repository(failing).insertBooks([book('x'), book('y')])).rejects.toThrow();
    await expect(
      restoreBackup(failing, makeBackup({ books: [bookEntry(1), bookEntry(2)] })),
    ).rejects.toThrow();
    expect(await contentRevision(lib.db)).toBe(before);
  });

  it('a backup reports the revision it holds, though queued behind a write', async () => {
    const lib = await memoryLibrary();
    const repo = new Repository(lib);
    const writing = repo.insertBook(book('a'));
    const building = createBackup(lib);
    const later = repo.insertBook(book('b'));
    const { report } = await building;
    await Promise.all([writing, later]);
    expect(report.books).toBe(1);
    expect(report.revision).toBeLessThan(await contentRevision(lib.db));
  });

  it("a restore reports its own revision, not a following write's", async () => {
    const lib = await memoryLibrary();
    const repo = new Repository(lib);
    const restoring = restoreBackup(lib, makeBackup({ books: [bookEntry(1)] }));
    const writing = repo.insertBook(book('b'));
    const { revision } = await restoring;
    expect(revision).not.toBeNull();
    await writing;
    expect(await contentRevision(lib.db)).toBeGreaterThan(revision!);
  });

  it('survives a crash right after the commit, before any event', async () => {
    const { lib, reopen } = await reopenableLibrary();
    const before = await contentRevision(lib.db);
    const silent: TestLibrary = Object.assign(Object.create(lib) as TestLibrary, {
      events: {
        emit: () => {
          throw new Error('crashed');
        },
      },
    });
    await expect(new Repository(silent).insertBook(book('a'))).rejects.toThrow('crashed');
    expect(await contentRevision((await reopen()).db)).toBeGreaterThan(before);
  });

  it('is added to a library of web schema 5', async () => {
    const lib = await memoryLibrary();
    const repo = new Repository(lib);
    await repo.insertBook(book('a'));
    const triggers = lib.sql.select(
      "SELECT name FROM sqlite_master WHERE type = 'trigger' AND name LIKE 'web_content_%'",
    );
    expect(triggers).toHaveLength(6);
    for (const { name } of triggers) lib.sql.exec(`DROP TRIGGER ${String(name)}`);
    lib.sql.exec("DELETE FROM web_meta WHERE key = 'content_revision'");
    lib.sql.exec("UPDATE web_meta SET value = '5' WHERE key = 'web_schema_version'");
    openBooksDatabase(lib.sql, { now: '2026-12-23T00:00:00.000' });
    const before = await contentRevision(lib.db);
    await repo.insertBook(book('b'));
    expect(await contentRevision(lib.db)).toBeGreaterThan(before);
  });
});
