// P5A-4: the job, missing-covers and backup-reminder stores (plans/phase-5a.md contracts 5, 6, 9, 10).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { withLibraryLock } from '../../src/core/helpers/backup/backup-general';
import { parseBackup } from '../../src/core/helpers/backup/backup-import';
import { prepareMerge } from '../../src/core/helpers/backup/backup-merge';
import { BookStatus } from '../../src/core/constants/enums/book-status';
import {
  BACKUP_MAX_AGE_MS,
  createBackupReminderStore,
  REMINDER_PAUSE_MS,
} from '../../src/logic/backup-reminder-store';
import type { MissingCoversDeps } from '../../src/logic/download-missing-covers';
import { createLibraryJobStore } from '../../src/logic/library-job-store';
import { createMissingCoversStore, expectedMinutes } from '../../src/logic/missing-covers-store';
import type { CoverDownloadResult } from '../../src/logic/open-library/download-cover';
import type { PrefStorage } from '../../src/logic/persist';
import { Book } from '../../src/model/book';
import { DartDateTime } from '../../src/model/dart-date-time';
import { Repository } from '../../src/resources/repository';
import { undoableImport } from '../../src/resources/undo-import';
import { memoryLibrary, type TestLibrary } from '../helpers/library';
import { bookEntry, makeBackup } from '../helpers/synthetic-backup';

const DAY = 24 * 60 * 60_000;
const at = DartDateTime.parse('2026-01-01T00:00:00.000');
const book = (title: string, isbn: string | null = null) =>
  new Book({
    title,
    author: 'A',
    status: BookStatus.read,
    readings: [],
    dateAdded: at,
    dateModified: at,
    isbn,
  });
function memoryStorage(): PrefStorage {
  const items = new Map<string, string>();
  return { getItem: (k) => items.get(k) ?? null, setItem: (k, v) => void items.set(k, v) };
}
const pickedFile = (id: number, name = 'mine.backup') =>
  new File([makeBackup({ books: [bookEntry(id)] }) as BlobPart], name);

/** Holds the library lock: every job waits until `release`. */
async function holdLock() {
  let release!: () => void;
  let entered!: () => void;
  const isHeld = new Promise<void>((r) => (entered = r));
  const done = withLibraryLock(
    () =>
      new Promise<void>((r) => {
        release = r;
        entered();
      }),
  );
  await isHeld;
  return async () => {
    release();
    await done;
  };
}

async function setup(lib?: TestLibrary) {
  const library = lib ?? (await memoryLibrary());
  const repo = new Repository(library);
  await repo.insertBook(book('one'));
  const reminder = createBackupReminderStore(library, { storage: memoryStorage() });
  const unload = new EventTarget();
  const jobs = createLibraryJobStore(library, reminder, unload);
  await reminder.getState().refresh();
  const closingIsWarned = () => {
    const e = new Event('beforeunload', { cancelable: true });
    unload.dispatchEvent(e);
    return e.defaultPrevented;
  };
  return { lib: library, repo, reminder, jobs, closingIsWarned };
}

