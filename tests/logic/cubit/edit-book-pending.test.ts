// P3-3: a draft prefilled from Open Library runs its downloads after the form opens
// (plans/phase-3.md contract 4, decision 8).
import { describe, expect, it, vi } from 'vitest';
import { BookStatus } from '../../../src/core/constants/enums/book-status';
import {
  createEditBookDraft,
  type EditBookDeps,
  type PendingDownloads,
} from '../../../src/logic/cubit/edit-book-cubit';
import type { CoverDownloadResult } from '../../../src/logic/open-library/download-cover';
import type { DescriptionResult } from '../../../src/logic/open-library/fetch-description';
import { Book } from '../../../src/model/book';
import { DartDateTime } from '../../../src/model/dart-date-time';
import { Repository } from '../../../src/resources/repository';
import { memoryLibrary } from '../../helpers/library';

const clock = () => DartDateTime.parse('2026-12-18T10:00:00.000').epochMs;
const d = DartDateTime.parse('2026-12-18T10:00:00.000');
const prefill = (extra: Partial<ConstructorParameters<typeof Book>[0]> = {}) =>
  new Book({
    title: 'Dune',
    author: 'Frank Herbert',
    status: BookStatus.forLater,
    readings: [],
    dateAdded: d,
    dateModified: d,
    ...extra,
  });

const COVER = new Uint8Array(600).fill(7);
const found = (bytes = COVER): CoverDownloadResult => ({
  kind: 'found',
  bytes,
  contentType: 'image/jpeg',
  width: 400,
  height: 600,
});

/** A controllable downloader: each call returns a deferred result. */
function fakeDownloader() {
  const covers: {
    signal: AbortSignal;
    resolve: (r: CoverDownloadResult) => void;
    reject: (e: unknown) => void;
  }[] = [];
  const descriptions: { signal: AbortSignal; resolve: (r: DescriptionResult) => void }[] = [];
  const downloader: NonNullable<EditBookDeps['downloader']> = {
    downloadCover: (_t, signal) =>
      new Promise((resolve, reject) => covers.push({ signal, resolve, reject })),
    fetchDescription: (_w, signal) =>
      new Promise((resolve) => descriptions.push({ signal, resolve })),
  };
  return { downloader, covers, descriptions };
}

const flush = () => new Promise((r) => setTimeout(r, 0));

function draftWith(pending: PendingDownloads, extra: Partial<EditBookDeps> = {}) {
  const fake = fakeDownloader();
  const store = createEditBookDraft(
    { kind: 'new', book: prefill(), pending },
    {
      downloader: fake.downloader,
      prepareDownloaded: (c) => Promise.resolve({ bytes: c.bytes, blurHash: 'LHASHfromOL0' }),
      ...extra,
    },
  );
  return { store, ...fake };
}

describe('pending downloads of a prefilled draft', () => {
  it('downloads the cover and the description; the prefill stays clean', async () => {
    const { store, covers, descriptions } = draftWith({ coverId: 12, work: 'OL1W' });
    store.getState().start();
    expect(store.getState().coverJob).toBe('downloading');
    covers[0]!.resolve(found());
    descriptions[0]!.resolve({ kind: 'found', description: 'Desert planet.' });
    await flush();
    const s = store.getState();
    expect(s.coverJob).toBe('idle');
    expect(s.coverAction).toEqual({ kind: 'set', bytes: COVER });
    expect(s.draft.hasCover).toBe(true);
    expect(s.draft.blurHash).toBe('LHASHfromOL0');
    expect(s.draft.description).toBe('Desert planet.');
    expect(s.dirty).toBe(false);
  });

  it('start() runs the jobs once', () => {
    const { store, covers } = draftWith({ coverId: 12 });
    store.getState().start();
    store.getState().start();
    expect(covers).toHaveLength(1);
  });

  it('a failed download leaves no cover and says so; not found is idle', async () => {
    const a = draftWith({ coverId: 12 });
    a.store.getState().start();
    a.covers[0]!.resolve({ kind: 'error', reason: 'network', offline: true });
    await flush();
    expect(a.store.getState().coverJob).toBe('failed');
    expect(a.store.getState().coverAction).toEqual({ kind: 'keep' });
    const b = draftWith({ coverId: 12 });
    b.store.getState().start();
    b.covers[0]!.resolve({ kind: 'not-found' });
    await flush();
    expect(b.store.getState().coverJob).toBe('idle');
    expect(b.store.getState().draft.hasCover).toBe(false);
  });

  it('cleanup aborts every job and discards late results', async () => {
    const { store, covers, descriptions } = draftWith({ coverId: 12, work: 'OL1W' });
    const cleanup = store.getState().start();
    cleanup();
    expect(covers[0]!.signal.aborted).toBe(true);
    expect(descriptions[0]!.signal.aborted).toBe(true);
    covers[0]!.resolve(found());
    descriptions[0]!.resolve({ kind: 'found', description: 'late' });
    await flush();
    expect(store.getState().coverAction).toEqual({ kind: 'keep' });
    expect(store.getState().draft.description).toBeNull();
  });

  it('the description never overwrites what the user typed', async () => {
    const { store, descriptions } = draftWith({ work: 'OL1W' });
    store.getState().start();
    store.getState().setDescription('Mine');
    descriptions[0]!.resolve({ kind: 'found', description: 'From OL' });
    await flush();
    expect(store.getState().draft.description).toBe('Mine');
  });

  it.each([
    [
      'choosing a cover',
      (s: ReturnType<typeof draftWith>['store']) =>
        s.getState().setCover(new Uint8Array([1]), 'LMINE0000000'),
    ],
    [
      'removing the cover',
      (s: ReturnType<typeof draftWith>['store']) => s.getState().removeCover(),
    ],
  ])('%s supersedes the initial download', async (_n, act) => {
    const { store, covers } = draftWith({ coverId: 12 });
    store.getState().start();
    act(store);
    expect(covers[0]!.signal.aborted).toBe(true);
    expect(store.getState().coverJob).toBe('idle');
    covers[0]!.resolve(found());
    await flush();
    expect(store.getState().coverBytes).not.toBe(COVER);
    expect(store.getState().dirty).toBe(true);
  });

  it('overlapping user cover jobs: the latest wins', async () => {
    const { store } = draftWith({});
    let first!: (v: { kind: 'found'; cover: CoverDownloadResult & { kind: 'found' } }) => void;
    const p1 = store
      .getState()
      .runCoverJob(() => new Promise((r) => (first = r as typeof first)), { userAction: true });
    const second = new Uint8Array(600).fill(2);
    const p2 = store
      .getState()
      .runCoverJob(() => Promise.resolve({ kind: 'found', cover: found(second) as never }), {
        userAction: true,
      });
    expect(await p2).toEqual({ kind: 'applied' });
    first({ kind: 'found', cover: found() as never });
    expect(await p1).toEqual({ kind: 'superseded' });
    expect(store.getState().coverBytes).toBe(second);
    expect(store.getState().dirty).toBe(true);
  });

  it('a cover job that preparation rejects reports failed', async () => {
    const { store } = draftWith(
      {},
      { prepareDownloaded: () => Promise.reject(new Error('decode')) },
    );
    const r = await store
      .getState()
      .runCoverJob(() => Promise.resolve({ kind: 'found', cover: found() as never }));
    expect(r).toMatchObject({ kind: 'failed' });
    expect(store.getState().coverJob).toBe('failed');
  });
});

