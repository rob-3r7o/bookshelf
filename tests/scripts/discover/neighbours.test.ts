import { describe, expect, it } from 'vitest';
import { alsoLiked, likesOf, strongest } from '../../../scripts/discover/also-liked';
import { addAlike, subjectFeatures, vectorsOf } from '../../../scripts/discover/content';
import type { Ratings } from '../../../scripts/discover/goodbooks';
import { genreMask } from '../../../src/model/discover/genres';
import {
  isVague,
  likedOf,
  neighboursOf,
  type Neighbour,
} from '../../../scripts/discover/neighbours';

/** Each reader gives these books five stars. */
function ratingsOf(readers: readonly (readonly number[])[], stars = 5): Ratings {
  const pairs = readers.flatMap((books, reader) => books.map((book) => [reader + 1, book]));
  return {
    reader: Int32Array.from(pairs, ([reader]) => reader!),
    book: Int32Array.from(pairs, ([, book]) => book!),
    stars: new Uint8Array(pairs.length).fill(stars),
  };
}
const times = <T>(count: number, value: T): T[] => Array.from({ length: count }, () => value);
const same = (book: number) => book;

describe('what readers also like', () => {
  // 0, 1 and 2 are read together; everybody has read 3.
  const readers = [...times(80, [0, 1, 3]), ...times(40, [0, 2, 3]), ...times(300, [3, 4])];

  it('is what they like more than others do, not what everybody has read', () => {
    const scores = new Float64Array(5);
    alsoLiked(likesOf(ratingsOf(readers), 5, same), 0, scores);
    expect(strongest(scores, 5)).toEqual([1, 2, 3]);
    expect(scores[0]).toBe(0);
    expect(scores[4]).toBe(0);
  });

  it('counts only good ratings, of books that the catalogue has, and of readers who take part', () => {
    expect([...likesOf(ratingsOf(readers, 3), 5, same).count]).toEqual([0, 0, 0, 0, 0]);
    // Two entries of the ratings for one book.
    const joined = likesOf(ratingsOf([[0], [1], [1]]), 2, (book) => (book === 1 ? 0 : book));
    expect([...joined.count]).toEqual([3, 0]);
    const fewer = likesOf(
      ratingsOf(readers),
      5,
      (book) => (book === 4 ? -1 : book),
      (reader) => reader <= 80,
    );
    expect([...fewer.count]).toEqual([40, 0, 40, 340, 0]);
  });
});

describe('what is said about books', () => {
  it('makes them alike by what few others have', () => {
    const vectors = vectorsOf(
      [
        [
          ['sailing', 1],
          ['fiction', 1],
        ],
        [
          ['sailing', 1],
          ['fiction', 1],
        ],
        [
          ['cooking', 1],
          ['fiction', 1],
        ],
        [
          ['cooking', 1],
          ['alone', 5],
        ],
        [],
      ],
      { least: 2, mostShare: 0.8 },
    );
    const into = new Float64Array(5);
    addAlike(vectors, 0, 0.5, into);
    expect(into[1]).toBeCloseTo(0.5);
    expect(into[2]).toBeGreaterThan(0);
    expect(into[2]).toBeLessThan(0.1);
    expect([into[3], into[4]]).toEqual([0, 0]);
  });

  it('is not how it is printed or what it has won', () => {
    const names = subjectFeatures(
      ['Sailing', 'sailing', 'Large type books', 'nyt:hardcover=2020-01-01', 'Fiction'],
      'Ann Lee',
      ['fiction'],
    ).map(([name]) => name);
    expect(names).toEqual(['sailing', 'author ann lee', 'genre fiction']);
  });
});

