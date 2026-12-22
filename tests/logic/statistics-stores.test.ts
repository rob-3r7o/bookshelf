import { describe, expect, it } from 'vitest';
import { BookStatus } from '../../src/core/constants/enums/book-status';
import { Repository } from '../../src/resources/repository';
import type { StatisticsState } from '../../src/logic/bloc/stats-bloc/stats-bloc';
import { Book } from '../../src/model/book';
import { DartDateTime } from '../../src/model/dart-date-time';
import { Reading } from '../../src/model/reading';
import { createAppStores } from '../../src/ui/app-shell/app-stores';
import { memoryLibrary } from '../helpers/library';
import { restoreBackup } from '../../src/core/helpers/backup/backup-import';
import { bookEntry, makeBackup } from '../helpers/synthetic-backup';

const date = DartDateTime.parse('2026-01-02T00:00:00.000');
const book = (title: string, cover = false) =>
  new Book({
    title,
    author: 'Synthetic',
    status: BookStatus.read,
    readings: [new Reading(null, date)],
    dateAdded: date,
    dateModified: date,
    hasCover: cover,
  });
const tick = () => new Promise((resolve) => setTimeout(resolve, 0));
function gate() {
  let release!: () => void;
  const pending = new Promise<void>((resolve) => {
    release = resolve;
  });
  return { pending, release };
}

