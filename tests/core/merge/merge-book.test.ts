// The merge rules for one book (plans/sync/merge.md).
import { genreKey, type BookGenre } from '../../../src/model/book-genre';
import { describe, expect, it } from 'vitest';
import { BookFormat } from '../../../src/core/constants/enums/book-format';
import { BookStatus } from '../../../src/core/constants/enums/book-status';
import { mergeBook, showVersion, withoutVersion } from '../../../src/core/helpers/merge/merge-book';
import { Book } from '../../../src/model/book';
import { DartDateTime } from '../../../src/model/dart-date-time';
import { book, day, isbn, progress, progressTexts, quote, readings, readingTexts } from './books';

/** The merge, which must change something, and nothing when it is done again. */
function merge(mine: Book, theirs: Book, base?: Book) {
  const result = mergeBook(mine, theirs, base);
  if (!result) throw new Error('Nothing changed');
  if (!base) expect(mergeBook(result.book, theirs)).toBeNull();
  // It survives the database.
  expect(Book.fromJSON({ ...result.book.toRow() }).toRow()).toEqual(result.book.toRow());
  return result;
}
const versionsOf = (b: Book) => b.versions.map(({ values }) => values);

describe('fields', () => {
  it('a book with the same content needs nothing, whatever the dates of change say', () => {
    const mine = book({ notes: 'a\nb', isbn: '978-0-306-40615-7', rating: null });
    const theirs = book({ notes: ' a\r\nb ', isbn: '0306406152', rating: 0, changed: 9 });
    expect(mergeBook(mine, theirs)).toBeNull();
  });

  it('fills what is missing, and never empties a field', () => {
    const mine = book({ id: 7, uuid: 'mine', notes: 'mine', pages: 0, changed: 1 });
    const theirs = book({ id: 9, uuid: 'theirs', publisher: 'Ace', pages: 412, changed: 5 });
    const { book: merged, gained, twoVersions } = merge(mine, theirs);
    expect(merged).toMatchObject({ id: 7, uuid: 'mine', notes: 'mine', publisher: 'Ace' });
    expect(merged.pages).toBe(412);
    expect(merged.dateModified.toIso8601String()).toBe(day(5).toIso8601String());
    expect(gained).toEqual(['pages', 'publisher']);
    expect(twoVersions).toEqual([]);
    expect(merged.versions).toEqual([]);
  });

  it('of two texts shows the later one and keeps the other', () => {
    const older = book({ notes: 'old', changed: 2 });
    const newer = book({ notes: 'new', changed: 3 });
    const here = merge(older, newer);
    expect(here.book.notes).toBe('new');
    expect(here.twoVersions).toEqual(['notes']);
    expect(here.book.versions).toEqual([
      { values: { notes: 'old' }, changed: day(2).toIso8601String() },
    ]);
    const there = merge(newer, older);
    expect(there.book.notes).toBe('new');
    expect(there.book.versions).toEqual([
      { values: { notes: 'old' }, changed: day(2).toIso8601String() },
    ]);
  });

  it('keeps the other status, rating and format too', () => {
    const mine = book({ status: BookStatus.read, rating: 40, bookFormat: BookFormat.ebook });
    const theirs = book({ status: BookStatus.forLater, rating: 30, changed: 2 });
    const { book: merged } = merge(mine, theirs);
    expect(merged).toMatchObject({ status: BookStatus.forLater, rating: 30 });
    expect(versionsOf(merged)).toEqual([{ status: 0 }, { rating: 40 }, { book_type: 'ebook' }]);
  });

  it('takes a series with its number', () => {
    const { book: filled } = merge(
      book({ series: 'Dune' }),
      book({ series: 'Dune', seriesNumber: 1 }),
    );
    expect([filled.series, filled.seriesNumber, filled.versions]).toEqual(['Dune', 1, []]);
    expect(
      mergeBook(book({ series: 'Dune', seriesNumber: 1 }), book({ series: 'Dune' })),
    ).toBeNull();
    const { book: other } = merge(
      book({ series: 'Dune', seriesNumber: 1 }),
      book({ series: 'Dune Chronicles', changed: 2 }),
    );
    expect([other.series, other.seriesNumber]).toEqual(['Dune Chronicles', null]);
    expect(versionsOf(other)).toEqual([{ bs_series: 'Dune', bs_series_number: 1 }]);
  });

  it('with equal dates the side that read further is the later one', () => {
    // Start, Finish and progress do not change date_modified.
    const before = book({ status: BookStatus.inProgress, readings: readings('1-') });
    const after = book({ status: BookStatus.read, readings: readings('1-5') });
    for (const [a, b] of [
      [before, after],
      [after, before],
    ] as const)
      expect(merge(a, b).book.status).toBe(BookStatus.read);
    const same = merge(book({ notes: 'mine' }), book({ notes: 'theirs' }));
    expect(same.book.notes).toBe('mine');
  });

  it('a book without a date is the older one, and its date is never taken', () => {
    const undated = book({
      notes: 'undated',
      dateAdded: DartDateTime.fromEpochMs(0),
      dateModified: DartDateTime.fromEpochMs(0),
    });
    const { book: merged } = merge(book({ notes: 'dated' }), undated);
    expect(merged.notes).toBe('dated');
    expect(merged.dateAdded.toIso8601String()).toBe(day(1).toIso8601String());
    expect(merged.versions).toEqual([{ values: { notes: 'undated' }, changed: '' }]);
  });

  it('keeps the earlier date added, joins favourites and leaves the trash alone', () => {
    const mine = book({ dateAdded: day(4), deleted: true });
    const { book: merged } = merge(mine, book({ dateAdded: day(2), favourite: true }));
    expect(merged.dateAdded.day).toBe(2);
    expect(merged).toMatchObject({ favourite: true, deleted: true });
    expect(mergeBook(book(), book({ deleted: true, changed: 9 }))).toBeNull();
  });

  it('keeps its own cover, and takes one when it has none', () => {
    const mine = book({ hasCover: true, blurHash: 'own' });
    expect(mergeBook(mine, book({ hasCover: true, blurHash: 'other', changed: 9 }))).toBeNull();
    const taken = merge(book(), book({ hasCover: true, blurHash: 'other' }));
    expect(taken).toMatchObject({ cover: true, gained: ['cover'] });
    expect(taken.book).toMatchObject({ hasCover: true, blurHash: 'other' });
  });
});

