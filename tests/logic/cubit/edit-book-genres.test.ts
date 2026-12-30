// The genres of the form's draft (plans/genres.md): what Open Library or Discover suggests goes into
// an untouched new book only, and what the reader has chosen is kept.
import { describe, expect, it, vi } from 'vitest';
import {
  createEditBookDraft,
  type DraftSource,
  type PendingDownloads,
} from '../../../src/logic/cubit/edit-book-cubit';
import type { WorkDetails } from '../../../src/logic/open-library/fetch-description';
import { MAX_GENRES } from '../../../src/model/book-genre';
import { Repository } from '../../../src/resources/repository';
import { memoryLibrary } from '../../helpers/library';
import { makeBook } from '../../ui/helpers/books';

const clock = () => Date.UTC(2026, 11, 30);
const NONE = { kind: 'none' } as const;
const FANTASY: WorkDetails = { description: NONE, subjects: ['Fantasy fiction', 'Dragons'] };

function open(source: DraftSource) {
  const answers: { signal: AbortSignal; answer: (details: WorkDetails) => void }[] = [];
  const store = createEditBookDraft(source, {
    downloader: {
      downloadCover: vi.fn(),
      fetchWorkDetails: (_work, signal) =>
        new Promise((answer) => answers.push({ signal, answer })),
    },
  });
  return { store, form: () => store.getState(), answers };
}
const openNew = (pending?: PendingDownloads) =>
  open({ kind: 'new', book: makeBook(0, { id: null }), pending });
/** The classifier is loaded when it is first needed. */
const suggested = (form: ReturnType<typeof openNew>['form']) =>
  vi.waitFor(() => expect(form().genresFrom).toBe('openlibrary'));
const settle = async () => {
  await import('../../../src/model/discover/subject-genres');
  await new Promise((resolve) => setTimeout(resolve, 20));
};

describe('suggested genres', () => {
  it('come with the description of the work, and are no change by the reader', async () => {
    const { form, answers } = openNew({ work: 'OL1W' });
    form().start();
    expect(answers).toHaveLength(1);
    answers[0]!.answer({ ...FANTASY, description: { kind: 'found', description: 'Text' } });
    await suggested(form);
    expect(form()).toMatchObject({ dirty: false, genresChosen: false });
    expect(form().draft).toMatchObject({ genres: ['g:fantasy'], description: 'Text' });
  });

  it('that are known already are there at once, and give way to those of the work', async () => {
    const { form, answers } = openNew({ work: 'OL1W', genres: ['g:leisure'] });
    expect(form()).toMatchObject({ dirty: false, genresFrom: 'openlibrary' });
    expect(form().draft.genres).toEqual(['g:leisure']);
    form().start();
    answers[0]!.answer(FANTASY);
    await vi.waitFor(() => expect(form().draft.genres).toEqual(['g:fantasy']));
  });

  it.each<[string, WorkDetails]>([
    ['a work without subjects', { description: NONE, subjects: [] }],
    ['subjects that say nothing', { description: NONE, subjects: ['Bilbo Baggins'] }],
    [
      'no connection',
      { description: { kind: 'error', reason: 'network', offline: true }, subjects: [] },
    ],
  ])('of the edition stay with %s', async (_name, details) => {
    const { form, answers } = openNew({ work: 'OL1W', genres: ['g:leisure'] });
    form().start();
    answers[0]!.answer(details);
    await settle();
    expect(form().draft.genres).toEqual(['g:leisure']);
  });

  it('of Discover say so, and the work is not asked for its own', async () => {
    const describe = () => Promise.resolve(NONE);
    const { form, answers } = openNew({
      work: 'OL1W',
      describe,
      genres: ['g:crime'],
      genresFrom: 'discover',
    });
    form().start();
    await settle();
    expect(form()).toMatchObject({ genresFrom: 'discover', dirty: false });
    expect(answers).toHaveLength(0);
  });

  it.each<[string, (form: ReturnType<typeof openNew>['form']) => void, string[]]>([
    ['added one', (form) => form().addGenre('g:horror'), ['g:horror', 'g:leisure']],
    ['removed one', (form) => form().removeGenre('g:leisure'), []],
    ['begun to type', (form) => form().setTexts({ genre: 'h' }), ['g:leisure']],
  ])('do not come any more once the reader has %s', async (_name, act, expected) => {
    const { form, answers } = openNew({ work: 'OL1W', genres: ['g:leisure'] });
    form().start();
    act(form);
    expect(form().genresFrom).toBeNull();
    answers[0]!.answer(FANTASY);
    await settle();
    expect(form().draft.genres).toEqual(expected);
  });

  it('come although another field was changed', async () => {
    const { form, answers } = openNew({ work: 'OL1W' });
    form().start();
    form().setTitle('Mine');
    answers[0]!.answer(FANTASY);
    await suggested(form);
    expect(form().draft).toMatchObject({ title: 'Mine', genres: ['g:fantasy'] });
  });

  it('survive React starting the jobs twice; a closed form gets none', async () => {
    const { form, answers } = openNew({ work: 'OL1W' });
    form().start()();
    const stop = form().start();
    answers[0]!.answer({ description: NONE, subjects: ['Cooking'] });
    answers[1]!.answer(FANTASY);
    await suggested(form);
    expect(form().draft.genres).toEqual(['g:fantasy']);

    const closed = openNew({ work: 'OL1W' });
    closed.form().start()();
    closed.answers[0]!.answer(FANTASY);
    await settle();
    expect(closed.form().draft.genres).toEqual([]);
    stop();
  });

  it('are not waited for, and change nothing after saving', async () => {
    const repo = new Repository(await memoryLibrary());
    const { form, answers } = openNew({ work: 'OL1W' });
    form().start();
    expect(await form().save(repo, clock)).toEqual({ kind: 'saved', id: 1 });
    answers[0]!.answer(FANTASY);
    await settle();
    expect(form()).toMatchObject({ genresFrom: null, draft: { genres: [] } });
    expect((await repo.getBook(1))!.genres).toEqual([]);
  });

  it('are stored with the book', async () => {
    const repo = new Repository(await memoryLibrary());
    const { form } = openNew({ genres: ['g:poetry', 'g:classics'] });
    await form().save(repo, clock);
    expect((await repo.getBook(1))!.genres).toEqual(['g:classics', 'g:poetry']);
  });
});

