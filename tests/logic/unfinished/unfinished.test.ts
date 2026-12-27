// From an open form to the next start: what is written, how it is checked, and when it is offered,
// over a real in-memory library (plans/phase-11.md decision 8).
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { setCoverGenerationStatement } from '../../../src/core/helpers/backup/backup-general';
import {
  createEditBookDraft,
  type DraftSource,
  type EditBookState,
} from '../../../src/logic/cubit/edit-book-cubit';
import { FORM_LIFETIME_MS, type FormMode } from '../../../src/logic/unfinished/form-snapshot';
import { hasUnsaved, keepForm } from '../../../src/logic/unfinished/keep-form';
import { createUnfinishedStore } from '../../../src/logic/unfinished/unfinished-store';
import { ReadingTime } from '../../../src/model/reading-time';
import type { FormRecord } from '../../../src/resources/form-storage';
import { Repository } from '../../../src/resources/repository';
import { MemoryFormStorage } from '../../helpers/form-storage';
import { memoryLibrary, type TestLibrary } from '../../helpers/library';
import { BookStatus, DartDateTime, makeBook, Reading } from '../../ui/helpers/books';

const COVER = new Uint8Array([9, 8, 7]);
let lib: TestLibrary;
let repo: Repository;
let storage: MemoryFormStorage;
beforeEach(async () => {
  vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  lib = await memoryLibrary();
  repo = new Repository(lib);
  storage = new MemoryFormStorage();
});

function open(source: DraftSource, mode: FormMode = 'new', bookId: number | null = null) {
  const store = createEditBookDraft(source);
  const continued = source.kind === 'unfinished' ? source.form : null;
  const kept = keepForm({ store, lib, storage, mode, bookId, continued });
  const stop = kept.start();
  return { store, kept, stop, form: () => store.getState() };
}
const openNew = () => open({ kind: 'new', book: makeBook(0, { id: null, title: '', author: '' }) });
async function openEdit(id = 1) {
  return open({ kind: 'edit', snapshot: (await repo.getBookSnapshot(id))! }, 'edit', id);
}
/** The app starts again on the same storage. */
async function start() {
  const store = createUnfinishedStore(lib, storage);
  store.getState().start();
  await vi.waitFor(() => expect(store.getState().looking).toBe(false));
  return store;
}
async function resumed(store: Awaited<ReturnType<typeof start>>) {
  const next = (await store.getState().offer!.resume())!;
  expect(store.getState().continued).toBe(next);
  return next.form;
}
const visible = ({ draft, texts, baseRev, coverBytes }: EditBookState) => ({
  draft: draft.toJSON(),
  texts,
  baseRev,
  coverBytes,
});