describe('saving while a cover downloads', () => {
  async function repo() {
    return new Repository(await memoryLibrary());
  }

  it('asks first; "save without the cover" saves none and drops the late download', async () => {
    const r = await repo();
    const { store, covers } = draftWith({ coverId: 12 });
    store.getState().start();
    expect(await store.getState().save(r, clock)).toEqual({ kind: 'cover-downloading' });
    const saved = await store.getState().save(r, clock, { withoutPendingCover: true });
    expect(saved.kind).toBe('saved');
    expect(covers[0]!.signal.aborted).toBe(true);
    covers[0]!.resolve(found());
    await flush();
    const id = (saved as { id: number }).id;
    expect((await r.getBook(id))!.hasCover).toBe(false);
    expect(await r.readCover(id)).toBeNull();
  });

  it('"wait" resolves when the download ends; then the book saves with the cover and hash', async () => {
    const r = await repo();
    const { store, covers } = draftWith({ coverId: 12 });
    store.getState().start();
    const waited = vi.fn();
    void store.getState().waitForCover().then(waited);
    await flush();
    expect(waited).not.toHaveBeenCalled();
    covers[0]!.resolve(found());
    await flush();
    expect(waited).toHaveBeenCalled();
    const saved = await store.getState().save(r, clock);
    const id = (saved as { id: number }).id;
    expect(await r.getBook(id)).toMatchObject({ hasCover: true, blurHash: 'LHASHfromOL0' });
    expect(await r.readCover(id)).toEqual(COVER);
  });

  it('an invalid draft is reported before the cover question', async () => {
    const r = await repo();
    const fake = fakeDownloader();
    const store = createEditBookDraft(
      { kind: 'new', book: prefill({ title: '' }), pending: { coverId: 1 } },
      { downloader: fake.downloader },
    );
    store.getState().start();
    expect(await store.getState().save(r, clock)).toEqual({
      kind: 'invalid',
      error: 'title_cannot_be_empty',
    });
  });
});

describe('currentCoverBytes (edit current cover)', () => {
  it('prefers the draft bytes, none after a removal, else the stored cover', async () => {
    const lib = await memoryLibrary();
    const r = new Repository(lib);
    const stored = new Uint8Array([0xff, 0xd8, 9]);
    const id = await r.addBook(prefill(), { kind: 'set', bytes: stored });
    const snapshot = (await r.getBookSnapshot(id))!;
    const store = createEditBookDraft({ kind: 'edit', snapshot });
    expect(await store.getState().currentCoverBytes(r)).toEqual(stored);
    const chosen = new Uint8Array([1, 2, 3]);
    store.getState().setCover(chosen, null);
    expect(await store.getState().currentCoverBytes(r)).toBe(chosen);
    store.getState().removeCover();
    expect(await store.getState().currentCoverBytes(r)).toBeNull();
  });
});