describe('other versions', () => {
  it('come over with the book, once, and not when they are what is shown', () => {
    const at = day(1).toIso8601String();
    const mine = book({ notes: 'A', versions: [{ values: { notes: 'B' }, changed: at }] });
    const theirs = book({
      notes: 'B',
      versions: [
        { values: { notes: 'A' }, changed: at },
        { values: { notes: 'C' }, changed: at },
      ],
    });
    const { book: merged } = merge(mine, theirs);
    expect(merged.notes).toBe('A');
    expect(versionsOf(merged)).toEqual([{ notes: 'B' }, { notes: 'C' }]);
  });

  it('a version that becomes the shown one is no other version any more', () => {
    const mine = book({ notes: 'A', versions: [{ values: { notes: 'B' }, changed: '' }] });
    const { book: merged } = merge(mine, book({ notes: 'B', changed: 9 }));
    expect([merged.notes, versionsOf(merged)]).toEqual(['B', [{ notes: 'A' }]]);
  });

  it('can be shown instead, and back, or deleted', () => {
    const { book: merged } = merge(
      book({ series: 'A', seriesNumber: 1, changed: 1 }),
      book({ series: 'B', changed: 2 }),
    );
    const swapped = showVersion(merged, merged.versions[0]!, day(9));
    expect([swapped.series, swapped.seriesNumber, swapped.dateModified.day]).toEqual(['A', 1, 9]);
    expect(versionsOf(swapped)).toEqual([{ bs_series: 'B', bs_series_number: null }]);
    const back = showVersion(swapped, swapped.versions[0]!, day(10));
    expect([back.series, back.seriesNumber]).toEqual(['B', null]);
    expect(withoutVersion(merged, merged.versions[0]!).versions).toEqual([]);
    // It is gone meanwhile.
    expect(showVersion(back, merged.versions[0]!, day(11)).series).toBe('A');
    expect(showVersion(book(), merged.versions[0]!, day(11)).series).toBeNull();
  });
});

