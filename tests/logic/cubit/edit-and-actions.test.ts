// P2-2c (state): drafts, guarded save + conflict flow, book actions, current book, selection.
import { describe, expect, it } from 'vitest';
import { BookFormat } from '../../../src/core/constants/enums/book-format';
import { BookStatus } from '../../../src/core/constants/enums/book-status';
import {
  addQuote,
  deleteBookPermanently,
  duplicateDraftSource,
  finishReading,
  newBookDraftSource,
  noteProgress,
  restoreBook,
  softDeleteBook,
  startReading,
  toggleFavourite,
} from '../../../src/logic/actions/book-actions';
import { createCurrentBookStore } from '../../../src/logic/cubit/current-book-cubit';
import { createEditBookDraft } from '../../../src/logic/cubit/edit-book-cubit';
import { createSelectedBooksStore } from '../../../src/logic/cubit/selected-books-cubit';
import { Book } from '../../../src/model/book';
import { DartDateTime } from '../../../src/model/dart-date-time';
import { Reading } from '../../../src/model/reading';
import { ReadingTime } from '../../../src/model/reading-time';
import { Repository } from '../../../src/resources/repository';
import { memoryLibrary } from '../../helpers/library';

const at = (iso: string) => () => DartDateTime.parse(iso).epochMs;
const clock = at('2026-12-15T21:30:15.000');
const d = (s: string) => DartDateTime.parse(s);
const base = (title: string, extra: Partial<ConstructorParameters<typeof Book>[0]> = {}) =>
  new Book({
    title,
    author: 'A',
    status: BookStatus.read,
    readings: [],
    dateAdded: d('2026-01-01T00:00:00.000'),
    dateModified: d('2026-01-01T00:00:00.000'),
    ...extra,
  });

async function setup() {
  const lib = await memoryLibrary();
  return { lib, repo: new Repository(lib) };
}
const tick = () => new Promise((r) => setTimeout(r, 0));

describe('ReadingTime text (reading_time.dart toString)', () => {
  it('joins non-zero parts with plural strings', () => {
    expect(ReadingTime.toMilliSeconds(1, 2, 0).format()).toBe('1 day 2 hours');
    expect(ReadingTime.toMilliSeconds(0, 0, 1).format()).toBe('1 minute');
    expect(ReadingTime.toMilliSeconds(0, 0, 0).format()).toBe('');
  });
});

describe('new book and duplicate sources', () => {
  it('a new book takes the list status, the default format and "now" when created', () => {
    const b = newBookDraftSource(BookStatus.forLater, BookFormat.ebook, clock);
    expect([b.id, b.title, b.author, b.status, b.bookFormat, b.tags]).toEqual([
      null,
      '',
      '',
      BookStatus.forLater,
      BookFormat.ebook,
      null,
    ]);
    expect(b.dateAdded.toIso8601String()).toBe('2026-12-15T21:30:15.000');
  });

  it('duplicate: " copy", no readings, rating null, not deleted, new dates and uuid, status/favourite kept', () => {
    const src = base('Dune', {
      rating: 40,
      favourite: true,
      deleted: true,
      status: BookStatus.unfinished,
      readings: [new Reading(d('2020-01-01T00:00:00.000'))],
      uuid: '11111111-2222-4333-8444-555555555555',
      tags: 'sf',
    });
    const dup = duplicateDraftSource(src, clock);
    expect([
      dup.title,
      dup.readings,
      dup.rating,
      dup.deleted,
      dup.uuid,
      dup.status,
      dup.favourite,
      dup.tags,
    ]).toEqual(['Dune copy', [], null, false, null, BookStatus.unfinished, true, 'sf']);
    expect(dup.dateModified.toIso8601String()).toBe('2026-12-15T21:30:15.000');
  });
});