describe('library jobs', () => {
  beforeEach(() => void vi.spyOn(console, 'warn').mockImplementation(() => undefined));
  afterEach(() => void vi.restoreAllMocks());

  it('one at a time: a second job does not start', async () => {
    const { jobs, repo } = await setup();
    const release = await holdLock();
    const first = jobs.getState().buildBackup();
    expect(jobs.getState().job).toEqual({ kind: 'backup' });
    expect(await jobs.getState().restore({ from: 'file', file: pickedFile(9) })).toBe(false);
    expect(await jobs.getState().importBooks([book('x')], { skipPresent: true, skipped: [] })).toBe(
      false,
    );
    await release();
    expect(await first).toBe(true);
    expect(jobs.getState().job).toBeNull();
    expect((await repo.getAllBooks()).map((b) => b.title)).toEqual(['one']);
  });

  it('a backup: report and file; leaving drops the file and keeps the report', async () => {
    const { jobs } = await setup();
    await jobs.getState().buildBackup();
    const { report, file } = jobs.getState();
    expect(report).toMatchObject({ status: 'done', kind: 'backup', report: { books: 1 } });
    expect(
      parseBackup(new Uint8Array(await file!.data.arrayBuffer())).books.map((b) => b.title),
    ).toEqual(['one']);
    jobs.getState().leaveScreen();
    expect(jobs.getState().file).toBeNull();
    expect(jobs.getState().report).toBe(report);
    jobs.getState().dismissReport();
    expect(jobs.getState().report).toBeNull();
  });

  it('leaving before it is ready cancels it; its completion never shows, also after a newer job', async () => {
    const { jobs } = await setup();
    const release = await holdLock();
    const old = jobs.getState().buildBackup();
    jobs.getState().leaveScreen();
    expect(jobs.getState()).toMatchObject({ job: null, report: null, file: null });
    const newer = jobs.getState().buildCsv();
    expect(jobs.getState().job).toEqual({ kind: 'csv-export' });
    expect(await newer).toBe(true);
    await release();
    expect(await old).toBe(false);
    expect(jobs.getState().report).toMatchObject({ kind: 'csv-export', status: 'done' });
    expect(jobs.getState().file!.name).toMatch(/\.csv$/);
  });

  it('a failed restore keeps what it was restoring, to offer it again without a copy', async () => {
    const { jobs, lib, repo } = await setup();
    lib.safetyCopies.beforeWrite = () => {
      throw new Error('full');
    };
    const source = { from: 'file', file: pickedFile(5) } as const;
    expect(await jobs.getState().restore(source)).toBe(false);
    jobs.getState().leaveScreen();
    const report = jobs.getState().report!;
    expect(report).toMatchObject({ kind: 'restore', error: { code: 'safety-copy-failed' } });
    expect(report).toHaveProperty('source', source);
    expect(await jobs.getState().restore(source, { skipSafetyCopy: true })).toBe(true);
    expect((await repo.getAllBooks()).map((b) => b.id)).toEqual([5]);
  });

  it('a restore goes on after leaving, warns before closing only while it runs', async () => {
    const { jobs, repo, closingIsWarned } = await setup();
    expect(closingIsWarned()).toBe(false);
    const release = await holdLock();
    const restoring = jobs.getState().restore({ from: 'file', file: pickedFile(5) });
    jobs.getState().leaveScreen();
    expect(jobs.getState().job).toEqual({ kind: 'restore' });
    expect(closingIsWarned()).toBe(true);
    await release();
    expect(await restoring).toBe(true);
    expect(closingIsWarned()).toBe(false);
    expect((await repo.getAllBooks()).map((b) => b.id)).toEqual([5]);
    expect(jobs.getState().report).toMatchObject({ kind: 'restore', from: 'file' });
  });

  it('a merge: warns before closing while it runs, drops a ready file; a failure can go on without a copy', async () => {
    const { jobs, lib, repo, closingIsWarned } = await setup();
    const prepared = await prepareMerge(lib, { name: 'mine.backup', bytes: pickedFile(9) });
    const request = {
      prepared,
      choices: { answers: prepared.matches.suggested, goals: 'mine' as const },
    };
    await jobs.getState().buildCsv();
    lib.safetyCopies.beforeWrite = () => {
      throw new Error('full');
    };
    const release = await holdLock();
    const merging = jobs.getState().merge(request);
    expect(jobs.getState()).toMatchObject({ job: { kind: 'merge' }, file: null });
    expect(closingIsWarned()).toBe(true);
    jobs.getState().leaveScreen();
    expect(jobs.getState().job).toEqual({ kind: 'merge' });
    await release();
    expect(await merging).toBe(false);
    expect(closingIsWarned()).toBe(false);
    expect(jobs.getState().report).toMatchObject({
      status: 'failed',
      kind: 'merge',
      error: { code: 'safety-copy-failed' },
      request,
    });
    expect(await jobs.getState().merge(request, { skipSafetyCopy: true })).toBe(true);
    expect(jobs.getState().report).toMatchObject({
      status: 'done',
      kind: 'merge',
      report: { added: 1, changed: 0 },
    });
    expect(await repo.getAllBooks()).toHaveLength(2);
  });

  it('adding books of an earlier copy: runs alone, and leaves no report', async () => {
    const { jobs, closingIsWarned } = await setup();
    let end!: (value: string) => void;
    const adding = jobs.getState().addBooks(() => new Promise<string>((r) => (end = r)));
    expect(jobs.getState().job).toEqual({ kind: 'add-books' });
    expect(closingIsWarned()).toBe(true);
    jobs.getState().leaveScreen();
    expect(jobs.getState().job).toEqual({ kind: 'add-books' });
    const second = vi.fn(() => Promise.resolve(1));
    expect(await jobs.getState().addBooks(second)).toBeNull();
    expect(second).not.toHaveBeenCalled();
    expect(await jobs.getState().buildBackup()).toBe(false);
    end('done');
    expect(await adding).toBe('done');
    expect(closingIsWarned()).toBe(false);
    expect(jobs.getState()).toMatchObject({ job: null, report: null });
    await expect(
      jobs.getState().addBooks(() => Promise.reject(new Error('no room'))),
    ).rejects.toThrow('no room');
    expect(jobs.getState().job).toBeNull();
  });

  it('a failure is a report with the error; the next job clears it', async () => {
    const { jobs, closingIsWarned } = await setup();
    expect(await jobs.getState().restore({ from: 'file', file: new File(['no'], 'x') })).toBe(
      false,
    );
    expect(jobs.getState().report).toMatchObject({
      status: 'failed',
      kind: 'restore',
      error: { code: 'not-a-zip' },
    });
    expect(closingIsWarned()).toBe(false);
    const next = jobs.getState().buildBackup();
    expect(jobs.getState().report).toBeNull();
    expect(await next).toBe(true);
  });

  it('import: ids, books left out and skipped rows', async () => {
    const { jobs } = await setup();
    const skipped = [{ row: 3, code: 'unreadable', reason: 'x' }] as const;
    const books = [book('one'), book('two')];
    await jobs.getState().importBooks(books, { skipPresent: true, skipped });
    expect(jobs.getState().report).toEqual({
      status: 'done',
      kind: 'csv-import',
      ids: [2],
      present: 1,
      trashed: 0,
      skipped,
    });
    await jobs.getState().importBooks(books, { skipPresent: false, skipped: [] });
    expect(jobs.getState().report).toMatchObject({ ids: [3, 4], present: 0 });
  });

  it('undoing an import: how many books went and how many stayed', async () => {
    const { jobs, lib, repo } = await setup();
    await jobs.getState().importBooks([book('a'), book('b')], { skipPresent: true, skipped: [] });
    const { id } = (await undoableImport(lib.db))!;
    await repo.bulkUpdateBookAuthor(new Set([id]), 'Other');
    expect(await jobs.getState().undoImport(id)).toBe(true);
    expect(jobs.getState().report).toEqual({
      status: 'done',
      kind: 'undo-import',
      removed: 1,
      kept: 1,
    });
    expect((await repo.getAllBooks()).map((b) => b.title)).toEqual(['one', 'a']);
    // Asked twice: the second time there is nothing left to undo.
    expect(await jobs.getState().undoImport(id)).toBe(false);
    expect(jobs.getState().report).toMatchObject({ status: 'failed', kind: 'undo-import' });
    expect(await repo.getAllBooks()).toHaveLength(2);
  });

  it('undoing an import runs alone, and goes on when the screen is left', async () => {
    const { jobs, lib, repo } = await setup();
    await jobs.getState().importBooks([book('a')], { skipPresent: true, skipped: [] });
    const { id } = (await undoableImport(lib.db))!;
    const release = await holdLock();
    const undoing = jobs.getState().undoImport(id);
    expect(jobs.getState()).toMatchObject({ job: { kind: 'undo-import' }, report: null });
    expect(await jobs.getState().undoImport(id)).toBe(false);
    expect(await jobs.getState().restore({ from: 'file', file: pickedFile(9) })).toBe(false);
    expect(await jobs.getState().buildBackup()).toBe(false);
    jobs.getState().leaveScreen();
    await release();
    expect(await undoing).toBe(true);
    expect(jobs.getState()).toMatchObject({ job: null, report: { removed: 1, kept: 0 } });
    expect((await repo.getAllBooks()).map((b) => b.title)).toEqual(['one']);

    await jobs.getState().importBooks([book('b')], { skipPresent: true, skipped: [] });
    const next = (await undoableImport(lib.db))!;
    const releaseAgain = await holdLock();
    const restoring = jobs.getState().restore({ from: 'file', file: pickedFile(9) });
    expect(await jobs.getState().undoImport(next.id)).toBe(false);
    await releaseAgain();
    await restoring;
    expect((await repo.getAllBooks()).map((b) => b.id)).toEqual([9]);
  });

  it('the safety copy: none yet, then swapping back and forth', async () => {
    const { jobs, repo } = await setup();
    expect(await jobs.getState().restore({ from: 'safety-copy' })).toBe(false);
    await jobs.getState().restore({ from: 'file', file: pickedFile(5) });
    expect(await jobs.getState().restore({ from: 'safety-copy' })).toBe(true);
    expect((await repo.getAllBooks()).map((b) => b.title)).toEqual(['one']);
    await jobs.getState().restore({ from: 'safety-copy' });
    expect((await repo.getAllBooks()).map((b) => b.id)).toEqual([5]);
  });
});