describe('the lists of similar books', () => {
  const book = (
    title: string,
    author: string,
    series: [string, number] | null = null,
  ): Neighbour => ({
    title,
    author,
    readers: 1,
    series: series && { key: series[0], name: series[0], number: series[1] },
  });
  /** Lists by title, from groups of readers. */
  function lists(
    books: Neighbour[],
    readers: number[][],
    subjects: string[][] = books.map(() => []),
    options = {},
  ) {
    const nothing = vectorsOf(books.map(() => []));
    const links = neighboursOf(
      books,
      likedOf(likesOf(ratingsOf(readers), books.length, same)),
      nothing,
      vectorsOf(
        subjects.map((names) => names.map((name): [string, number] => [name, 1])),
        { least: 2, mostShare: 0.9 },
      ),
      options,
    );
    return links.map((list) => list.map(([at]) => books[at]!.title));
  }

  it('have the first volume of another series, and the next one of the same', () => {
    const books = [
      book('Night', 'Ann Lee', ['Tides', 1]),
      book('Low', 'Ann Lee', ['Tides', 2]),
      book('High', 'Ann Lee', ['Tides', 3]),
      book('Spring', 'Ann Lee', ['Tides', 4]),
      book('Alone', 'Jon Reed'),
    ];
    const [night, , high, , alone] = lists(books, times(50, [0, 1, 2, 3, 4]));
    expect(night!.sort()).toEqual(['Alone', 'Low']);
    expect(high!.sort()).toEqual(['Alone', 'Spring']);
    expect(alone).toEqual(['Night']);
  });

  it('have what readers liked before new books that only seem to be alike', () => {
    const books = [
      book('Alone', 'Jon Reed'),
      book('Close', 'Ann Lee'),
      book('Far', 'Clara Voss'),
      book('New', 'Paul Rey'),
      book('His New One', 'Jon Reed'),
      ...[1, 2, 3, 4].map((n) => book(`Twin ${n}`, `Tom Baker ${n}`)),
    ];
    // Its readers like two books a little, and there are books with much closer ones.
    const readers = [
      ...times(80, [0, 1, 2]),
      ...times(600, [1]),
      ...times(900, [2]),
      ...times(300, [5, 6]),
      ...times(300, [7, 8]),
    ];
    const said = ['sea', 'fog', 'ships', 'salt'];
    const about = [said, ...times(2, ['bread']), said, said, ...times(4, ['bread'])];
    const [alone] = lists(books, readers, about);
    expect(alone).toEqual(['Close', 'His New One', 'Far', 'New']);
  });

  it('name the volume of a series that people begin with', () => {
    const books = [
      book('Alone', 'Jon Reed'),
      book('First', 'Ann Lee', ['Tides', 1]),
      { ...book('Famous', 'Ann Lee', ['Tides', 2]), readers: 9 },
      book('Third', 'Ann Lee', ['Tides', 3]),
      { ...book('Fourth', 'Clara Voss', ['Winds', 4]), readers: 9 },
      book('Fifth', 'Clara Voss', ['Winds', 5]),
    ];
    // The strongest link is the famous one, more read than the first.
    const readers = [...times(50, [0, 2]), ...times(30, [0, 5])];
    expect(lists(books, readers)[0]).toEqual(['Famous', 'Fourth']);
    // A later volume that is less read stands for the first.
    expect(lists(books, times(50, [0, 3]))[0]).toEqual(['First']);
  });

  it('keep series of the same name apart', () => {
    const books = [
      { ...book('Night', 'Ann Lee', ['Legacy', 1]) },
      { ...book('Oak', 'Jon Reed'), series: { key: 'other', name: 'Legacy', number: 2 } },
      { ...book('Ash', 'Jon Reed'), series: { key: 'other', name: 'Legacy', number: 1 } },
    ];
    expect(lists(books, times(50, [0, 1]))[0]).toEqual(['Ash']);
  });

  it('do not name the volumes of a book that has them all in one', () => {
    const books = [
      book('Tides', 'Ann Lee'),
      book('Night', 'Ann Lee', ['Tides', 1]),
      book('Alone', 'Jon Reed'),
    ];
    const [tides, night] = lists(books, times(50, [0, 1, 2]));
    expect(tides).toEqual(['Alone']);
    expect(night).toEqual(['Alone']);
  });

  it('know when too little is said of a book: "Fiction" and an author are as good as nothing', () => {
    const [fiction, crime] = [genreMask(['fiction']), genreMask(['fiction', 'crime'])];
    expect(isVague(0, 1, false)).toBe(true);
    expect(isVague(0, 9, true)).toBe(true);
    expect(isVague(0, 9, false)).toBe(false);
    expect(isVague(fiction, 3, false)).toBe(true);
    expect(isVague(fiction, 4, true)).toBe(false);
    expect(isVague(crime, 3, true)).toBe(false);
  });

  it('have only the author where nothing else is known of a book', () => {
    const subjects = [['sea'], ['sea'], ['sea'], ['sea'], ['land']];
    const books = [
      book('Night', 'Ann Lee'),
      book('Low', 'Jon Reed'),
      { ...book('Meer', 'Ann Lee'), vague: true },
      book('Dawn', 'Ann Lee'),
      book('Field', 'Tom Baker'),
    ];
    const readers = times(50, [0, 1]);
    const [night, low, meer, dawn] = lists(books, readers, subjects);
    expect(meer!.sort()).toEqual(['Dawn', 'Night']);
    expect(dawn).toContain('Low');
    expect(low).not.toContain('Meer');
    expect(night).toContain('Low');
  });

  it('do not consist of one author', () => {
    const books = [
      ...['A', 'B', 'C', 'D', 'E', 'F'].map((title) => book(title, 'Ann Lee')),
      book('G', 'Jon Reed'),
    ];
    const [first] = lists(books, [...times(50, [0, 1, 2, 3, 4, 5]), ...times(20, [0, 6])]);
    expect(first).toHaveLength(4);
    expect(first).toContain('G');
  });

  it('give a new book what readers of similar ones like, and name it there', () => {
    const books = [
      book('Sail', 'Ann Lee'),
      book('Rope', 'Jon Reed'),
      book('Stew', 'Edwin Marsh'),
      book('Soup', 'Clara Voss'),
      book('New Sail', 'Paul Rey'),
    ];
    const sailing = ['sailing', 'sea', 'boats', 'wind'];
    const subjects = [sailing, ['knots'], ['cooking'], ['cooking'], sailing];
    const readers = [...times(50, [0, 1]), ...times(50, [2, 3])];
    const all = lists(books, readers, subjects);
    // Nothing says that ropes are like sails, but its readers do.
    expect(all[4]!.slice(0, 2).sort()).toEqual(['Rope', 'Sail']);
    expect(all[0]).toContain('New Sail');
    expect(all[2]).not.toContain('New Sail');
    expect(lists(books, readers, subjects, { newInKnown: 0 })[0]).not.toContain('New Sail');
    // Too little is known about it to tell those who like sails.
    const vague = subjects.map((names) => names.slice(0, 1));
    expect(lists(books, readers, vague)[0]).not.toContain('New Sail');
  });

  it('are measured with one scale: a weak link stays weak where it is the best', () => {
    const books = 'ABCDEFGHIJKL'.split('').map((title) => book(title, `Writer ${title}`));
    const readers = [
      ...times(60, [0, 1]),
      ...times(60, [2, 3]),
      ...times(60, [4, 5]),
      ...times(60, [6, 7]),
      ...times(60, [8, 9]),
      ...times(3, [10, 11]),
      ...times(60, [10]),
      ...times(60, [11]),
    ];
    const liked = likedOf(likesOf(ratingsOf(readers), books.length, same));
    const nothing = vectorsOf(books.map(() => []));
    const links = neighboursOf(books, liked, nothing, nothing);
    expect(links[0]![0]![1]).toBeCloseTo(1);
    expect(links[10]![0]![1]).toBeLessThan(0.1);
  });
});