describe('edit draft (edit_book_cubit.dart)', () => {
  it('setters follow Dart: empty text → null except title/author; pages int.parse; rating in tenths as given', () => {
    const draft = createEditBookDraft({
      kind: 'new',
      book: newBookDraftSource(BookStatus.read, BookFormat.paperback, clock),
    });
    const s = draft.getState();
    s.setTitle('');
    s.setSubtitle('');
    s.setPublisher('');
    s.setPages('');
    s.setPublicationYear('x');
    s.setRating(37);
    s.setISBN('');
    const b = draft.getState().draft;
    expect([
      b.title,
      b.subtitle,
      b.publisher,
      b.pages,
      b.publicationYear,
      b.rating,
      b.isbn,
    ]).toEqual(['', null, null, null, null, 37, null]);
    s.setPages('12');
    expect(draft.getState().draft.pages).toBe(12);
    expect(draft.getState().dirty).toBe(true);
  });

  it('tags are normalised (trim, no empty, no separator) and toggle', () => {
    const draft = createEditBookDraft({
      kind: 'new',
      book: newBookDraftSource(BookStatus.read, BookFormat.paperback, clock),
    });
    const s = draft.getState();
    s.addTag('  sci-fi ');
    s.addTag('a|||||b');
    s.addTag('   ');
    s.addTag('sci-fi');
    expect(draft.getState().draft.tags).toBe('sci-fi|||||ab');
    s.removeTag('sci-fi');
    s.removeTag('ab');
    expect(draft.getState().draft.tags).toBeNull();
  });

  it('readings are replaced immutably', () => {
    const draft = createEditBookDraft({
      kind: 'new',
      book: newBookDraftSource(BookStatus.read, BookFormat.paperback, clock),
    });
    const before = draft.getState().draft;
    draft.getState().addReading();
    draft.getState().setReadingStartDate(0, d('2026-01-02T00:00:00.000'));
    draft.getState().setCustomReadingTime(0, ReadingTime.toMilliSeconds(0, 1, 0));
    expect(before.readings).toEqual([]);
    expect(draft.getState().draft.readings[0]?.startDate?.toIso8601String()).toBe(
      '2026-01-02T00:00:00.000',
    );
    draft.getState().removeReading(0);
    expect(draft.getState().draft.readings).toEqual([]);
  });

  it('validation like Dart: title, author, finish >= start', async () => {
    const { repo } = await setup();
    const draft = createEditBookDraft({
      kind: 'new',
      book: newBookDraftSource(BookStatus.read, BookFormat.paperback, clock),
    });
    expect((await draft.getState().save(repo, clock)).kind).toBe('invalid');
    draft.getState().setTitle('T');
    draft.getState().setAuthor('A');
    draft.getState().addReading();
    draft.getState().setReadingStartDate(0, d('2026-02-01T00:00:00.000'));
    draft.getState().setReadingFinishDate(0, d('2026-01-01T00:00:00.000'));
    const res = await draft.getState().save(repo, clock);
    expect(res.kind === 'invalid' && res.error).toBe('finish_date_before_start');
  });

  it('save new → id; save edit sets dateModified; a stale draft conflicts and keeps its text', async () => {
    const { repo } = await setup();
    const draft = createEditBookDraft({
      kind: 'new',
      book: newBookDraftSource(BookStatus.read, BookFormat.paperback, clock),
    });
    draft.getState().setTitle('T');
    draft.getState().setAuthor('A');
    draft.getState().setCover(new Uint8Array([1, 2]), null);
    const created = await draft.getState().save(repo, clock);
    expect(created.kind).toBe('saved');
    const id = created.kind === 'saved' ? created.id : -1;
    expect(await repo.readCover(id)).toEqual(new Uint8Array([1, 2]));

    const edit = createEditBookDraft({ kind: 'edit', snapshot: (await repo.getBookSnapshot(id))! });
    edit.getState().setNotes('mine');
    await repo.updateBook((await repo.getBook(id))!.copyWith({ notes: 'other tab' }));
    const res = await edit.getState().save(repo, at('2026-12-16T08:00:00.000'));
    expect(res.kind).toBe('conflict');
    expect(edit.getState().draft.notes).toBe('mine'); // draft kept
    expect((await repo.getBook(id))?.notes).toBe('other tab');

    const forced = await edit.getState().overwrite(repo, at('2026-12-16T08:00:00.000'));
    expect(forced.kind).toBe('saved');
    const stored = (await repo.getBook(id))!;
    expect([stored.notes, stored.dateModified.toIso8601String()]).toEqual([
      'mine',
      '2026-12-16T08:00:00.000',
    ]);
    expect(await repo.readCover(id)).toEqual(new Uint8Array([1, 2])); // cover untouched = keep
  });

  it('missing book on save; no duplicate submits while saving', async () => {
    const { repo } = await setup();
    const id = await repo.insertBook(base('x'));
    const edit = createEditBookDraft({ kind: 'edit', snapshot: (await repo.getBookSnapshot(id))! });
    edit.getState().setTitle('y');
    await repo.deleteBook(id);
    expect((await edit.getState().save(repo, clock)).kind).toBe('missing');
    const again = createEditBookDraft({ kind: 'new', book: base('n') });
    const p1 = again.getState().save(repo, clock);
    expect(again.getState().saving).toBe(true);
    expect((await again.getState().save(repo, clock)).kind).toBe('busy');
    await p1;
  });

  it('cover actions: set, remove (clears blurhash), untouched = keep', async () => {
    const { repo } = await setup();
    const id = await repo.addBook(base('c', { blurHash: 'LEHV6nWB2yk8pyo0adR*.7kCMdnj' }), {
      kind: 'set',
      bytes: new Uint8Array([5]),
    });
    const edit = createEditBookDraft({ kind: 'edit', snapshot: (await repo.getBookSnapshot(id))! });
    edit.getState().removeCover();
    await edit.getState().save(repo, clock);
    const b = (await repo.getBook(id))!;
    expect([b.hasCover, b.blurHash]).toEqual([false, null]);
  });
});

