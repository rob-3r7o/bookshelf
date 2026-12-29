// Which book is which (plans/sync/merge.md).
import { describe, expect, it } from 'vitest';
import { BookFormat } from '../../../src/core/constants/enums/book-format';
import { runAtOnce } from '../../../src/core/helpers/in-slices';
import { answer, answerAll, matchBooks } from '../../../src/core/helpers/merge/match-books';
import type { Book } from '../../../src/model/book';
import { book, day, isbn, uuid } from './books';

const match = (library: Book[], backup: Book[]) => runAtOnce(matchBooks(library, backup));
/** The place in `library` of each backup book's match, null for a new one, `?` for a question. */
const places = (library: Book[], backup: Book[]) => {
  const { sure } = match(library, backup);
  return backup.map((b) => {
    if (!sure.has(b)) return '?';
    const mine = sure.get(b);
    return mine ? library.indexOf(mine) : null;
  });
};

describe('sure matches', () => {
  it('by uuid, in any case, whatever else is different', () => {
    const library = [book({ uuid: uuid(1), title: 'A' }), book({ uuid: uuid(2), title: 'B' })];
    const backup = [
      book({ uuid: uuid(2).toUpperCase(), title: 'A' }),
      book({ uuid: uuid(3), title: 'C' }),
    ];
    expect(places(library, backup)).toEqual([1, null]);
  });

  it('by an ISBN that each side has once, in any spelling', () => {
    const library = [book({ isbn: '9780306406157', title: 'Old title' })];
    expect(places(library, [book({ isbn: '0-306-40615-2', title: 'New' })])).toEqual([0]);
  });

  it('that one is not given away to a book that says less', () => {
    // Two editions here; there one of them, corrected, and an entry with nothing but the names.
    const library = [book({ isbn: isbn(1) }), book({ isbn: isbn(2) })];
    const sparse = book();
    const corrected = book({ isbn: isbn(1), title: 'Dune, corrected' });
    expect(places(library, [sparse, corrected])).toEqual([1, 0]);
    expect(places(library, [corrected, sparse])).toEqual([0, 1]);
  });

  it('an ISBN that another book has as its other version is not the only one', () => {
    const versions = [{ values: { isbn: isbn(1) }, changed: day(1).toIso8601String() }];
    const merged = book({ isbn: isbn(2), versions });
    const library = [book({ isbn: isbn(1), title: 'Emma' }), merged];
    // It was merged into the second one before.
    expect(places(library, [book({ isbn: isbn(1) })])).toEqual([1]);
  });

  it('by the ISBN and title that were corrected here since', () => {
    const changed = day(1).toIso8601String();
    const corrected = book({
      isbn: isbn(2),
      title: 'Dune, corrected',
      versions: [
        { values: { isbn: isbn(1) }, changed },
        { values: { title: 'Dune' }, changed },
      ],
    });
    expect(places([corrected], [book({ isbn: isbn(1) })])).toEqual([0]);
    // The other way round: corrected there.
    expect(places([book({ isbn: isbn(1) })], [corrected])).toEqual([0]);
    // The one that shows it goes first.
    const other = book({ isbn: isbn(2), title: 'Dune, corrected' });
    expect(places([corrected], [book({ isbn: isbn(1) }), other])).toEqual([null, 0]);
  });

  it('two ISBNs that say two different books: asked', () => {
    const versions = [{ values: { isbn: isbn(2) }, changed: '' }];
    const library = [
      book({ isbn: isbn(3), versions: [{ values: { isbn: isbn(1) }, changed: '' }], title: 'A' }),
      book({ isbn: isbn(2), title: 'B' }),
    ];
    expect(places(library, [book({ isbn: isbn(1), versions, title: 'C' })])).toEqual(['?']);
  });

  it('an old ISBN does not decide when copies of the edition shown are there', () => {
    const library = [book({ isbn: isbn(1) }), book({ isbn: isbn(2) }), book({ isbn: isbn(2) })];
    const versions = [{ values: { isbn: isbn(1) }, changed: '' }];
    const other = book({ isbn: isbn(2), versions, notes: 'of the second edition' });
    const { questions, suggested } = match(library, [other]);
    expect(questions[0]!.candidates).toHaveLength(3);
    expect(suggested.get(other)).not.toBe(library[0]);
  });

  it('a book the library has in full is never asked about', () => {
    const library = [book({ notes: 'more', tags: 'a' })];
    expect(places(library, [book({ tags: 'a' })])).toEqual([0]);
    // Not even without an author, which is no reason to ask either.
    expect(places([book({ author: '' })], [book({ author: '' })])).toEqual([0]);
    expect(places([book({ author: '' })], [book({ author: '', notes: 'x' })])).toEqual([null]);
  });

  it('finds as many of those as there are, whatever their order', () => {
    // The first fits both; the second only the first of the library.
    const library = [book({ tags: 'a|||||b' }), book({ tags: 'a' })];
    const backup = [book({ tags: 'a' }), book({ tags: 'b' })];
    expect(places(library, backup)).toEqual([1, 0]);
  });
});