describe('lists', () => {
  it('joins tags in their order', () => {
    const { book: merged, gained } = merge(
      book({ tags: 'sea|||||sand' }),
      book({ tags: 'space|||||sea' }),
    );
    expect(merged.tagList).toEqual(['sea', 'sand', 'space']);
    expect(gained).toEqual(['tags']);
  });

  it('a reading finished on one side only is one reading; another date is another reading', () => {
    expect(readingTexts(merge(book(), book({ readings: readings('1-5') })).book)).toEqual(['1-5']);
    const { book: merged } = merge(
      book({ readings: readings('10-', '1-5') }),
      book({ readings: readings('10-12', '1-', '1-6') }),
    );
    expect(readingTexts(merged)).toEqual(['10-12', '1-6', '1-5']);
  });

  it('joins quotes in the order they were added, one passage once', () => {
    const { book: merged } = merge(
      book({ quotes: [quote('Fear', null), quote('Spice', 3, '2026-01-05T10:00:00Z')] }),
      book({
        quotes: [quote('Water', 9, '2026-01-02T10:00:00Z'), quote(' Fear', 8), quote('Spice', 4)],
      }),
    );
    expect(merged.quotes.map(({ text, page }) => [text, page])).toEqual([
      ['Fear', 8],
      ['Spice', 4],
      ['Water', 9],
      ['Spice', 3],
    ]);
  });

  it('joins the progress of two devices without mixing up two readings', () => {
    const joined = (a: string[], b: string[]) =>
      progressTexts(
        merge(book({ progress: progress(...a) }), book({ progress: progress(...b) })).book,
      );
    expect(joined(['1:10', '2:20'], ['1:10', '2:20', '3:30'])).toEqual(['1:10', '2:20', '3:30']);
    expect(joined(['1:50', '5:end', '8:20'], ['1:50', '3:80'])).toEqual([
      '1:50',
      '3:80',
      '5:end',
      '8:20',
    ]);
    // What both have is there once, also among several notes of one day.
    expect(joined(['2:20', '2:10'], ['2:10', '2:end'])).toEqual(['2:20', '2:10', '2:end']);
    expect(joined(['1:50', '2:70%'], ['2:60', '4:end', '4:5'])).toEqual([
      '1:50',
      '2:70%',
      '2:60',
      '4:end',
      '4:5',
    ]);
  });
});

describe('with the version both came from', () => {
  const base = book({
    notes: 'base',
    publisher: 'Ace',
    tags: 'a|||||b',
    favourite: true,
    quotes: [quote('Q'), quote('R')],
    readings: readings('1-'),
    progress: progress('1:10', '2:20'),
  });
  const from = (changes: Partial<Book>) => base.copyWith({ dateModified: day(3), ...changes });

  it('a change on one side is taken without another version, also when it removes something', () => {
    const mine = from({ tags: 'a|||||b|||||c', notes: 'base' });
    const theirs = from({
      notes: 'changed',
      publisher: null,
      tags: 'b',
      favourite: false,
      deleted: true,
      quotes: [quote('R')],
      readings: readings('1-5'),
      progress: progress('2:20', '3:30'),
    });
    const { book: merged } = merge(mine, theirs, base);
    expect(merged).toMatchObject({ notes: 'changed', publisher: null, favourite: false });
    expect(merged.deleted).toBe(true);
    expect(merged.tagList).toEqual(['b', 'c']);
    expect(merged.quotes.map((q) => q.text)).toEqual(['R']);
    expect(readingTexts(merged)).toEqual(['1-5']);
    expect(progressTexts(merged)).toEqual(['2:20', '3:30']);
    expect(merged.versions).toEqual([]);
    // Seen from the other side there is only the tag to add.
    expect(merge(theirs, mine, base).gained).toEqual(['tags']);
  });

  it('joins genres one by one, two spellings as one, and takes away what a side took away', () => {
    const were = from({ genres: ['c:Epic', 'g:fantasy', 'g:horror'] });
    const mine = were.copyWith({ genres: ['c:Epic', 'g:fantasy', 'g:romance'] });
    const theirs = were.copyWith({ genres: ['c:epic', 'g:crime', 'g:horror'] });
    const both = ['c:Epic', 'g:crime', 'g:romance'];
    const one = merge(mine, theirs, were);
    expect(one.gained).toEqual(['bs_genres']);
    expect(merge(theirs, mine, were).book.genres).toEqual(one.book.genres);
    expect(one.book.genres.map(genreKey)).toEqual(
      both.map((genre) => genreKey(genre as BookGenre)),
    );
    // Without a common version nothing is dropped, and a second time changes nothing.
    const all = merge(mine, theirs).book;
    expect(all.genres).toHaveLength(5);
    expect(mergeBook(all, theirs)).toBeNull();
  });

  it('what this side removed does not come back', () => {
    const mine = from({ notes: null, tags: null, quotes: [], versions: [] });
    expect(mergeBook(mine, base, base)).toBeNull();
  });

  it('two changes of one text are two versions', () => {
    const { book: merged } = merge(
      from({ notes: 'one' }),
      from({ notes: 'two', dateModified: day(4) }),
      base,
    );
    expect([merged.notes, versionsOf(merged)]).toEqual(['two', [{ notes: 'one' }]]);
  });
});