describe('book actions act on the current stored row', () => {
  it('start, finish (quick rating; Skip keeps the rating), favourite', async () => {
    const { repo } = await setup();
    const id = await repo.insertBook(base('b', { status: BookStatus.forLater, rating: 30 }));
    await startReading(repo, id, clock);
    let b = (await repo.getBook(id))!;
    expect([b.status, b.readings[0]?.startDate?.toIso8601String()]).toEqual([
      BookStatus.inProgress,
      '2026-12-15T00:00:00.000',
    ]);
    await finishReading(repo, id, null, clock); // Skip
    b = (await repo.getBook(id))!;
    expect([b.status, b.rating, b.readings[0]?.finishDate?.toIso8601String()]).toEqual([
      BookStatus.read,
      30,
      '2026-12-15T00:00:00.000',
    ]);
    await toggleFavourite(repo, id);
    expect((await repo.getBook(id))?.favourite).toBe(true);
  });

  it('a stale screen copy cannot undo a concurrent change (re-read under a guarded save)', async () => {
    const { repo } = await setup();
    const id = await repo.insertBook(base('b', { status: BookStatus.forLater }));
    await repo.updateBook((await repo.getBook(id))!.copyWith({ notes: 'from another tab' }));
    await startReading(repo, id, clock);
    expect((await repo.getBook(id))?.notes).toBe('from another tab');
  });

  it('soft delete, restore, permanent delete', async () => {
    const { repo } = await setup();
    const id = await repo.insertBook(base('b'));
    await softDeleteBook(repo, id);
    expect((await repo.getDeletedBooks()).map((b) => b.id)).toEqual([id]);
    await restoreBook(repo, id);
    expect(await repo.getDeletedBooks()).toEqual([]);
    await deleteBookPermanently(repo, id);
    expect(await repo.getBook(id)).toBeNull();
  });
});

describe('current book store', () => {
  it('reloads on events for its id (or global), ignores other books, retries a raced load', async () => {
    const { lib, repo } = await setup();
    const a = await repo.insertBook(base('a'));
    const b = await repo.insertBook(base('b'));
    const store = createCurrentBookStore(lib, a);
    const stop = store.getState().start();
    await store.getState().load();
    expect(store.getState().snapshot?.book.title).toBe('a');
    let loads = 0;
    const select = lib.db.select.bind(lib.db);
    lib.db.select = (sql, bind) => {
      if (sql.includes('web_book_rev')) loads++;
      return select(sql, bind);
    };
    await repo.updateBook((await repo.getBook(b))!.copyWith({ title: 'b2' })); // other book
    await tick();
    expect(loads).toBe(0);
    await repo.updateBook((await repo.getBook(a))!.copyWith({ title: 'a2' }));
    await new Promise((r) => setTimeout(r, 10));
    expect(store.getState().snapshot?.book.title).toBe('a2');
    stop();
  });

  it('a load that raced an event for its id is retried, not applied stale', async () => {
    const { lib, repo } = await setup();
    const a = await repo.insertBook(base('a'));
    const store = createCurrentBookStore(lib, a);
    const stop = store.getState().start();
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    const select = lib.db.select.bind(lib.db);
    let first = true;
    lib.db.select = async (sql, bind) => {
      const rows = await select(sql, bind);
      if (first && sql.includes('web_book_rev')) {
        first = false;
        await gate;
      }
      return rows;
    };
    const loading = store.getState().load();
    await tick();
    await repo.updateBook((await repo.getBook(a))!.copyWith({ title: 'newer' }));
    release();
    await loading;
    await new Promise((r) => setTimeout(r, 10));
    expect(store.getState().snapshot?.book.title).toBe('newer');
    stop();
  });

  it('a deleted book shows not-found', async () => {
    const { lib, repo } = await setup();
    const store = createCurrentBookStore(lib, 999);
    await store.getState().load();
    expect(store.getState().status).toBe('not-found');
    void repo;
  });
});

