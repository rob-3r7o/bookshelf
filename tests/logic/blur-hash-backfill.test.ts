// P3-2: the background blurhash backfill runner (plans/phase-3.md contract 3).
import { describe, expect, it, vi } from 'vitest';
import { withLibraryLock } from '../../src/core/helpers/backup/backup-general';
import { backfillWhenReady } from '../../src/ui/app-shell/backfill-on-ready';
import { BookStatus } from '../../src/core/constants/enums/book-status';
import {
  startBlurHashBackfill,
  browserBackfillScheduling,
  type BackfillDeps,
} from '../../src/logic/blur-hash-backfill';
import { Book } from '../../src/model/book';
import { DartDateTime } from '../../src/model/dart-date-time';
import type { LibraryEvent } from '../../src/resources/library-events';
import { Repository } from '../../src/resources/repository';
import { memoryLibrary } from '../helpers/library';
import { jpeg } from '../helpers/synthetic-backup';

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

/** `n` books with a cover and no hash; cover bytes carry the book's number in byte 3. */
async function setup(n: number) {
  const lib = await memoryLibrary();
  const repo = new Repository(lib);
  const ids: number[] = [];
  for (let i = 1; i <= n; i++)
    ids.push(await repo.addBook(book(`b${i}`), { kind: 'set', bytes: jpeg(i) }));
  const events: LibraryEvent[] = [];
  lib.events.subscribe((e) => void events.push(e));
  const hashOf = (id: number) =>
    lib.sql.select('SELECT blur_hash FROM booksTable WHERE id = ?', [id])[0]?.blur_hash ?? null;
  return { lib, repo, ids, events, hashOf };
}

/** Hash = "H" + the seed byte; seeds in `bad` fail to decode. */
const fakeEncode =
  (bad: number[] = []) =>
  (bytes: Uint8Array) =>
    Promise.resolve(bad.includes(bytes[3]!) ? null : `H${bytes[3]}`);

const deps = (
  repo: Repository,
  lib: { events: BackfillDeps['events'] },
  over: Partial<BackfillDeps> = {},
) =>
  ({
    repo,
    events: lib.events,
    encode: fakeEncode(),
    idle: () => Promise.resolve(),
    visible: () => Promise.resolve(),
    batchSize: 2,
    ...over,
  }) satisfies BackfillDeps;