describe('what counts as a backup', () => {
  it('only a saved file; a change while building or while sharing keeps the library dirty', async () => {
    const { jobs, reminder, repo } = await setup();
    const r = () => reminder.getState();
    await jobs.getState().buildBackup();
    expect(r()).toMatchObject({ dirty: true, lastBackupAt: null });
    const file = jobs.getState().file!;
    jobs.getState().fileSaved(file);
    await r().refresh();
    expect(r().dirty).toBe(false);
    expect(r().lastBackupAt).toBe(file.backup!.at);

    await jobs.getState().buildBackup();
    const shared = jobs.getState().file!;
    await repo.insertBook(book('while share() is open'));
    jobs.getState().fileSaved(shared);
    await r().refresh();
    expect(r().dirty).toBe(true);
  });

  it('an older file saved late never moves the last backup back', async () => {
    const { jobs, reminder, repo } = await setup();
    await jobs.getState().buildBackup();
    const older = jobs.getState().file!;
    await repo.insertBook(book('two'));
    await jobs.getState().buildBackup();
    jobs.getState().fileSaved(jobs.getState().file!);
    const { lastBackupAt, lastRevision } = reminder.getState();
    jobs.getState().fileSaved(older);
    await reminder.getState().refresh();
    expect(reminder.getState()).toMatchObject({ lastBackupAt, lastRevision, dirty: false });
  });

  it('a CSV file is no backup', async () => {
    const { jobs, reminder } = await setup();
    await jobs.getState().buildCsv();
    jobs.getState().fileSaved(jobs.getState().file!);
    expect(reminder.getState()).toMatchObject({ lastBackupAt: null, dirty: true });
  });

  it('restoring a picked file makes the library clean, restoring the safety copy does not', async () => {
    const { jobs, reminder, repo } = await setup();
    await jobs.getState().restore({ from: 'file', file: pickedFile(5) });
    await reminder.getState().refresh();
    expect(reminder.getState()).toMatchObject({ dirty: false, lastBackupAt: null });
    await jobs.getState().restore({ from: 'safety-copy' });
    await reminder.getState().refresh();
    expect(reminder.getState().dirty).toBe(true);

    // A change queued right behind the restore is not in the picked file.
    const restoring = jobs.getState().restore({ from: 'file', file: pickedFile(6) });
    await vi.waitFor(async () => expect((await repo.getAllBooks())[0]!.id).toBe(6));
    await repo.insertBook(book('after'));
    await restoring;
    await reminder.getState().refresh();
    expect(reminder.getState().dirty).toBe(true);
  });
});

