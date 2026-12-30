// From an open form to the next start: what is written, how it is checked, and when it is offered,
// over a real in-memory library (plans/phase-11.md decision 8).
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { strFromU8, unzipSync } from 'fflate';
import { createBackup } from '../../../src/core/helpers/backup/backup-export';
import { contentRevision } from '../../../src/resources/content-revision';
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
  await store.getState().looked;
  return store;
}
async function resumed(store: Awaited<ReturnType<typeof start>>) {
  const next = (await store.getState().offers[0]!.resume())!;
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
    expect(store.getState().offers[0]?.form.book.title).toBe('Dune ');
    const back = createEditBookDraft({ kind: 'unfinished', form: await resumed(store) });
    expect(visible(back.getState())).toEqual(visible(form()));
    expect(back.getState().draft.readings).toHaveLength(3);
    expect(back.getState().dirty).toBe(true);
    expect(store.getState().offers).toEqual([]);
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
    expect((await start()).getState().offers[0]?.form.texts.tag).toBe('poetry');
  });

  it.each(['fails', 'comes too late'])(
    'is not offered again once it is saved, although its last write %s and the app is closed',
    async (how) => {
      await repo.insertBook(makeBook(0, { id: null }));
      for (const mode of ['new', 'edit'] as const) {
        const { form, kept } = mode === 'new' ? openNew() : await openEdit();
        form().setTitle('A');
        form().setAuthor('A');
        await kept.flush();
        form().setTitle('B');
        const write = storage.write;
        storage.write =
          how === 'fails'
            ? () => Promise.reject(new Error('full'))
            : () => new Promise<boolean>(() => undefined);
        void kept.flush();
        const result = await form().save(repo, Date.now, { formToken: kept.token });
        expect(result.kind).toBe('saved');
        expect(storage.form?.book.title).toBe('A');
        storage.write = write;
        expect((await start()).getState().offers).toEqual([]);
        await vi.waitFor(() => expect(storage.stored).toBeNull());
      }
    },
  );

  it('is known to be saved when it was written over a conflict, also after other saves', async () => {
    await repo.insertBook(makeBook(0, { id: null }));
    const { form, kept } = await openEdit();
    form().setNotes('mine');
    await kept.flush();
    await form().overwrite(repo, Date.now, { formToken: kept.token });
    const other = openNew();
    other.form().setTitle('T');
    other.form().setAuthor('A');
    await other.form().save(repo, Date.now, { formToken: other.kept.token });
    expect((await start()).getState().offers).toEqual([]);
  });

  it('is offered when only another write made the book what the form says', async () => {
    const id = await repo.addBook(makeBook(0, { id: null }), { kind: 'set', bytes: COVER });
    const changes: ((form: () => EditBookState) => void)[] = [
      (form) => form().setTexts({ tag: 'waiting' }),
      (form) => form().setCover(new Uint8Array([4, 5]), null),
      (form) => form().setNotes('the same'),
    ];
    for (const change of changes) {
      const { form, kept, stop } = await openEdit(id);
      change(form);
      await kept.flush();
      stop();
      const { rev, book } = (await repo.getBookSnapshot(id))!;
      await repo.updateBookIfUnchanged(book.copyWith({ notes: 'the same' }), rev, { kind: 'keep' });
      const store = await start();
      expect(store.getState().offers).toHaveLength(1);
      expect(storage.all).toHaveLength(1);
      await storage.remove();
    }
  });

  it('that was not saved keeps its old revision: today\u2019s conflict dialog', async () => {
    await repo.insertBook(makeBook(0, { id: null, tags: 'a' }));
    const { form, kept } = await openEdit();
    form().setSeries('Saga ');
    await kept.flush();
    await repo.updateBook((await repo.getBook(1))!.copyWith({ notes: 'from elsewhere' }));
    const back = open({ kind: 'unfinished', form: await resumed(await start()) }, 'edit', 1);
    expect(await back.form().save(repo, Date.now, { formToken: back.kept.token })).toEqual({
      kind: 'conflict',
    });
    await back.kept.flush();
    expect((await start()).getState().offers).toHaveLength(1); // a refused save leaves no receipt
  });

  it('leaves its receipts out of a backup, and only those of the last days in the library', async () => {
    const receipts = async () =>
      (await lib.db.select("SELECT key FROM web_meta WHERE key GLOB 'saved_form:*'")).map(
        (r) => r.key,
      );
    const day = 24 * 60 * 60 * 1000;
    const saveAs = (formToken: string) =>
      createEditBookDraft({ kind: 'new', book: makeBook(0, { id: null }) })
        .getState()
        .save(repo, Date.now, { formToken });
    const now = vi.spyOn(Date, 'now').mockReturnValue(Date.now() - 3 * day);
    await saveAs('old');
    now.mockRestore();
    const before = await contentRevision(lib.db);
    await repo.addBook(makeBook(0, { id: null }), { kind: 'keep' });
    const oneBook = (await contentRevision(lib.db)) - before;
    await saveAs('one');
    await saveAs('two');
    // Only the books count as a change of the library.
    expect(await contentRevision(lib.db)).toBe(before + 3 * oneBook);
    expect(await receipts()).toEqual(['saved_form:one', 'saved_form:two']);
    const files = Object.entries(unzipSync((await createBackup(lib)).bytes));
    expect(files.filter(([, bytes]) => strFromU8(bytes).includes('saved_form'))).toEqual([]);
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

describe('genres', () => {
  it('survive with what is typed of one, which alone is a change too', async () => {
    const typed = openNew();
    typed.form().setTexts({ genre: 'Cli' });
    await typed.kept.flush();
    expect((await resumed(await start())).texts.genre).toBe('Cli');

    typed.form().addGenre('g:fantasy');
    typed.form().addGenre('c:Climate fiction');
    await typed.kept.flush();
    const next = await resumed(await start());
    expect(next.book.genres).toEqual(['c:Climate fiction', 'g:fantasy']);
    expect(open({ kind: 'unfinished', form: next }).form()).toMatchObject({
      genresFrom: null,
      genresChosen: true,
    });
  });

  it('changed before the app was closed are kept when saving over another change', async () => {
    await repo.insertBook(makeBook(0, { id: null, genres: ['g:crime'] }));
    const { form, kept } = await openEdit();
    form().removeGenre('g:crime');
    form().addGenre('g:horror');
    await kept.flush();
    await repo.updateBook((await repo.getBook(1))!.copyWith({ genres: ['g:mind'] }));
    const next = open({ kind: 'unfinished', form: await resumed(await start()) }, 'edit', 1);
    expect((await next.form().save(repo, Date.now)).kind).toBe('conflict');
    expect((await next.form().overwrite(repo, Date.now)).kind).toBe('saved');
    expect((await repo.getBook(1))!.genres).toEqual(['g:horror']);
  });

  it('are not missed in a snapshot of before there was a field for them', async () => {
    const { form, kept } = openNew();
    form().setTitle('Old');
    await kept.flush();
    delete (storage.form!.texts as Partial<FormRecord['texts']>).genre;
    delete storage.form!.genresChosen;
    const next = await resumed(await start());
    expect(next).toMatchObject({ texts: { genre: '' }, genresChosen: false });
    expect(next.book).toMatchObject({ title: 'Old', genres: [] });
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
    ['a genre that is none', (f) => ((f.texts as { genre: unknown }).genre = 1)],
    ['no book', (f) => delete f.book],
    ['a title that is none', (f) => (book(f).title = 7)],
    ['a status of the future', (f) => (book(f).status = 9)],
    ['a broken date', (f) => (book(f).readings = 'yesterday||')],
    ['a new book with an id', (f) => (book(f).id = 3)],
    ['a cover that is not there', () => (storage.stored!.cover = undefined)],
    ['the cover of another form', (f) => ((f.cover as { key: string }).key = 'x')],
    ['a day old', (f) => (f.savedAt = Date.now() - FORM_LIFETIME_MS)],
    ['of other books', (f) => (f.library = 'g9')],
    ['nothing of ours', () => (storage.all = [{ form: 'hello', cover: 1 }])],
  ])('is dropped: %s', async (_name, change) => {
    await snapshot(change);
    expect((await start()).getState().offers).toEqual([]);
    await vi.waitFor(() => expect(storage.stored).toBeNull());
  });

  it('is offered when it is nearly a day old', async () => {
    await snapshot((f) => (f.savedAt = Date.now() - FORM_LIFETIME_MS + 60_000));
    expect((await start()).getState().offers).toHaveLength(1);
  });

  it('is no trouble when the storage fails', async () => {
    storage.read = () => Promise.reject(new Error('no storage here'));
    expect((await start()).getState().offers).toEqual([]);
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
    const undo = store.getState().offers[0]!.discard();
    expect(store.getState().offers).toEqual([]);
    await vi.waitFor(() => expect(storage.stored).toBeNull());
    undo();
    expect(store.getState().offers[0]?.form.book.title).toBe('First');
    await vi.waitFor(() => expect(storage.stored).toEqual(before));
  });

  it('stands while another form is written; at the next start there are both, the newest first', async () => {
    const store = await offered();
    await new Promise((resolve) => setTimeout(resolve, 2)); // a later form
    const second = openNew();
    second.form().setTitle('Second');
    await second.kept.flush();
    expect(storage.titles).toEqual(['First', 'Second']);
    // Neither has anything to do with the other's end.
    store.getState().offers[0]!.discard()();
    await second.kept.flush();
    expect(storage.titles.sort()).toEqual(['First', 'Second']);
    second.stop();

    const titles = (from: Awaited<ReturnType<typeof start>>) =>
      from.getState().offers.map(({ form }) => form.book.title);
    const next = await start();
    expect(titles(next)).toEqual(['Second', 'First']);
    const undo = next.getState().offers[0]!.discard();
    expect(titles(next)).toEqual(['First']);
    await vi.waitFor(() => expect(storage.titles).toEqual(['First']));
    undo();
    expect(titles(next)).toEqual(['Second', 'First']);
    await vi.waitFor(() => expect(storage.titles.sort()).toEqual(['First', 'Second']));

    const again = open({ kind: 'unfinished', form: await resumed(next) });
    await again.kept.end();
    next.getState().formEnded();
    expect(titles(next)).toEqual(['First']);
    expect(storage.titles).toEqual(['First']);
    expect((await resumed(next)).coverAction).toEqual({ kind: 'set', bytes: COVER });
  });

  it('is taken once', async () => {
    const store = await offered();
    const { resume } = store.getState().offers[0]!;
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
    await expect(store.getState().offers[0]!.resume()).rejects.toThrow('closed');
    expect(store.getState().offers).toHaveLength(1);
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
    const undo = store.getState().offers[0]!.discard();
    undo();
    await restore();
    expect(store.getState().offers).toEqual([]);
    await vi.waitFor(() => expect(storage.stored).toBeNull());
    undo();
    expect(store.getState().offers).toEqual([]);
  });

  it('that ended together with the page is noticed at the next start', async () => {
    const { form, kept } = openNew();
    form().setTitle('T');
    await kept.flush();
    await lib.db.batch([setCoverGenerationStatement('g7')]);
    expect((await start()).getState().offers).toEqual([]);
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