describe('a form that was open when the app was closed', () => {
  it('comes back as it was: half-typed text, readings, series, cover', async () => {
    const { form, kept } = openNew();
    form().setTitle('Dune ');
    form().setSeries(' Dune  saga ');
    form().setSeriesNumber('2.5');
    form().setTexts({ seriesNumber: '2.5', year: '-', pages: '007', tag: 'desert' });
    form().setPages('007');
    form().setPublicationYear('-');
    form().setStatus(BookStatus.inProgress);
    form().addTag('sand');
    for (let i = 0; i < 3; i++) form().addReading();
    const day = DartDateTime.parse('2026-02-03T00:00:00.000');
    form().setReadingFinishDate(1, day);
    form().setCustomReadingTime(2, ReadingTime.toMilliSeconds(0, 2, 0));
    form().setCover(COVER, 'LKO2?U%2Tw=w]~RBVZRi};RPxuwH');
    await kept.flush();

    const store = await start();
    expect(store.getState().offer?.form.book.title).toBe('Dune ');
    const back = createEditBookDraft({ kind: 'unfinished', form: await resumed(store) });
    expect(visible(back.getState())).toEqual(visible(form()));
    expect(back.getState().draft.readings).toHaveLength(3);
    expect(back.getState().dirty).toBe(true);
    expect(store.getState().offer).toBeNull();
  });

  it('is nothing to offer while only a prefill stands in it', async () => {
    const { store, kept } = open({ kind: 'new', book: makeBook(0, { id: null }), cover: COVER });
    store.setState({ draft: store.getState().draft.copyWith({ description: 'Downloaded.' }) });
    await kept.flush();
    expect(storage.stored).toBeNull();
  });

  it('counts with nothing but text in the tag field', async () => {
    const { form, kept } = openNew();
    form().setTexts({ tag: ' ' });
    await kept.flush();
    expect(storage.stored).toBeNull();
    form().setTexts({ tag: 'poetry' });
    expect(hasUnsaved(form())).toBe(true);
    await kept.flush();
    expect((await start()).getState().offer?.form.texts.tag).toBe('poetry');
  });

  it('is not offered any more once it is saved, although the page was closed right then', async () => {
    const { form, kept } = openNew();
    form().setTitle('T');
    form().setAuthor('A');
    await kept.flush();
    expect((await form().save(repo, Date.now)).kind).toBe('saved');
    expect(storage.form?.book.title).toBe('T');
    expect((await start()).getState().offer).toBeNull();
    expect(storage.stored).toBeNull();
  });

  it('nor an edit, and an edit that was not saved keeps its old revision', async () => {
    await repo.insertBook(makeBook(0, { id: null, tags: 'a' }));
    const { form, kept } = await openEdit();
    form().setSeries('Saga ');
    form().setTexts({ tag: 'b' });
    await kept.flush();
    await repo.updateBook((await repo.getBook(1))!.copyWith({ notes: 'from elsewhere' }));
    const store = await start();
    const back = open({ kind: 'unfinished', form: await resumed(store) }, 'edit', 1);
    expect(await back.form().save(repo, Date.now)).toEqual({ kind: 'conflict' });

    await back.kept.flush();
    expect((await back.form().overwrite(repo, Date.now)).kind).toBe('saved');
    expect((await start()).getState().offer).toBeNull();
  });

  it('of a book deleted meanwhile becomes a new one, with its cover from the trash', async () => {
    const id = await repo.addBook(makeBook(0, { id: null }), { kind: 'set', bytes: COVER });
    const { form, kept } = await openEdit(id);
    form().setNotes('mine');
    await kept.flush();
    await repo.bulkSetDeleted(new Set([id]), true);
    const store = await start();
    const fromTrash = await resumed(store);
    expect(fromTrash).toMatchObject({ mode: 'new', bookId: null, baseRev: null, wasDeleted: true });
    expect(fromTrash.coverAction).toEqual({ kind: 'set', bytes: COVER });

    await repo.deleteBook(id);
    const again = await resumed(await start());
    expect(again).toMatchObject({ mode: 'new', coverAction: { kind: 'keep' } });
    const saved = await createEditBookDraft({ kind: 'unfinished', form: again })
      .getState()
      .save(repo, Date.now);
    expect(saved.kind).toBe('saved');
    expect((await repo.getAllNotDeletedBooks()).map((b) => b.notes)).toEqual(['mine']);
  });

  it('is not taken for another book that got the same number', async () => {
    await repo.insertBook(makeBook(0, { id: null }));
    const { form, kept } = await openEdit();
    form().setNotes('mine');
    await kept.flush();
    await repo.deleteBook(1);
    await repo.insertBook(makeBook(1, { title: 'Another' }));
    expect((await resumed(await start())).wasDeleted).toBe(true);
  });
});

describe('what was stored', () => {
  async function snapshot(change: (form: Record<string, unknown>) => void) {
    const { form, kept } = openNew();
    form().setTitle('T');
    form().setCover(COVER, null);
    await kept.flush();
    change(storage.form as unknown as Record<string, unknown>);
  }
  const book = (form: Record<string, unknown>) => form.book as Record<string, unknown>;
  it.each<[string, (form: Record<string, unknown>) => void]>([
    ['another format', (f) => (f.format = 99)],
    ['no format', (f) => delete f.format],
    ['a mode that does not exist', (f) => (f.mode = 'scan')],
    ['an edit without a revision', (f) => (f.mode = 'edit')],
    ['no texts', (f) => delete f.texts],
    ['text that is none', (f) => (f.texts = { tag: 1, pages: '', year: '', seriesNumber: '' })],
    ['no book', (f) => delete f.book],
    ['a title that is none', (f) => (book(f).title = 7)],
    ['a status of the future', (f) => (book(f).status = 9)],
    ['a broken date', (f) => (book(f).readings = 'yesterday||')],
    ['a new book with an id', (f) => (book(f).id = 3)],
    ['a cover that is not there', () => (storage.stored!.cover = undefined)],
    ['the cover of another form', (f) => ((f.cover as { key: string }).key = 'x')],
    ['a day old', (f) => (f.savedAt = Date.now() - FORM_LIFETIME_MS)],
    ['of other books', (f) => (f.library = 'g9')],
    ['nothing of ours', () => (storage.stored = { form: 'hello', cover: 1 })],
  ])('is dropped: %s', async (_name, change) => {
    await snapshot(change);
    const { offer, looking } = (await start()).getState();
    expect({ offer, looking }).toEqual({ offer: null, looking: false });
    await vi.waitFor(() => expect(storage.stored).toBeNull());
  });

  it('is offered when it is nearly a day old', async () => {
    await snapshot((f) => (f.savedAt = Date.now() - FORM_LIFETIME_MS + 60_000));
    expect((await start()).getState().offer).not.toBeNull();
  });

  it('keeps nobody waiting when the storage fails', async () => {
    storage.read = () => Promise.reject(new Error('no storage here'));
    expect((await start()).getState().offer).toBeNull();
  });
});