describe('selected books', () => {
  it('toggle, range, clear, reconcile after events', () => {
    const sel = createSelectedBooksStore();
    sel.getState().toggle(1);
    sel.getState().toggle(2);
    sel.getState().toggle(1);
    expect([...sel.getState().ids]).toEqual([2]);
    sel.getState().selectRange([5, 6, 7, 8], 6, 8);
    expect([...sel.getState().ids].sort()).toEqual([2, 6, 7, 8]);
    sel.getState().reconcile(new Set([2, 7]));
    expect([...sel.getState().ids].sort()).toEqual([2, 7]);
    sel.getState().deselectMany([7, 99]);
    expect([...sel.getState().ids]).toEqual([2]);
    sel.getState().clear();
    expect(sel.getState().ids.size).toBe(0);
  });
});

describe('P2-2c review fixes', () => {
  it('overwrite → concurrent update → next save conflicts (revision belongs to the overwrite)', async () => {
    const { repo } = await setup();
    const id = await repo.insertBook(base('x'));
    const edit = createEditBookDraft({ kind: 'edit', snapshot: (await repo.getBookSnapshot(id))! });
    edit.getState().setNotes('mine');
    await repo.updateBook((await repo.getBook(id))!.copyWith({ notes: 'tab 2' }));
    expect((await edit.getState().save(repo, clock)).kind).toBe('conflict');
    expect((await edit.getState().overwrite(repo, clock)).kind).toBe('saved');
    await repo.updateBook((await repo.getBook(id))!.copyWith({ notes: 'tab 3' }));
    edit.getState().setNotes('mine again');
    expect((await edit.getState().save(repo, clock)).kind).toBe('conflict');
    expect((await repo.getBook(id))?.notes).toBe('tab 3');
  });

  it('an overwrite leaves the quotes and the progress noted meanwhile, which the form does not show', async () => {
    const { repo } = await setup();
    const id = await repo.insertBook(base('x', { status: BookStatus.inProgress }));
    const edit = createEditBookDraft({ kind: 'edit', snapshot: (await repo.getBookSnapshot(id))! });
    const quote = { text: 'Kept', page: 3, added: '2026-12-15T10:00:00.000Z' };
    await addQuote(repo, id, quote);
    await noteProgress(repo, id, { unit: 'page', value: 12 }, clock, []);
    const noted = { quotes: [quote], progress: [{ day: '2026-12-15', unit: 'page', value: 12 }] };
    edit.getState().setNotes('mine');
    expect((await edit.getState().save(repo, clock)).kind).toBe('conflict');
    expect((await edit.getState().overwrite(repo, clock)).kind).toBe('saved');
    expect(await repo.getBook(id)).toMatchObject({ notes: 'mine', ...noted });
    // Nor does the same form undo them when it saves again.
    edit.getState().setNotes('mine again');
    expect((await edit.getState().save(repo, clock)).kind).toBe('saved');
    expect(await repo.getBook(id)).toMatchObject({ notes: 'mine again', ...noted });
  });

  it('edits made while a save is pending are ignored (draft read-only), not silently lost', async () => {
    const { lib, repo } = await setup();
    const id = await repo.insertBook(base('x'));
    const edit = createEditBookDraft({ kind: 'edit', snapshot: (await repo.getBookSnapshot(id))! });
    edit.getState().setTitle('saved title');
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    const batch = lib.db.batch.bind(lib.db);
    lib.db.batch = async (st) => {
      await gate;
      return batch(st);
    };
    const saving = edit.getState().save(repo, clock);
    await tick();
    edit.getState().setTitle('typed during save');
    edit.getState().setCover(new Uint8Array([1]), null);
    expect(edit.getState().draft.title).toBe('saved title');
    release();
    lib.db.batch = batch;
    expect((await saving).kind).toBe('saved');
    expect(edit.getState().dirty).toBe(false);
    expect(edit.getState().coverAction).toEqual({ kind: 'keep' });
  });

  it('a failed save keeps the draft and allows a retry', async () => {
    const { lib, repo } = await setup();
    const id = await repo.insertBook(base('x'));
    const edit = createEditBookDraft({ kind: 'edit', snapshot: (await repo.getBookSnapshot(id))! });
    edit.getState().setNotes('keep me');
    const batch = lib.db.batch.bind(lib.db);
    lib.db.batch = () => Promise.reject(new Error('disk full'));
    const res = await edit.getState().save(repo, clock);
    expect(res.kind).toBe('failed');
    expect([edit.getState().draft.notes, edit.getState().dirty, edit.getState().saving]).toEqual([
      'keep me',
      true,
      false,
    ]);
    lib.db.batch = batch;
    expect((await edit.getState().save(repo, clock)).kind).toBe('saved');
  });

  it('setters clear populated fields to null like Dart; rating and reading fields can be cleared', () => {
    const src = base('x', {
      subtitle: 's',
      description: 'd',
      publisher: 'p',
      isbn: 'i',
      olid: 'o',
      myReview: 'r',
      notes: 'n',
      pages: 10,
      publicationYear: 2000,
      rating: 40,
      readings: [
        new Reading(
          d('2026-01-01T00:00:00.000'),
          d('2026-01-02T00:00:00.000'),
          ReadingTime.toMilliSeconds(0, 1, 0),
        ),
      ],
    });
    const edit = createEditBookDraft({ kind: 'edit', snapshot: { book: src, rev: 1 } });
    const s = edit.getState();
    s.setSubtitle('');
    s.setDescription('');
    s.setPublisher('');
    s.setISBN('');
    s.setOLID('');
    s.setMyReview('');
    s.setNotes('');
    s.setPages('');
    s.setPublicationYear('');
    s.clearRating();
    s.setReadingStartDate(0, null);
    s.setReadingFinishDate(0, null);
    s.setCustomReadingTime(0, null);
    const b = edit.getState().draft;
    expect([
      b.subtitle,
      b.description,
      b.publisher,
      b.isbn,
      b.olid,
      b.myReview,
      b.notes,
      b.pages,
      b.publicationYear,
      b.rating,
    ]).toEqual([null, null, null, null, null, null, null, null, null, null]);
    expect(b.readings[0]?.isEmpty()).toBe(true);
  });
});