describe('the genres of the reader', () => {
  it('are each there once, in the order they are stored, up to the limit', () => {
    const { form } = openNew();
    form().addGenre('g:horror');
    form().addGenre('c:Épic');
    form().addGenre('c:epic');
    expect(form()).toMatchObject({ dirty: true, genresChosen: true });
    expect(form().draft.genres).toEqual(['c:Épic', 'g:horror']);
    for (let i = 0; i < 30; i++) form().addGenre(`c:Number ${i}`);
    expect(form().draft.genres).toHaveLength(MAX_GENRES);
  });

  it('replace the stored ones when saving over a change, but only if they were touched', async () => {
    const repo = new Repository(await memoryLibrary());
    await repo.insertBook(makeBook(0, { id: null, genres: ['g:crime'] }));
    const edit = async () =>
      open({ kind: 'edit', snapshot: (await repo.getBookSnapshot(1))! }).form;
    const [plain, changed] = [await edit(), await edit()];
    await repo.updateBook((await repo.getBook(1))!.copyWith({ genres: ['g:mind'] }));

    plain().setTexts({ genre: 'x' });
    plain().setTexts({ genre: '' });
    plain().setTitle('Over it');
    expect((await plain().overwrite(repo, clock)).kind).toBe('saved');
    expect(await repo.getBook(1)).toMatchObject({ title: 'Over it', genres: ['g:mind'] });

    changed().removeGenre('g:crime');
    expect((await changed().overwrite(repo, clock)).kind).toBe('saved');
    expect((await repo.getBook(1))!.genres).toEqual([]);
  });
});

describe('two spellings of one genre, which two libraries together can give', () => {
  it('count once and go together', () => {
    const others = Array.from({ length: MAX_GENRES - 2 }, (_, i) => `c:${i}` as const);
    const book = makeBook(1, { genres: ['c:Epic', 'c:epic', ...others] });
    const { form } = open({ kind: 'edit', snapshot: { book, rev: 1 } });
    form().addGenre('c:Zines');
    expect(form().draft.genres).toContain('c:Zines');
    form().removeGenre('c:epic');
    expect([...form().draft.genres].sort()).toEqual([...others, 'c:Zines'].sort());
  });
});