describe('questions', () => {
  it('title and author alone are asked, with "same" suggested', () => {
    const library = [book({ title: 'Il Gattopardo', author: 'Tomasi  di Lampedusa' })];
    const backup = [book({ title: 'il gattopardo', author: 'Tomasi di Lampedusa', notes: 'x' })];
    const { questions, suggested } = match(library, backup);
    expect(questions).toEqual([{ book: backup[0], candidates: library }]);
    expect(suggested.get(backup[0]!)).toBe(library[0]);
  });

  it('another ISBN is another edition: asked, with "separate" suggested', () => {
    const backup = [book({ isbn: isbn(1) })];
    const { questions, suggested } = match([book({ isbn: isbn(2) })], backup);
    expect(questions).toHaveLength(1);
    expect(suggested.get(backup[0]!)).toBeNull();
  });

  it('two copies with one ISBN are asked about, each suggested once', () => {
    const paper = book({ isbn: isbn(1), notes: 'paper' });
    const ebook = book({ isbn: isbn(1), notes: 'ebook', bookFormat: BookFormat.ebook });
    const backup = [
      book({ isbn: isbn(1), bookFormat: BookFormat.ebook, tags: 'x' }),
      book({ isbn: isbn(1), tags: 'y' }),
      book({ isbn: isbn(1), tags: 'z', dateAdded: day(20) }),
    ];
    const { sure, questions, suggested } = match([paper, ebook], backup);
    expect(sure.size).toBe(0);
    expect(questions[0]!.candidates).toEqual([ebook, paper]);
    expect(backup.map((b) => suggested.get(b))).toEqual([ebook, paper, null]);
  });

  it('a copy whose twin was found by the uuid is suggested as separate', () => {
    const library = [
      book({ uuid: uuid(1), isbn: isbn(1) }),
      book({ uuid: uuid(2), isbn: isbn(1), notes: 'second copy here' }),
    ];
    const third = book({ uuid: uuid(3), isbn: isbn(1), notes: 'second copy there' });
    const { questions, suggested } = match(library, [
      book({ uuid: uuid(1), isbn: isbn(1) }),
      third,
    ]);
    expect(questions).toEqual([{ book: third, candidates: [library[1]] }]);
    expect(suggested.get(third)).toBeNull();
  });
});

describe('answers', () => {
  const library = [book({ notes: 'one' }), book({ notes: 'two' })];
  const backup = [book({ tags: 'x' }), book({ tags: 'y' }), book({ tags: 'z' })];
  const matches = match(library, backup);

  it('one for all: the same as far as there are books, or all separate', () => {
    const same = answerAll(matches, 'same');
    expect(new Set(same.values())).toEqual(new Set([...library, null]));
    expect([...answerAll(matches, 'separate').values()]).toEqual([null, null, null]);
  });

  it('a book of the library is the same as one book only', () => {
    const start = answerAll(matches, 'separate');
    const first = answer(start, backup[0]!, library[1]!);
    expect(first.freed).toBeNull();
    const second = answer(first.answers, backup[1]!, library[1]!);
    expect(second.freed).toBe(backup[0]);
    expect(backup.map((b) => second.answers.get(b))).toEqual([null, library[1], null]);
  });
});