describe('with the version both came from, whichever side is "mine"', () => {
  const content = (b: Book) => {
    const versions = b.versions.map((v) => JSON.stringify(v)).sort();
    return { ...b.toRow(), id: null, uuid: null, bs_versions: null, versions };
  };
  function both(a: Book, b: Book, base: Book): Book {
    const [here, there] = [mergeBook(a, b, base)?.book ?? a, mergeBook(b, a, base)?.book ?? b];
    expect(content(there)).toEqual(content(here));
    return here;
  }
  const base = book({
    notes: 'A',
    versions: [{ values: { notes: 'B' }, changed: day(1).toIso8601String() }],
  });

  it('a text that was chosen again is not lost to a later edit elsewhere', () => {
    const chosen = showVersion(base, base.versions[0]!, day(2));
    for (const changed of [day(1), day(3)]) {
      const merged = both(chosen, base.copyWith({ notes: 'C', dateModified: changed }), base);
      expect([merged.notes, ...versionsOf(merged).map((v) => v.notes)].sort()).toEqual([
        'A',
        'B',
        'C',
      ]);
    }
  });

  it('a version deleted on one side is gone, one that both have is there once', () => {
    const without = withoutVersion(base, base.versions[0]!).copyWith({ dateModified: day(2) });
    expect(both(without, base.copyWith({ rating: 30 }), base).versions).toEqual([]);
    const later = { values: { notes: 'N' }, changed: day(5).toIso8601String() };
    const earlier = { ...later, changed: day(4).toIso8601String() };
    const two = both(
      base.copyWith({ versions: [...base.versions, later] }),
      base.copyWith({ versions: [earlier, ...base.versions] }),
      base,
    );
    expect(two.versions).toHaveLength(2);
    expect(two.versions).toContainEqual(earlier);
  });

  it('two texts of the same moment: the same one is shown on both sides', () => {
    const merged = both(base.copyWith({ notes: 'x' }), base.copyWith({ notes: 'y' }), base);
    expect(versionsOf(merged)).toHaveLength(2);
  });

  it('a number added to a series, and a side that did nothing takes the exact text', () => {
    const series = book({ series: 'S' });
    const numbered = both(
      series.copyWith({ series: 'T', seriesNumber: 2 }),
      series.copyWith({ series: 'T' }),
      series,
    );
    expect([numbered.seriesNumber, numbered.versions]).toEqual([2, []]);
    expect(both(base, base.copyWith({ notes: 'A\n' }), base).notes).toBe('A\n');
    expect(both(base, base.copyWith({ dateModified: day(7) }), base).dateModified.day).toBe(7);
  });
});

it('finds nothing to do between an ISBN and its other spelling', () => {
  expect(mergeBook(book({ isbn: isbn(5) }), book({ isbn: ` ${isbn(5)}` }))).toBeNull();
});
