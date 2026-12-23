// P5B-2: the facts of the diagnostics page: missing and failing browser APIs, the counts, the
// database check and the report, which must not carry anything out of the library (contract 8).
import { describe, expect, it, vi } from 'vitest';
import { openBooksDatabase } from '../../src/database/database-provider';
import { sqlDbFromOo1 } from '../../src/database/sql-db';
import {
  askToKeepData,
  buildReport,
  checkDatabase,
  formatSize,
  readAppFacts,
  readLibraryCounts,
  readOfflineReady,
  readStorageFacts,
  type DiagnosticsFacts,
} from '../../src/logic/diagnostics';
import { Repository } from '../../src/resources/repository';
import { asyncDb, memoryLibrary } from '../helpers/library';
import { memoryDbWithHandle, sqlite3Module } from '../helpers/sqlite';
import { makeBook } from '../ui/helpers/books';

const fail = () => Promise.reject(new Error('Zanzibar Quokka said no'));
const throws = () => {
  throw new Error('no');
};
const noStorage = { used: null, available: null, persisted: null, canAsk: false };

describe('facts about the app and the browser', () => {
  const media = (matching: string) => (query: string) => ({
    matches: query === `(display-mode: ${matching})`,
  });

  it('tells an installed app from a tab', () => {
    const nav = { userAgent: 'UA', onLine: true };
    expect(readAppFacts('1', nav, media('standalone'))).toEqual({
      version: '1',
      browser: 'UA',
      openedAs: 'app',
      online: true,
    });
    expect(readAppFacts('1', nav, media('browser')).openedAs).toBe('tab');
    expect(readAppFacts('1', { standalone: true }, undefined).openedAs).toBe('app');
  });

  it('says it does not know what the browser does not say', () => {
    expect(readAppFacts('1', {}, undefined)).toEqual({
      version: '1',
      browser: null,
      openedAs: null,
      online: null,
    });
    expect(readAppFacts('1', {}, throws).openedAs).toBeNull();
  });

  it('is ready for offline use with an active service worker only', async () => {
    const worker = (registration: unknown) => ({
      serviceWorker: { getRegistration: () => Promise.resolve(registration as { active?: null }) },
    });
    expect(await readOfflineReady(worker({ active: {} }))).toBe(true);
    expect(await readOfflineReady(worker({ active: null }))).toBe(false);
    expect(await readOfflineReady(worker(undefined))).toBe(false);
    expect(await readOfflineReady({})).toBeNull();
    expect(await readOfflineReady({ serviceWorker: { getRegistration: fail } })).toBeNull();
    const denied = {
      get serviceWorker(): never {
        throw new Error('SecurityError');
      },
    };
    expect(await readOfflineReady(denied)).toBeNull();
  });

  it('reads the space and the promise', async () => {
    const storage = {
      estimate: () => Promise.resolve({ usage: 100, quota: 1000 }),
      persisted: () => Promise.resolve(false),
      persist: () => Promise.resolve(true),
    };
    expect(await readStorageFacts({ storage })).toEqual({
      used: 100,
      available: 900,
      persisted: false,
      canAsk: true,
    });
  });

  it('survives missing, rejecting, throwing and empty storage APIs', async () => {
    expect(await readStorageFacts({})).toEqual(noStorage);
    expect(await readStorageFacts({ storage: {} })).toEqual(noStorage);
    expect(await readStorageFacts({ storage: { estimate: fail, persisted: fail } })).toEqual(
      noStorage,
    );
    expect(await readStorageFacts({ storage: { estimate: throws, persisted: throws } })).toEqual(
      noStorage,
    );
    expect(await readStorageFacts({ storage: { estimate: () => Promise.resolve({}) } })).toEqual(
      noStorage,
    );
  });

  it('asks again and says the outcome', async () => {
    vi.stubGlobal('localStorage', { setItem: () => undefined });
    const storage = (persist: () => Promise<boolean>) => ({
      storage: { persisted: () => Promise.resolve(false), persist },
    });
    expect(await askToKeepData(storage(() => Promise.resolve(true)))).toBe('granted');
    expect(await askToKeepData(storage(() => Promise.resolve(false)))).toBe('denied');
    expect(await askToKeepData(storage(fail))).toBe('denied');
    expect(await askToKeepData({})).toBe('unsupported');
    vi.stubGlobal('localStorage', { setItem: throws });
    expect(await askToKeepData(storage(() => Promise.resolve(true)))).toBe('unsupported');
    vi.unstubAllGlobals();
  });
});