describe('blurhash backfill runner', () => {
  it('fills every missing hash in batches, one event per batch', async () => {
    const { lib, repo, ids, events, hashOf } = await setup(5);
    const result = await startBlurHashBackfill(deps(repo, lib)).done;
    expect(result).toEqual({ written: 5, skipped: 0 });
    expect(ids.map(hashOf)).toEqual(['H1', 'H2', 'H3', 'H4', 'H5']);
    expect(events.map((e) => e.ids)).toEqual([[ids[0], ids[1]], [ids[2], ids[3]], [ids[4]]]);
  });

  it('a bad image is skipped and never blocks the ones after it; the next run retries it', async () => {
    const { lib, repo, ids, hashOf } = await setup(5);
    const result = await startBlurHashBackfill(deps(repo, lib, { encode: fakeEncode([1, 2]) }))
      .done;
    expect(result).toEqual({ written: 3, skipped: 2 });
    expect(ids.map(hashOf)).toEqual([null, null, 'H3', 'H4', 'H5']);
    const again = await startBlurHashBackfill(deps(repo, lib)).done;
    expect(again).toEqual({ written: 2, skipped: 0 });
  });

  it('a restore stops it for good (this run)', async () => {
    const { lib, repo, ids, hashOf } = await setup(4);
    let calls = 0;
    const encode = async (bytes: Uint8Array) => {
      if (++calls === 3) lib.events.emit({ kind: 'all' }); // a restore during the second batch
      return fakeEncode()(bytes);
    };
    const result = await startBlurHashBackfill(deps(repo, lib, { encode })).done;
    expect(result).toEqual({ written: 2, skipped: 0, stopped: 'restore' });
    expect(ids.map(hashOf)).toEqual(['H1', 'H2', null, null]);
  });

  it('stop() between decode and commit writes nothing for that batch', async () => {
    const { lib, repo, ids, events, hashOf } = await setup(2);
    const run = startBlurHashBackfill(
      deps(repo, lib, {
        encode: async (bytes) => {
          if (bytes[3] === 2) run.stop();
          return fakeEncode()(bytes);
        },
      }),
    );
    expect(await run.done).toEqual({ written: 0, skipped: 0, stopped: 'stop' });
    expect(ids.map(hashOf)).toEqual([null, null]);
    expect(events).toHaveLength(0);
  });

  it('waits while the page is hidden and continues when it is shown', async () => {
    const { lib, repo, ids, hashOf } = await setup(1);
    let show!: () => void;
    const shown = new Promise<void>((r) => (show = r));
    const list = vi.spyOn(repo, 'listBooksMissingBlurHash');
    const run = startBlurHashBackfill(deps(repo, lib, { visible: () => shown }));
    await new Promise((r) => setTimeout(r, 20));
    expect(list).not.toHaveBeenCalled();
    show();
    expect(await run.done).toEqual({ written: 1, skipped: 0 });
    expect(hashOf(ids[0]!)).toBe('H1');
  });

  it('a cover replaced while it was being encoded keeps the new cover and gets no stale hash', async () => {
    const { lib, repo, ids, hashOf } = await setup(1);
    const id = ids[0]!;
    const encode = async (bytes: Uint8Array) => {
      await repo.updateBookWithCover((await repo.getBook(id))!, { kind: 'set', bytes: jpeg(9) });
      return fakeEncode()(bytes);
    };
    const result = await startBlurHashBackfill(deps(repo, lib, { encode, batchSize: 1 })).done;
    expect(result.written).toBe(0);
    expect(hashOf(id)).toBeNull();
    expect(await repo.readCover(id)).toEqual(jpeg(9));
  });

  it('a repository failure ends the run quietly', async () => {
    const { lib, repo } = await setup(1);
    vi.spyOn(repo, 'listBooksMissingBlurHash').mockRejectedValue(new Error('lock lost'));
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    expect(await startBlurHashBackfill(deps(repo, lib)).done).toEqual({
      written: 0,
      skipped: 0,
      stopped: 'error',
    });
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
  });

  it('a stop while the commit waits for the library lock writes nothing (lock barrier)', async () => {
    const { lib, repo, ids, events, hashOf } = await setup(1);
    let release!: () => void;
    let held!: () => void;
    const isHeld = new Promise<void>((r) => (held = r));
    const lock = withLibraryLock(
      () =>
        new Promise<void>((r) => {
          release = r;
          held();
        }),
    );
    await isHeld;
    const commit = vi.spyOn(repo, 'setBlurHashesIfCoversUnchanged');
    const run = startBlurHashBackfill(
      deps(repo, lib, {
        // The read takes the lock in shared mode, so it would wait too: read outside it.
        repo: Object.assign(Object.create(repo) as Repository, {
          readCoverIfToken: () => Promise.resolve(jpeg(1)),
        }),
      }),
    );
    await vi.waitFor(() => expect(commit).toHaveBeenCalled());
    run.stop();
    release();
    await lock;
    expect(await run.done).toMatchObject({ written: 0, stopped: 'stop' });
    expect(hashOf(ids[0]!)).toBeNull();
    expect(events).toHaveLength(0);
  });

  it('hiding the page during a batch pauses before the next book and before the commit', async () => {
    const { lib, repo, ids, hashOf } = await setup(2);
    let hidden = false;
    let show!: () => void;
    const visible = () =>
      hidden ? new Promise<void>((r) => (show = () => ((hidden = false), r()))) : Promise.resolve();
    const read = vi.spyOn(repo, 'readCoverIfToken');
    const encode = async (bytes: Uint8Array) => {
      if (bytes[3] === 1) hidden = true; // hidden while the first book is decoded
      return fakeEncode()(bytes);
    };
    const run = startBlurHashBackfill(deps(repo, lib, { encode, visible }));
    await vi.waitFor(() => expect(show).toBeDefined());
    await new Promise((r) => setTimeout(r, 20));
    expect(read).toHaveBeenCalledTimes(1); // the second book waits
    expect(ids.map(hashOf)).toEqual([null, null]);
    show();
    expect(await run.done).toEqual({ written: 2, skipped: 0 });
  });

  it('stop() while hidden ends the run at once and releases the wait', async () => {
    const { lib, repo } = await setup(1);
    let signal!: AbortSignal;
    const run = startBlurHashBackfill(
      deps(repo, lib, {
        visible: (s) => {
          signal = s;
          return new Promise<void>((r) => s.addEventListener('abort', () => r()));
        },
      }),
    );
    await vi.waitFor(() => expect(signal).toBeDefined());
    run.stop();
    expect(await run.done).toEqual({ written: 0, skipped: 0, stopped: 'stop' });
    expect(signal.aborted).toBe(true);
  });

  it('hidden during a cover read: encoding waits until the page is visible', async () => {
    const { lib, repo } = await setup(1);
    let hidden = false;
    let show!: () => void;
    const visible = () =>
      hidden ? new Promise<void>((r) => (show = () => ((hidden = false), r()))) : Promise.resolve();
    const encode = vi.fn(fakeEncode());
    const slowRepo = Object.assign(Object.create(repo) as Repository, {
      readCoverIfToken: async (id: number, t: Parameters<Repository['readCoverIfToken']>[1]) => {
        const b = await repo.readCoverIfToken(id, t);
        hidden = true; // hidden while the read was in flight
        return b;
      },
    });
    const run = startBlurHashBackfill(deps(repo, lib, { repo: slowRepo, encode, visible }));
    await vi.waitFor(() => expect(show).toBeDefined());
    await new Promise((r) => setTimeout(r, 20));
    expect(encode).not.toHaveBeenCalled();
    show();
    expect(await run.done).toEqual({ written: 1, skipped: 0 });
  });

  it('hidden while the commit waits for the lock: nothing is written until visible, then retried', async () => {
    const { lib, repo, ids, hashOf } = await setup(1);
    let hidden = false;
    let show!: () => void;
    const visible = () =>
      hidden ? new Promise<void>((r) => (show = () => ((hidden = false), r()))) : Promise.resolve();
    let release!: () => void;
    let held!: () => void;
    const isHeld = new Promise<void>((r) => (held = r));
    const commit = vi.spyOn(repo, 'setBlurHashesIfCoversUnchanged');
    const readFree = Object.assign(Object.create(repo) as Repository, {
      readCoverIfToken: () => Promise.resolve(jpeg(1)),
    });
    const lock = withLibraryLock(
      () =>
        new Promise<void>((r) => {
          release = r;
          held();
        }),
    );
    await isHeld;
    const run = startBlurHashBackfill(
      deps(repo, lib, { repo: readFree, visible, isHidden: () => hidden }),
    );
    await vi.waitFor(() => expect(commit).toHaveBeenCalledTimes(1));
    hidden = true;
    release();
    await lock;
    await vi.waitFor(() => expect(show).toBeDefined());
    expect(hashOf(ids[0]!)).toBeNull();
    show();
    expect(await run.done).toEqual({ written: 1, skipped: 0 });
    expect(commit).toHaveBeenCalledTimes(2);
    expect(hashOf(ids[0]!)).toBe('H1');
  });
});