describe('when the reminder shows', () => {
  const T0 = Date.parse('2026-03-01T12:00:00Z');
  beforeEach(() => void vi.useFakeTimers({ toFake: ['Date'], now: T0 }));
  afterEach(() => void vi.useRealTimers());

  async function reminderAt(opts: { books?: boolean } = {}) {
    const lib = await memoryLibrary();
    const repo = new Repository(lib);
    if (opts.books !== false) await repo.insertBook(book('one'));
    const storage = memoryStorage();
    const open = async () => {
      const store = createBackupReminderStore(lib, { storage });
      await store.getState().refresh();
      return store;
    };
    const dueAt = async (time: number) => {
      vi.setSystemTime(time);
      return (await open()).getState().due; // as after a reload
    };
    return { lib, repo, open, dueAt };
  }

  it('first start: 7 days from when the library first has books', async () => {
    const { repo, dueAt } = await reminderAt({ books: false });
    expect(await dueAt(T0 + 100 * DAY)).toBe(false);
    await repo.insertBook(book('first'));
    expect(await dueAt(T0 + 101 * DAY)).toBe(false);
    expect(await dueAt(T0 + 108 * DAY - 1)).toBe(false);
    expect(await dueAt(T0 + 108 * DAY)).toBe(true);
  });

  it('30 days after a backup, only if something changed', async () => {
    const { repo, open, dueAt } = await reminderAt();
    const store = await open();
    const { contentRevision } = await import('../../src/resources/content-revision');
    store.getState().recordBackup(await contentRevision(repo['lib'].db), T0);
    expect(await dueAt(T0 + 90 * DAY)).toBe(false);
    await repo.insertBook(book('new'));
    expect(await dueAt(T0 + 90 * DAY)).toBe(true);
    store.getState().recordBackup(await contentRevision(repo['lib'].db), T0 + 90 * DAY);
    await repo.insertBook(book('newer'));
    expect(await dueAt(T0 + 90 * DAY + BACKUP_MAX_AGE_MS - 1)).toBe(false);
    expect(await dueAt(T0 + 90 * DAY + BACKUP_MAX_AGE_MS)).toBe(true);
  });

  it('"Later" for 7 days; off with the switch', async () => {
    const { open, dueAt } = await reminderAt();
    await open();
    expect(await dueAt(T0 + 8 * DAY)).toBe(true);
    const store = await open();
    store.getState().snooze();
    expect(store.getState().due).toBe(false);
    expect(await dueAt(T0 + 8 * DAY + REMINDER_PAUSE_MS - 1)).toBe(false);
    expect(await dueAt(T0 + 8 * DAY + REMINDER_PAUSE_MS)).toBe(true);
    (await open()).getState().setEnabled(false);
    expect(await dueAt(T0 + 99 * DAY)).toBe(false);
    (await open()).getState().setEnabled(true);
    expect(await dueAt(T0 + 99 * DAY)).toBe(true);
  });

  it('a clock that goes back hides it for 7 days at most', async () => {
    const { repo, open, dueAt } = await reminderAt();
    const { contentRevision } = await import('../../src/resources/content-revision');
    vi.setSystemTime(T0 + 1000 * DAY); // wrong date, corrected later
    const store = await open();
    store.getState().recordBackup(await contentRevision(repo['lib'].db), Date.now());
    await repo.insertBook(book('new'));
    expect(await dueAt(T0)).toBe(false);
    expect(await dueAt(T0 + 7 * DAY)).toBe(true);
  });

  it('a backup made while the clock was wrong does not outlast the next one', async () => {
    const { repo, open, dueAt } = await reminderAt();
    const { contentRevision } = await import('../../src/resources/content-revision');
    const revision = () => contentRevision(repo['lib'].db);
    vi.setSystemTime(T0 + 1000 * DAY);
    (await open()).getState().recordBackup(await revision(), Date.now());
    vi.setSystemTime(T0);
    const store = await open();
    expect(store.getState().lastBackupAt).toBe(T0);
    await repo.insertBook(book('two'));
    store.getState().recordBackup(await revision(), T0);
    expect(store.getState().lastBackupAt).toBe(T0);
    await repo.insertBook(book('three'));
    expect(await dueAt(T0 + BACKUP_MAX_AGE_MS)).toBe(true);
  });

  it('a new database starts over: old backups say nothing about it', async () => {
    const storage = memoryStorage();
    const first = await memoryLibrary();
    const old = createBackupReminderStore(first, { storage });
    await old.getState().refresh();
    old.getState().recordBackup(500, T0);

    const lib = await memoryLibrary(); // the browser deleted the library, not the preferences
    await new Repository(lib).insertBook(book('one'));
    const store = createBackupReminderStore(lib, { storage });
    await store.getState().refresh();
    expect(store.getState()).toMatchObject({ lastBackupAt: null, lastRevision: null, dirty: true });
    store.getState().recordBackup(store.getState().revision!, T0);
    expect(store.getState().dirty).toBe(false);
  });

  it('is not due for a moment after restoring a picked file; says when it has loaded', async () => {
    const { lib, open } = await reminderAt();
    await open();
    vi.setSystemTime(T0 + 8 * DAY);
    const store = createBackupReminderStore(lib, { storage: memoryStorage() });
    expect(store.getState()).toMatchObject({ loaded: false, revision: null });
    const real = await open();
    expect(real.getState()).toMatchObject({ loaded: true, due: true });
    const seen: boolean[] = [];
    real.subscribe((s) => seen.push(s.due));
    real.getState().recordRestoredFile(real.getState().revision! + 5);
    expect(seen).toEqual([false]);
  });

  it('follows library changes while started', async () => {
    const { repo, open } = await reminderAt();
    await open();
    vi.setSystemTime(T0 + 8 * DAY);
    const store = await open();
    const stop = store.getState().start();
    await repo.bulkSetDeleted(new Set([1]), true);
    await vi.waitFor(() => expect(store.getState().due).toBe(false)); // no books left
    await repo.bulkSetDeleted(new Set([1]), false);
    await vi.waitFor(() => expect(store.getState().due).toBe(true));
    stop();
  });

  it('says that it is reading from `start` until the library has been read', async () => {
    const { lib } = await reminderAt();
    const store = createBackupReminderStore(lib, { storage: memoryStorage() });
    expect(store.getState().reading).toBe(false);
    const stop = store.getState().start();
    expect(store.getState()).toMatchObject({ reading: true, loaded: false });
    await vi.waitFor(() => expect(store.getState().reading).toBe(false));
    expect(store.getState().loaded).toBe(true);
    stop();
    // Started again, it already knows enough.
    const again = store.getState().start();
    expect(store.getState().reading).toBe(false);
    again();
  });

  it('stops reading when the library cannot be read: Home must not wait', async () => {
    const lib = await memoryLibrary();
    const broken = {
      events: lib.events,
      db: { ...lib.db, select: () => Promise.reject(new Error('database gone')) },
    };
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const store = createBackupReminderStore(broken, { storage: memoryStorage() });
    const stop = store.getState().start();
    await vi.waitFor(() => expect(store.getState().reading).toBe(false));
    expect(store.getState()).toMatchObject({ loaded: false, due: false });
    stop();
    warn.mockRestore();
  });

  it('damaged stored state starts over', async () => {
    const lib = await memoryLibrary();
    const storage = memoryStorage();
    storage.setItem('bookshelf:pref:v1:BackupReminder', '{"enabled":"yes"}');
    const store = createBackupReminderStore(lib, { storage, warn: () => undefined });
    expect(store.getState()).toMatchObject({ enabled: true, lastBackupAt: null });
  });
});