describe('library counts', () => {
  it('counts books, deleted books, covers and goals', async () => {
    const lib = await memoryLibrary();
    const repo = new Repository(lib);
    for (const title of ['a', 'b', 'c', 'd'])
      await repo.insertBook(makeBook(0, { id: null, title }));
    lib.sql.exec('UPDATE booksTable SET deleted = 1 WHERE id = 4');
    // Book 1 has its file, book 2 lost it, book 3 (flag only) never had a mapping.
    lib.sql.exec('UPDATE booksTable SET has_cover = 1 WHERE id IN (1, 2, 3)');
    lib.sql.exec("INSERT INTO web_covers (book_id, file) VALUES (1, '1.jpg'), (2, '2.jpg')");
    await lib.covers.writeFile('g0', '1.jpg', new Uint8Array([1]));
    await lib.challenges.change(2025, 10, null);
    await lib.challenges.change(2026, null, 500);
    expect(await readLibraryCounts(lib)).toEqual({
      books: 3,
      deletedBooks: 1,
      coversExpected: 3,
      coversMissing: 2,
      goals: 2,
    });
  });

  it('is all zero in an empty library, without looking for cover files', async () => {
    const lib = await memoryLibrary();
    const list = vi.spyOn(lib.covers, 'listFiles');
    expect(await readLibraryCounts(lib)).toEqual({
      books: 0,
      deletedBooks: 0,
      coversExpected: 0,
      coversMissing: 0,
      goals: 0,
    });
    expect(list).not.toHaveBeenCalled();
  });

  it('keeps what it can when a part cannot be read', async () => {
    const lib = await memoryLibrary();
    await new Repository(lib).insertBook(makeBook(0, { id: null, title: 'a' }));
    lib.sql.exec('UPDATE booksTable SET has_cover = 1');
    vi.spyOn(lib.covers, 'listFiles').mockImplementation(fail);
    vi.spyOn(lib.challenges, 'load').mockResolvedValue('Zanzibar is not JSON');
    expect(await readLibraryCounts(lib)).toEqual({
      books: 1,
      deletedBooks: 0,
      coversExpected: 1,
      coversMissing: null,
      goals: null,
    });
    expect(await readLibraryCounts({ ...lib, db: { ...lib.db, select: fail } })).toMatchObject({
      books: null,
      deletedBooks: null,
      coversExpected: null,
    });
  });
});

describe('database check', () => {
  async function guarded() {
    const sqlite3 = await sqlite3Module();
    const handle = new sqlite3.oo1.DB(':memory:', 'c');
    // With the worker's authorizer, which refuses some statements.
    const sql = sqlDbFromOo1(handle, sqlite3);
    openBooksDatabase(sql, { now: '2026-12-15T00:00:00.000' });
    return sql;
  }

  it('is OK on a healthy database and writes nothing', async () => {
    const sql = await guarded();
    sql.exec("INSERT INTO booksTable (title) VALUES ('a')");
    const changes = () => sql.select('SELECT total_changes() AS n')[0]!.n;
    const before = changes();
    const db = asyncDb(sql);
    const select = vi.spyOn(db, 'select');
    expect(await checkDatabase(db)).toBe('ok');
    expect(select.mock.calls).toEqual([['PRAGMA quick_check']]);
    expect(changes()).toBe(before);
  });

  it('finds a damaged file', async () => {
    const good = await memoryDbWithHandle();
    openBooksDatabase(good.sql, { now: '2026-12-15T00:00:00.000' });
    for (let i = 0; i < 500; i++)
      good.sql.exec('INSERT INTO booksTable (title) VALUES (?)', ['t'.repeat(100) + i]);
    const bytes = good.serialize();
    // The second half of the file, but not the first page with the schema.
    bytes.fill(0xab, Math.floor(bytes.length / 2));
    const damaged = await memoryDbWithHandle(bytes);
    expect(await checkDatabase(asyncDb(damaged.sql))).toBe('problems');
  });

  it('tells problems from a check that did not run', async () => {
    const answers = (rows: Record<string, string>[]) => ({ select: () => Promise.resolve(rows) });
    const rejects = (message: string) => ({
      select: () => Promise.reject(new Error(message)),
    });
    expect(await checkDatabase(answers([{ quick_check: '*** in database main ***' }]))).toBe(
      'problems',
    );
    expect(await checkDatabase(answers([]))).toBe('failed');
    expect(await checkDatabase(rejects('SQLITE_CORRUPT: database disk image is malformed'))).toBe(
      'problems',
    );
    expect(await checkDatabase(rejects('The database is no longer available: closed'))).toBe(
      'failed',
    );
  });
});