describe('shared statistics lifecycle', () => {
  it('keeps the newest of two queued goal reloads when the older reply finishes last', async () => {
    const lib = await memoryLibrary();
    const stores = createAppStores(lib, { storage: null, warn: () => undefined });
    const stop = stores.challenges.getState().start();
    await tick();
    const original = lib.challenges.getSnapshot.bind(lib.challenges);
    const held = gate();
    let reads = 0;
    lib.challenges.getSnapshot = async () => {
      const snapshot = await original();
      if (++reads === 1) await held.pending;
      return snapshot;
    };
    lib.events.emit({ kind: 'challenges' });
    await tick();
    await lib.challenges.change(2026, 8, null);
    await tick();
    const newest = stores.challenges.getState().committedLoadId;
    expect(stores.challenges.getState().challenges[0]?.books).toBe(8);
    held.release();
    await tick();
    expect(stores.challenges.getState().committedLoadId).toBe(newest);
    expect(stores.challenges.getState().challenges[0]?.books).toBe(8);
    stop();
  });

  it('starts one read per source; stop ignores late success and failure, restart commits fresh', async () => {
    const lib = await memoryLibrary();
    const stores = createAppStores(lib);
    const original = lib.db.select.bind(lib.db);
    const held = gate();
    let bookReads = 0;
    let goalReads = 0;
    lib.db.select = async (sql, bind) => {
      if (sql.includes('deleted = 0')) {
        bookReads++;
        await held.pending;
      }
      if (Array.isArray(bind) && bind.includes('reading_challenges')) goalReads++;
      return original(sql, bind);
    };
    const stopStats = stores.statistics.getState().start();
    const stopBooks = stores.library.getState().start();
    const stopGoals = stores.challenges.getState().start();
    await tick();
    expect(bookReads).toBe(1);
    expect(goalReads).toBe(1);
    stopStats();
    stopBooks();
    stopGoals();
    held.release();
    await tick();
    expect(stores.library.getState().committedLoadId).toBe(0);
    expect(stores.statistics.getState().statistics).toBeNull();
    lib.db.select = original;
    const stopStats2 = stores.statistics.getState().start();
    const stopBooks2 = stores.library.getState().start();
    const stopGoals2 = stores.challenges.getState().start();
    await tick();
    await tick();
    expect(stores.statistics.getState().status).toBe('ready-empty');
    stopStats2();
    stopBooks2();
    stopGoals2();

    const failure = gate();
    lib.db.select = async (sql, bind) => {
      if (sql.includes('deleted = 0')) {
        await failure.pending;
        throw new Error('late');
      }
      return original(sql, bind);
    };
    const stop = stores.library.getState().start();
    stop();
    failure.release();
    await tick();
    expect(stores.library.getState().error).toBeNull();
  });

  it.each([
    { staleFirst: true, goalsFirst: true },
    { staleFirst: true, goalsFirst: false },
    { staleFirst: false, goalsFirst: true },
    { staleFirst: false, goalsFirst: false },
  ])(
    'publishes only restored books r with goals r+1 (staleFirst=$staleFirst, goalsFirst=$goalsFirst)',
    async ({ staleFirst, goalsFirst }) => {
      const lib = await memoryLibrary();
      await new Repository(lib).insertBook(book('Before'));
      await lib.challenges.change(2026, 1, null);
      const stores = createAppStores(lib, { storage: null, warn: () => undefined });
      const { library, challenges, statistics } = stores;
      const stops = [
        statistics.getState().start(),
        library.getState().start(),
        challenges.getState().start(),
      ];
      await tick();
      const before = statistics.getState();
      expect(before.statistics?.occurrencesByYear.get(2026)?.[0]?.title).toBe('Before');
      expect(before.goals?.challenges[0]?.books).toBe(1);

      const stale = gate(),
        restoredBooks = gate(),
        latestGoals = gate();
      const select = lib.db.select.bind(lib.db);
      let bookReads = 0;
      lib.db.select = async (sql, bind) => {
        const rows = await select(sql, bind);
        if (sql.includes('deleted = 0')) await (++bookReads === 1 ? stale : restoredBooks).pending;
        return rows;
      };
      // Delay delivery after the shared lock is released so real writes can proceed.
      const snapshot = lib.challenges.getSnapshot.bind(lib.challenges);
      const targets: (number | null | undefined)[] = [];
      lib.challenges.getSnapshot = async () => {
        const result = await snapshot();
        targets.push(result.challenges[0]?.books);
        await (targets.length <= 2 ? stale : latestGoals).pending;
        return result;
      };
      lib.events.emit({ kind: 'books' });
      lib.events.emit({ kind: 'challenges' });
      await tick();
      expect(library.getState().status).toBe('ready');
      expect(statistics.getState().status).toBe('loading');
      expect(targets).toEqual([1]);

      const publications: StatisticsState[] = [];
      stops.push(statistics.subscribe((state) => publications.push(state)));
      // Observe the synchronous barrier inside the restore event, before replies arrive.
      let invalidated: StatisticsState | undefined;
      stops.push(
        lib.events.subscribe((event) => {
          if (event.kind === 'all') invalidated = statistics.getState();
        }),
      );
      await restoreBackup(
        lib,
        makeBackup({
          books: [
            bookEntry(9, { title: 'After', status: 0, readings: '|2026-01-02T00:00:00.000|' }),
          ],
          challenges: '{"year":2026,"books":4,"pages":null}',
        }),
        { skipSafetyCopy: true },
      );
      const r = lib.events.revision;
      const generation = before.generation + 1;
      const waiting = { status: 'loading', statistics: null, goals: null, generation };
      expect(invalidated).toMatchObject(waiting);
      await lib.challenges.change(2026, 8, null);
      await tick();
      expect(targets).toEqual([1, 4, 8]);
      expect(lib.events.revision).toBe(r + 1);
      if (staleFirst) {
        stale.release();
        await tick();
      }
      (goalsFirst ? latestGoals : restoredBooks).release();
      await tick();
      expect(goalsFirst ? challenges.getState().revision : library.getState().revision).toBe(
        goalsFirst ? r + 1 : r,
      );
      expect(statistics.getState()).toMatchObject(waiting);
      (goalsFirst ? restoredBooks : latestGoals).release();
      await tick();
      const accepted = statistics.getState();
      expect(accepted.status).toBe('ready');
      expect(accepted.generation).toBe(generation);
      expect(accepted.statistics?.occurrencesByYear.get(2026)?.[0]?.title).toBe('After');
      expect(accepted.goals?.challenges[0]?.books).toBe(8);
      if (!staleFirst) {
        stale.release();
        await tick();
      }
      expect(library.getState().revision).toBe(r);
      expect(challenges.getState().revision).toBe(r + 1);
      expect(bookReads).toBe(2); // Pre-restore refresh and restore only.
      expect(publications.at(-1)).toBe(accepted);
      for (const state of publications.slice(0, -1)) expect(state).toMatchObject(waiting);
      for (const stop of stops) stop();
    },
  );

  it('routes covers only to books and reuses numeric results', async () => {
    const lib = await memoryLibrary();
    const id = await new Repository(lib).insertBook(book('Cover'));
    const { statistics, library, challenges } = createAppStores(lib, {
      storage: null,
      warn: () => undefined,
    });
    const stops = [
      statistics.getState().start(),
      library.getState().start(),
      challenges.getState().start(),
    ];
    await tick();
    const before = statistics.getState();
    const goals = challenges.getState();
    expect(before.statistics?.coverById.get(id)).toBe(false);
    // Repository cover writes emit books. Simulate a covers-only notification
    // with an updated committed flag in the next database reply.
    const select = lib.db.select.bind(lib.db);
    lib.db.select = async (sql, bind) => {
      const rows = await select(sql, bind);
      return sql.includes('deleted = 0') ? rows.map((row) => ({ ...row, has_cover: 1 })) : rows;
    };
    lib.events.emit({ kind: 'covers', ids: [id] });
    expect(statistics.getState().status).toBe('loading');
    await tick();
    const after = statistics.getState();
    expect(after.status).toBe('ready');
    expect(after.statistics?.coverById.get(id)).toBe(true);
    expect(after.statistics?.all).toBe(before.statistics?.all);
    expect(after.generation).toBe(before.generation);
    expect(challenges.getState()).toBe(goals);
    for (const stop of stops) stop();
  });
});
