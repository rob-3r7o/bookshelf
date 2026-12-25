// Other versions of a book the reader has: a graphic novel, an illustrated edition, a guide.
import { describe, expect, it } from 'vitest';
import { BookStatus } from '../../../src/core/constants/enums/book-status';
import type { ShelfId } from '../../../src/logic/discover/contract';
import type { Genre } from '../../../src/model/discover/genres';
import { catalogueOf, DATA_DAY, testCharts, type BookSpec } from '../../helpers/discover-data';
import {
  ALL,
  engineWith,
  ownBook,
  readerWith,
  STEADY,
  titles,
  works,
} from '../../helpers/discover-reader';

type Book = Omit<BookSpec, 'work'>;
/** The reader has the first book, and liked it. What is suggested of the others? */
function suggested(has: Book, ...others: Book[]): string[] {
  const books = [has, ...others].map((book, i) => ({ readers: 90 - i, ...book, work: i + 1 }));
  const author = [has.author].flat().join(', ');
  const engine = engineWith({
    catalogue: catalogueOf(books),
    reader: readerWith([ownBook(has.title, author, { rating: 50 })]),
    tuning: STEADY,
  });
  return titles(engine.shelf('foryou', ALL, 50).books);
}
const book = (title: string, author: string | string[], more: Partial<Book> = {}): Book => ({
  title,
  author,
  genres: ['fiction'],
  ...more,
});
const comic: Partial<Book> = { genres: ['comics' satisfies Genre] };
/** Readers of the first of `suggested` also liked it. */
const linked: Partial<Book> = { like: [[1, 20]] };