describe('the offer', () => {
  async function offered() {
    const { form, kept } = openNew();
    form().setTitle('First');
    form().setCover(COVER, null);
    await kept.flush();
    return start();
  }

  it('is discarded for good, or comes back with Undo', async () => {
    const store = await offered();
    const before = structuredClone(storage.stored);
    const undo = store.getState().offer!.discard();
    expect(store.getState().offer).toBeNull();
    await vi.waitFor(() => expect(storage.stored).toBeNull());
    undo();
    expect(store.getState().offer?.form.book.title).toBe('First');
    await vi.waitFor(() => expect(storage.stored).toEqual(before));
  });

  it('stands while another form is written, and is stored again after that one', async () => {
    const store = await offered();
    await new Promise((resolve) => setTimeout(resolve, 2)); // a later form
    const second = openNew();
    second.form().setTitle('Second');
    await second.kept.flush();
    expect(storage.form?.book.title).toBe('Second');
    // Neither does it take the newer one's place, nor its removal the newer one away.
    store.getState().offer!.discard()();
    await second.kept.flush();
    expect(storage.form?.book.title).toBe('Second');
    await second.kept.end();
    store.getState().formEnded();
    await vi.waitFor(() => expect(storage.form?.book.title).toBe('First'));
    expect((await start()).getState().offer?.form.coverAction).toEqual({
      kind: 'set',
      bytes: COVER,
    });
  });

  it('is taken once', async () => {
    const store = await offered();
    const { resume } = store.getState().offer!;
    const both = await Promise.all([resume(), resume()]);
    expect(both.filter(Boolean)).toHaveLength(1);
    store.getState().formEnded();
    // Forward to the entry of a form that has ended opens an empty one.
    expect(store.getState().continued).toBeNull();
  });

  it('returns when the book cannot be read', async () => {
    await repo.insertBook(makeBook(0, { id: null }));
    const edit = await openEdit();
    edit.form().setNotes('mine');
    await edit.kept.flush();
    const store = await start();
    vi.spyOn(lib.db, 'select').mockRejectedValue(new Error('closed'));
    await expect(store.getState().offer!.resume()).rejects.toThrow('closed');
    expect(store.getState().offer).not.toBeNull();
  });
});

describe('a restore of a backup', () => {
  const restore = async () => {
    await lib.db.batch([setCoverGenerationStatement('g7')]);
    lib.events.emit({ kind: 'all' });
  };

  it('ends the offer and its Undo, and removes the snapshot', async () => {
    const { form, kept, stop } = openNew();
    form().setTitle('T');
    await kept.flush();
    stop();
    const store = await start();
    const undo = store.getState().offer!.discard();
    undo();
    await restore();
    expect(store.getState().offer).toBeNull();
    await vi.waitFor(() => expect(storage.stored).toBeNull());
    undo();
    expect(store.getState().offer).toBeNull();
  });

  it('that ended together with the page is noticed at the next start', async () => {
    const { form, kept } = openNew();
    form().setTitle('T');
    await kept.flush();
    await lib.db.batch([setCoverGenerationStatement('g7')]);
    expect((await start()).getState().offer).toBeNull();
  });

  it('leaves a new book that is open its snapshot, but not an edit of the old books', async () => {
    await repo.insertBook(makeBook(0, { id: null }));
    const fresh = openNew();
    fresh.form().setTitle('T');
    await restore();
    await fresh.kept.flush();
    expect(storage.form?.library).toBe('g7');
    await fresh.kept.end();

    const edit = await openEdit();
    edit.form().setNotes('mine');
    await edit.kept.flush();
    await lib.db.batch([setCoverGenerationStatement('g8')]);
    lib.events.emit({ kind: 'all' });
    edit.form().setNotes('mine too');
    await edit.kept.flush();
    expect(storage.stored).toBeNull();
  });
});

it('a snapshot has nothing in it that the storage cannot hold', async () => {
  const { form, kept } = openNew();
  form().setTitle('T');
  form().addReading();
  await kept.flush();
  const record: FormRecord = structuredClone(storage.form!);
  expect(record).toMatchObject({ format: 1, mode: 'new', bookId: null, cover: { kind: 'keep' } });
  expect(record.book.readings).toBe(new Reading().toString());
});