describe('missing covers store', () => {
  const found: CoverDownloadResult = {
    kind: 'found',
    bytes: new Uint8Array(600),
    contentType: 'image/jpeg',
    width: 3,
    height: 4,
  };
  const throttled: CoverDownloadResult = { kind: 'error', reason: 'throttled', offline: false };

  async function covers(download: MissingCoversDeps['download'], count = 1) {
    const { lib, repo, jobs } = await setup();
    const ids = await repo.importAdditionalBooks(
      Array.from({ length: count }, (_, i) => book(`c${i}`, String(1_000_000_000 + i))),
    );
    const store = createMissingCoversStore(lib.events, () =>
      Promise.resolve<MissingCoversDeps>({
        repo,
        events: lib.events,
        connectivity: { isOnline: true, subscribe: () => () => undefined },
        download,
        prepare: (c) => Promise.resolve({ bytes: c.bytes, blurHash: null }),
      }),
    );
    const phase = (p: string) => vi.waitFor(() => expect(store.getState().phase).toBe(p));
    return { lib, repo, jobs, ids, store, phase };
  }

  it('runs once, reports, and can start again', async () => {
    const { store, phase, ids } = await covers(() => Promise.resolve(found), 3);
    expect(store.getState().start()).toBe(true);
    expect(store.getState().start()).toBe(false);
    await phase('finished');
    expect(store.getState().progress).toMatchObject({ found: 3, skipped: 1, total: 4 });
    expect([...store.getState().progress!.written].sort()).toEqual(ids);
    expect(store.getState().start()).toBe(true);
    await phase('finished');
    expect(store.getState().progress).toMatchObject({ total: 1 }); // new counts
  });

  it('cancel then start at once: the old run changes nothing any more', async () => {
    const answers: ((r: CoverDownloadResult) => void)[] = [];
    const { store, phase } = await covers(() => new Promise((r) => answers.push(r)));
    store.getState().start();
    await vi.waitFor(() => expect(answers).toHaveLength(1));
    store.getState().cancel();
    expect(store.getState().phase).toBe('cancelled');
    expect(store.getState().start()).toBe(true);
    await vi.waitFor(() => expect(answers).toHaveLength(2));
    answers[0]!(found);
    await new Promise((r) => setTimeout(r, 20));
    expect(store.getState()).toMatchObject({ phase: 'running', progress: { found: 0 } });
    answers[1]!(found);
    await phase('finished');
    expect(store.getState().progress).toMatchObject({ found: 1 });
  });

  it('cancel before the run has loaded', async () => {
    const download = vi.fn(() => Promise.resolve(found));
    const { store } = await covers(download);
    store.getState().start();
    store.getState().cancel();
    await new Promise((r) => setTimeout(r, 30));
    expect(store.getState().phase).toBe('cancelled');
    expect(download).not.toHaveBeenCalled();
  });

  it('a restore while the run is loading ends it before it touches a book', async () => {
    const download = vi.fn(() => Promise.resolve(found));
    const { store, lib, ids } = await covers(download);
    store.getState().addImported(ids);
    lib.events.emit({ kind: 'all' });
    expect(store.getState().phase).toBe('restored');
    await new Promise((r) => setTimeout(r, 30));
    expect(store.getState().phase).toBe('restored');
    expect(download).not.toHaveBeenCalled();
  });

  it('an import undone while the run for its covers is loading: no book is touched', async () => {
    const download = vi.fn(() => Promise.resolve(found));
    const { store, jobs, repo, ids, phase } = await covers(download, 2);
    const late = await repo.importAdditionalBooks([book('late', '1000000050')]);
    await repo.deleteBooksAndCovers(new Set(ids));
    store.getState().addImported(ids);
    store.getState().addImported(late); // queued
    expect(await jobs.getState().undoImport(late[0]!)).toBe(true);
    await phase('finished');
    expect(store.getState().progress).toMatchObject({ total: 0, done: 0, written: [] });
    expect(download).not.toHaveBeenCalled();
    expect((await repo.getAllBooks()).map((b) => b.title)).toEqual(['one']);
  });

  it('an import during a run, during its wait, and with no run', async () => {
    let open = false;
    const { store, phase, repo } = await covers(() => Promise.resolve(open ? found : throttled));
    store.getState().start();
    const early = await repo.importAdditionalBooks([book('early', '1000000050')]);
    store.getState().addImported(early);
    await phase('waiting');
    const late = await repo.importAdditionalBooks([book('late', '1000000051')]);
    store.getState().addImported(late);
    await vi.waitFor(() => expect(store.getState().progress!.total).toBe(4));
    open = true;
    store.getState().continueNow();
    await phase('finished');
    expect(store.getState().progress).toMatchObject({ found: 3, skipped: 1 });

    const alone = await repo.importAdditionalBooks([book('alone', '1000000052')]);
    store.getState().addImported(alone);
    expect(store.getState().phase).toBe('running');
    await phase('finished');
    expect(store.getState().progress).toMatchObject({ total: 1, written: alone });
    store.getState().addImported([]);
    expect(store.getState().phase).toBe('finished');
  });

  it('a restore ends the run; a late download writes nothing', async () => {
    let answer!: (r: CoverDownloadResult) => void;
    const { store, phase, jobs, repo } = await covers(() => new Promise((r) => (answer = r)));
    store.getState().start();
    await vi.waitFor(() => expect(answer).toBeDefined());
    const restoring = jobs.getState().restore({ from: 'file', file: pickedFile(2) });
    await restoring;
    answer(found);
    await phase('restored');
    expect((await repo.getAllBooks()).map((b) => b.hasCover)).toEqual([false]);
  });

  it('a restore after a run has ended drops its result: the ids name other books', async () => {
    const { store, phase, jobs } = await covers(() => Promise.resolve(found), 2);
    store.getState().start();
    await phase('finished');
    expect(store.getState().progress!.written).not.toHaveLength(0);
    await jobs.getState().restore({ from: 'file', file: pickedFile(2) });
    expect(store.getState()).toMatchObject({ phase: 'idle', progress: null });
  });

  it('a restore right after Cancel: the old run reports nothing any more', async () => {
    let answer!: (r: CoverDownloadResult) => void;
    const { store, lib } = await covers(() => new Promise((r) => (answer = r)));
    store.getState().start();
    await vi.waitFor(() => expect(answer).toBeDefined());
    store.getState().cancel();
    lib.events.emit({ kind: 'all' });
    answer(found);
    await new Promise((r) => setTimeout(r, 20));
    expect(store.getState()).toMatchObject({ phase: 'idle', progress: null });
  });

  it('throttled again without any answer is left to the user', async () => {
    vi.useFakeTimers();
    try {
      const { store } = await covers(() => Promise.resolve(throttled));
      store.getState().start();
      await vi.waitFor(() => expect(store.getState().phase).toBe('waiting'));
      await vi.advanceTimersByTimeAsync(5 * 60_000 + 100);
      expect(store.getState().phase).toBe('rate-limited');
      store.getState().cancel();
      expect(store.getState()).toMatchObject({ phase: 'cancelled', progress: { wait: null } });
    } finally {
      vi.useRealTimers();
    }
  });

  it.each([
    [0, 0],
    [100, 0],
    [101, 5],
    [500, 20],
  ])('%i books take at least %i minutes', (count, minutes) => {
    expect(expectedMinutes(count)).toBe(minutes);
  });
});