describe('backfillWhenReady (provider wiring)', () => {
  function harness() {
    let ready = false;
    const listeners = new Set<() => void>();
    const eventListeners = new Set<(e: LibraryEvent) => void>();
    const runs: { stop: ReturnType<typeof vi.fn> }[] = [];
    const opts = {
      isReady: () => ready,
      subscribeReady: (l: () => void) => (listeners.add(l), () => listeners.delete(l)),
      events: {
        subscribe: (l: (e: LibraryEvent) => unknown) => (
          eventListeners.add(l),
          () => eventListeners.delete(l)
        ),
      },
      start: () => {
        const run = { stop: vi.fn(), done: Promise.resolve({ written: 0, skipped: 0 }) };
        runs.push(run);
        return run;
      },
    };
    return {
      opts,
      runs,
      becomeReady: () => ((ready = true), [...listeners].forEach((l) => l())),
      restore: () => [...eventListeners].forEach((l) => l({ kind: 'all', revision: 1 })),
      subscriptions: () => listeners.size + eventListeners.size,
    };
  }

  it('starts once, when the library becomes ready', () => {
    const h = harness();
    backfillWhenReady(h.opts);
    expect(h.runs).toHaveLength(0);
    h.becomeReady();
    h.becomeReady();
    expect(h.runs).toHaveLength(1);
  });

  it('a restore before the library was ready cancels it for the session', () => {
    const h = harness();
    backfillWhenReady(h.opts);
    h.restore();
    h.becomeReady();
    expect(h.runs).toHaveLength(0);
  });

  it('a restore after the start stops the run', () => {
    const h = harness();
    backfillWhenReady(h.opts);
    h.becomeReady();
    h.restore();
    expect(h.runs[0]!.stop).toHaveBeenCalled();
  });

  it('cleanup stops the run and removes every subscription; a StrictMode re-run starts again', () => {
    const h = harness();
    h.becomeReady();
    const cleanup = backfillWhenReady(h.opts);
    expect(h.runs).toHaveLength(1);
    cleanup();
    expect(h.runs[0]!.stop).toHaveBeenCalled();
    expect(h.subscriptions()).toBe(0);
    backfillWhenReady(h.opts);
    expect(h.runs).toHaveLength(2);
  });

  it('real browser scheduler: unmounting while hidden settles the run and removes its listeners', async () => {
    const { lib, repo } = await setup(1);
    const doc = Object.assign(new EventTarget(), { visibilityState: 'hidden' });
    const add = vi.spyOn(doc, 'addEventListener');
    const remove = vi.spyOn(doc, 'removeEventListener');
    vi.stubGlobal('document', doc);
    let run!: ReturnType<typeof startBlurHashBackfill>;
    const cleanup = backfillWhenReady({
      isReady: () => true,
      subscribeReady: () => () => {},
      events: lib.events,
      start: () =>
        (run = startBlurHashBackfill({
          repo,
          events: lib.events,
          encode: fakeEncode(),
          ...browserBackfillScheduling,
        })),
    });
    await vi.waitFor(() =>
      expect(add.mock.calls.some(([type]) => type === 'visibilitychange')).toBe(true),
    );
    cleanup();
    expect(await run.done).toEqual({ written: 0, skipped: 0, stopped: 'stop' });
    expect(remove.mock.calls.some(([type]) => type === 'visibilitychange')).toBe(true);
    vi.unstubAllGlobals();
  });
});