describe('the report', () => {
  const facts: DiagnosticsFacts = {
    app: { version: '1.2.3', browser: 'UA\n1', openedAs: 'tab', online: false },
    offlineReady: true,
    storage: { used: 1536, available: 3 * 1024 ** 3, persisted: false, canAsk: true },
    counts: { books: 12, deletedBooks: 1, coversExpected: 5, coversMissing: 0, goals: 2 },
    check: 'ok',
  };

  it('is stable Name: value lines', () => {
    expect(buildReport(facts).split('\n')).toEqual([
      'Report: Bookshelf diagnostics',
      'App version: 1.2.3',
      'Browser: UA 1',
      'Opened as: browser tab',
      'Connection: offline',
      'Offline use: ready',
      'Storage used: 1.5 KB',
      'Storage available: 3.0 GB',
      'Browser promised to keep data: no',
      'Books: 12',
      'Deleted books: 1',
      'Covers expected: 5',
      'Covers missing: 0',
      'Reading goals: 2',
      'Database check: OK',
    ]);
  });

  it('says what is not known or not read yet', () => {
    const report = buildReport({
      app: { version: '1', browser: null, openedAs: null, online: null },
      offlineReady: null,
      storage: noStorage,
      counts: undefined,
      check: undefined,
    });
    expect(report).toContain('Browser: not available');
    expect(report).toContain('Storage used: not available');
    expect(report).toContain('Browser promised to keep data: not available');
    expect(report).toContain('Books: still checking');
    expect(report).toContain('Database check: not run');
  });

  it('carries nothing out of the library, not even through an error', async () => {
    const lib = await memoryLibrary();
    await new Repository(lib).insertBook(
      makeBook(0, {
        id: null,
        title: 'Zanzibar Title',
        subtitle: 'Zanzibar Subtitle',
        author: 'Quokka Author',
        publisher: 'Quokka Publisher',
        isbn: '9780000000002',
        notes: 'Zanzibar notes',
        myReview: 'Zanzibar review',
        tags: 'zanzibar-tag',
      }),
    );
    lib.sql.exec('UPDATE booksTable SET has_cover = 1');
    lib.sql.exec("INSERT INTO web_covers (book_id, file) VALUES (1, 'quokka-file.jpg')");
    const report = async (db: typeof lib.db) =>
      buildReport({
        ...facts,
        counts: await readLibraryCounts({ ...lib, db }),
        check: await checkDatabase(db),
      });
    const secrets = /zanzibar|quokka|9780000000002/i;
    expect(await report(lib.db)).toContain('Books: 1');
    expect(await report(lib.db)).not.toMatch(secrets);
    expect(await report({ ...lib.db, select: fail })).not.toMatch(secrets);
  });

  it('writes sizes in the nearest unit', () => {
    expect([0, 1023, 1024, 1024 ** 2, 5 * 1024 ** 4].map(formatSize)).toEqual([
      '0 B',
      '1023 B',
      '1.0 KB',
      '1.0 MB',
      '5.0 TB',
    ]);
  });
});