describe('current book store races (P2-2c review)', () => {
  it('two loads racing: only the latest applies', async () => {
    const { lib, repo } = await setup();
    const a = await repo.insertBook(base('a'));
    const store = createCurrentBookStore(lib, a);
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    const select = lib.db.select.bind(lib.db);
    let n = 0;
    lib.db.select = async (sql, bind) => {
      const rows = await select(sql, bind);
      if (sql.includes('web_book_rev') && ++n === 1) await gate;
      return rows;
    };
    const first = store.getState().load();
    await tick();
    await repo.updateBook((await repo.getBook(a))!.copyWith({ title: 'second' }));
    await store.getState().load();
    release();
    await first;
    expect(store.getState().snapshot?.book.title).toBe('second');
  });

  it('an unrelated event during a pending load does not cause a retry; the result applies', async () => {
    const { lib, repo } = await setup();
    const a = await repo.insertBook(base('a'));
    const b = await repo.insertBook(base('b'));
    const store = createCurrentBookStore(lib, a);
    const stop = store.getState().start();
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    const select = lib.db.select.bind(lib.db);
    let reads = 0;
    lib.db.select = async (sql, bind) => {
      const rows = await select(sql, bind);
      if (sql.includes('web_book_rev')) {
        reads++;
        if (reads === 1) await gate;
      }
      return rows;
    };
    const loading = store.getState().load();
    await tick();
    await repo.updateBook((await repo.getBook(b))!.copyWith({ title: 'b2' }));
    release();
    await loading;
    expect(store.getState().snapshot?.book.title).toBe('a');
    expect(reads).toBe(1);
    stop();
  });
});

describe('P2-2c review round 2', () => {
  it('a write queued during the overwrite is detected by the next guarded save', async () => {
    const { lib, repo } = await setup();
    const id = await repo.insertBook(base('x'));
    const edit = createEditBookDraft({ kind: 'edit', snapshot: (await repo.getBookSnapshot(id))! });
    await repo.updateBook((await repo.getBook(id))!.copyWith({ notes: 'tab 2' }));
    edit.getState().setNotes('mine');
    expect((await edit.getState().save(repo, clock)).kind).toBe('conflict');
    // Hold the overwrite's batch, queue another write behind it, then release.
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    let entered!: () => void;
    const inBatch = new Promise<void>((r) => (entered = r));
    const batch = lib.db.batch.bind(lib.db);
    lib.db.batch = async (st) => {
      entered();
      await gate;
      lib.db.batch = batch;
      return batch(st);
    };
    const overwriting = edit.getState().overwrite(repo, clock);
    await inBatch;
    const queued = repo.updateBook(base('queued', { id, notes: 'queued write' }));
    release();
    expect((await overwriting).kind).toBe('saved');
    await queued;
    edit.getState().setNotes('mine again');
    expect((await edit.getState().save(repo, clock)).kind).toBe('conflict');
    expect((await repo.getBook(id))?.notes).toBe('queued write');
  });
});