describe('another version of a book the reader has', () => {
  const HOBBIT = book('The Hobbit', 'J.R.R. Tolkien');
  it.each<[string, Book, Book]>([
    [
      'a graphic novel with the author of the book among its own',
      HOBBIT,
      book('The Hobbit: Graphic Novel', ['Chuck Dixon', 'J.R.R. Tolkien', 'Sean Deming'], comic),
    ],
    [
      'a graphic novel by somebody else that the same people read',
      book('Kindred Shores', 'Ada Bell'),
      book('Kindred Shores: A Graphic Novel', 'Ian Drew', { ...comic, ...linked }),
    ],
    [
      'a graphic novel whose long title can mean no other book',
      book('The Picture of Dorian Gray', 'Oscar Wilde'),
      book('The Picture of Dorian Gray: A Graphic Novel', 'Ian Edginton', comic),
    ],
    [
      'the first volume of one',
      book('A Game of Thrones', 'George R.R. Martin', { series: ['A Song of Ice and Fire', 1] }),
      book('A Game of Thrones: The Graphic Novel, Vol. 1', 'Daniel Abraham', linked),
    ],
    [
      'one that says so without a colon, or before the title',
      book('Les Misérables', 'Victor Hugo'),
      book('Manga Classics: Les Misérables', ['Stacy King', 'Victor Hugo'], comic),
    ],
    [
      'one with the name of the author before the title',
      book('The Vampire Lestat', 'Anne Rice'),
      book("Anne Rice's The Vampire Lestat: A Graphic Novel", 'Faye Perozich', linked),
    ],
    [
      'a comic with the name of the author before a short title',
      book('The Lottery', 'Shirley Jackson'),
      book('Shirley Jackson\'s "The Lottery"', 'Miles Hyman', { ...comic, ...linked }),
    ],
    [
      'a comic that has the title and the author of the book, and says no more',
      book('Storm Front', 'Jim Butcher', { series: ['The Dresden Files', 1] }),
      book(
        'The Dresden Files: Storm Front, Volume 1- The Gathering Storm',
        ['Jim Butcher', 'Mark Powers'],
        comic,
      ),
    ],
    [
      'an illustrated edition',
      HOBBIT,
      book('The Hobbit (Illustrated Edition)', ['J.R.R. Tolkien', 'Alan Lee']),
    ],
    ['an abridged one', HOBBIT, book('The Hobbit: Abridged', 'J.R.R. Tolkien')],
    [
      'a screenplay',
      book('Hamlet', 'William Shakespeare'),
      book('Hamlet: Screenplay, Introduction and Film Diary', [
        'Kenneth Branagh',
        'William Shakespeare',
      ]),
    ],
    [
      'the companion to the film',
      book('The Lion, the Witch, and the Wardrobe', 'C.S. Lewis'),
      book(
        'The Chronicles of Narnia - The Lion, the Witch, and the Wardrobe Official Illustrated Movie Companion',
        'Perry Moore',
      ),
    ],
    [
      'a guide to its series',
      book('Dark Lover', 'J.R. Ward', { series: ['Black Dagger Brotherhood', 1] }),
      book("The Black Dagger Brotherhood: An Insider's Guide", 'J.R. Ward'),
    ],
    [
      'a part of it',
      book('The Green Mile', 'Stephen King'),
      book('The Green Mile, Part 3: Coffey’s Hands', 'Stephen King'),
    ],
    [
      'the book together with another one',
      book('Animal Farm', 'George Orwell'),
      book('Animal Farm / 1984', 'George Orwell'),
    ],
  ])('is not suggested: %s', (_, has, version) => {
    const other = book('Something Else', 'Zoe Young');
    expect(suggested(has, version, other)).toEqual([other.title]);
    // It is suggested to those who do not have the book.
    expect(suggested(other, version)).toEqual([version.title]);
  });

  it.each<[string, Book, Book]>([
    [
      'the sequel that has the title in its own',
      book('Dune', 'Frank Herbert', { series: ['Dune Chronicles', 1] }),
      book('Dune Messiah', 'Frank Herbert'),
    ],
    [
      'one with the title after a colon',
      book('Dune', 'Frank Herbert'),
      book('Chapterhouse: Dune', 'Frank Herbert'),
    ],
    ['a longer title', book('Emma', 'Jane Austen'), book('Emma in the Night', 'Wendy Walker')],
    [
      'a manga that shares a short title only',
      book('Emma', 'Jane Austen'),
      book('Emma, Vol. 1', 'Kaoru Mori', comic),
    ],
    [
      'the next volume of a manga',
      book('Naruto, Vol. 1', 'Masashi Kishimoto', comic),
      book('Naruto, Vol. 2', 'Masashi Kishimoto', comic),
    ],
    [
      'a later volume of a comic that calls itself a graphic novel',
      book('Cat Kid Comic Club', 'Dav Pilkey', comic),
      book('Cat Kid Comic Club: Influencers: A Graphic Novel', 'Dav Pilkey', comic),
    ],
    [
      'a comic with the title of another book',
      book('A Death in the Family', 'James Agee', { genres: ['classics'] }),
      book('Batman: A Death in the Family', 'Jim Starlin', comic),
    ],
    [
      'a graphic novel with the title of another book',
      book('Sisters', 'Danielle Steel'),
      book('Sisters: A Graphic Novel', 'Raina Telgemeier', comic),
    ],
    [
      'the comics that a novel was made after',
      book('Rise of the Governor', 'Robert Kirkman', { also: ['The Walking Dead'] }),
      book('The Walking Dead, Vol. 1', 'Robert Kirkman', comic),
    ],
    [
      'the comics whose name such a novel has in another language',
      book('Rise of the Governor', 'Robert Kirkman', { titles: { it: 'The Walking Dead' } }),
      book('The Walking Dead, Vol. 1', 'Robert Kirkman', comic),
    ],
    [
      'the comics of a hero who has a novel too, though the same people read both',
      book('Batman', 'Marie Lu'),
      book('Batman: The Long Halloween', 'Jeph Loeb', { ...comic, ...linked }),
    ],
    [
      'a book with a subtitle after the same word',
      book('Wicked', 'Sara Shepard'),
      book('Wicked: The Life and Times of the Wicked Witch of the West', 'Gregory Maguire'),
    ],
    [
      'one that has "illustrated" or "guide" in its own title',
      book('Man', 'Kim Thuy'),
      book('The Illustrated Man', 'Ray Bradbury'),
    ],
    [
      'a guide that is none to a book',
      book('The Galaxy', 'Ann Able'),
      book("The Hitchhiker's Guide to the Galaxy", 'Douglas Adams'),
    ],
    [
      'a "companion" that is a person',
      book('Dark Prince', 'Christine Feehan', { series: ['Dark', 1] }),
      book('Dark Companion', 'Andre Norton'),
    ],
    [
      'the second part of a play whose first the reader has',
      book('Henry IV, Part One', 'William Shakespeare'),
      book('Henry IV, Part Two', 'William Shakespeare'),
    ],
    [
      'a title with a stroke in it',
      book('Sold', 'Patricia McCormick'),
      book('Magic Kingdom for Sale/Sold', 'Terry Brooks'),
    ],
  ])('is not: %s', (_, has, other) => {
    expect(suggested(has, other)).toEqual([other.title]);
  });

  it('is not the next volume of a series, and those come one after the other', () => {
    const volumes = ['The Fellowship of the Ring', 'The Two Towers', 'The Return of the King'].map(
      (title, i) => book(title, 'J.R.R. Tolkien', { series: ['The Lord of the Rings', i + 1] }),
    );
    const catalogue = catalogueOf(volumes.map((each, i) => ({ ...each, work: i + 1 })));
    const next = (read: number) =>
      titles(
        engineWith({
          catalogue,
          reader: readerWith(
            volumes.slice(0, read).map(({ title }) => ownBook(title, 'J.R.R. Tolkien')),
          ),
        }).shelf('series', ALL, 5).books,
      );
    expect(next(1)).toEqual(['The Two Towers']);
    expect(next(2)).toEqual(['The Return of the King']);
  });

  const CATALOGUE = catalogueOf([
    { ...HOBBIT, work: 1, readers: 90, titles: { it: 'Lo Hobbit' } },
    {
      ...book('The Hobbit: Graphic Novel', ['Chuck Dixon', 'J.R.R. Tolkien'], comic),
      work: 2,
      readers: 80,
      year: 2026,
      like: [[1, 30]],
    },
    { ...book('Another Hill', 'J.R.R. Tolkien'), work: 3, readers: 70, year: 2026 },
  ]);
  const charts = {
    ...testCharts('it'),
    books: [
      { id: '1', title: 'Graphic', author: 'A B', genre: 0, rank: 1, work: 2 },
      { id: '2', title: 'Hill', author: 'J.R.R. Tolkien', genre: 0, rank: 2, work: 3 },
      {
        id: '3',
        title: 'Lo Hobbit. Edizione illustrata',
        author: 'J.R.R. Tolkien',
        genre: 0,
        rank: 3,
        released: '2026-11-10',
      },
    ],
    charts: { all: [0, 1, 2] },
    climbing: [0, 1, 2],
  };
  const trending = { format: 1 as const, updated: DATA_DAY, works: [2, 3] };
  const engineFor = (...args: Parameters<typeof readerWith>) =>
    engineWith({ catalogue: CATALOGUE, charts, trending, reader: readerWith(...args) });
  const HAS = ownBook('The Hobbit', 'J.R.R. Tolkien', { rating: 50 });

  it.each<ShelfId>(['foryou', 'authors', 'new', 'climbing', 'trending', 'popular'])(
    'is not on the shelf "%s" either, nor when only the chart has it',
    (shelf) => {
      expect(titles(engineFor([HAS]).shelf(shelf, ALL, 9).books)).toEqual(['Another Hill']);
    },
  );
  it('is in the chart all the same, which has no holes', () => {
    expect(engineFor([HAS]).shelf('charts', ALL, 9).total).toBe(3);
  });
  it('is not under the books like it', () => {
    expect(works(engineFor([]).book('OL1W')!.similar)).toContain(2);
    expect(works(engineFor([HAS]).book('OL1W')!.similar)).not.toContain(2);
  });
  it('is not suggested of a book that was thrown away or refused', () => {
    const name = { title: 'The Hobbit', author: 'J.R.R. Tolkien' };
    for (const reader of [
      { trashed: [{ ...name, olid: null }] },
      { hidden: [{ ...name, key: 'OL1W' }] },
    ])
      expect(works(engineFor([], reader).shelf('popular', ALL, 9).books)).toEqual([3]);
  });

  it('is the next volume for somebody who reads the graphic novels', () => {
    const graphic = (number: number): BookSpec => ({
      ...book(
        `Twilight: The Graphic Novel, Vol. ${number}`,
        ['Stephenie Meyer', 'Young Kim'],
        comic,
      ),
      work: number + 1,
      series: ['Twilight: The Graphic Novel', number],
    });
    const catalogue = catalogueOf([
      { ...book('Twilight', 'Stephenie Meyer'), work: 1, series: ['Twilight', 1] },
      graphic(1),
      graphic(2),
    ]);
    const next = (...read: string[]) =>
      works(
        engineWith({
          catalogue,
          reader: readerWith(read.map((title) => ownBook(title, 'Stephenie Meyer'))),
        }).shelf('series', ALL, 5).books,
      );
    expect(next('Twilight', 'Twilight: The Graphic Novel, Vol. 1')).toEqual([3]);
    expect(next('Twilight')).toEqual([]);
  });

  it('has the whole text: who has it has the book, or both of two in one', () => {
    const catalogue = catalogueOf([
      { ...book('Animal Farm / 1984', 'George Orwell'), work: 1 },
      { ...book('Animal Farm', 'George Orwell'), work: 2 },
      { ...book('1984', 'George Orwell'), work: 3 },
      { ...HOBBIT, work: 4 },
      { ...book('The Hobbit: Illustrated Edition', 'J.R.R. Tolkien'), work: 5 },
      { ...book('Burmese Days', 'George Orwell'), work: 6 },
    ]);
    const reader = readerWith([
      ownBook('Animal Farm / 1984', 'George Orwell'),
      ownBook('The Hobbit: Illustrated Edition', 'J.R.R. Tolkien', {
        status: BookStatus.forLater,
      }),
    ]);
    const engine = engineWith({ catalogue, reader });
    expect(works(engine.shelf('foryou', ALL, 9).books)).toEqual([6]);
  });
});
