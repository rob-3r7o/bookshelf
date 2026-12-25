import { describe, expect, it } from 'vitest';
import {
  isIdeologue,
  bookKey,
  eroticAuthors,
  firstYear,
  learnRatings,
  learnWorth,
  nameAsShown,
  refusalOf,
  solve,
} from '../../../scripts/discover/more-books';
import { rated, work } from './works';

describe('works that are no books to suggest', () => {
  it.each([
    ['no author', work(1, 'Night Tide', '')],
    ['no author', work(1, 'Night Tide', 'Unknown')],
    ['no author', work(1, 'Tide tables', 'United States. Congress. Committee on Tides')],
    ['no author', work(1, 'Night Tide', 'Anon9780000000000')],
    ['not a book to read', work(1, '[Letters about the tide.]', 'Ann Lee')],
    ['propaganda', work(1, 'Collected Speeches', 'Adolf Hitler')],
    ['propaganda', work(1, 'Kampf um Berlin', 'Joseph Goebbels')],
    ['propaganda', work(1, 'Rassenkunde', 'Hans F. K. Günther')],
    ['not a book to read', work(1, '[Works', 'Ann Lee')],
    ['not a book to read', work(1, 'Obras completas', 'Ann Lee')],
    ['not a book to read', work(1, 'Lees Werke', 'Ann Lee')],
    ['not a book to read', work(1, 'Circulaire aux marins', 'Ann Lee')],
    ['several books', work(1, 'Three Complete Novels', 'Ann Lee')],
    ['several books', work(1, 'Tides Box Set', 'Ann Lee')],
    ['several books', work(1, 'Night Tide / Low Tide', 'Ann Lee')],
    ['about a book', work(1, 'Summary of Night Tide', 'Jon Reed')],
    ['not a book to read', work(1, 'Sailing Coloring Book', 'Ann Lee')],
    ['school book', work(1, 'Fluid Mechanics', 'Ann Lee', { subjects: ['Textbooks'], read: 1 })],
    ['school book', work(1, 'Biology, 5th edition', 'Ann Lee', { subjects: ['Biology'], read: 1 })],
    ['another language', work(1, 'Marea', 'Ann Lee', { languages: ['por'] })],
    ['another language', work(1, 'Прилив', 'Ann Lee')],
    ['erotica', work(1, 'Night Tide', 'Ann Lee', { subjects: ['Erotica', 'Fiction'] })],
    [
      'school book',
      work(1, 'The Language of Tides [Grade 7]', 'Ann Lee', { subjects: ['Stories'] }),
    ],
    ['school book', work(1, 'SAT Preparation', 'Ann Lee', { subjects: ['Tests'], read: 1 })],
    ['not a book to read', work(1, 'Lee’s Law Dictionary', 'Ann Lee', { subjects: [], read: 1 })],
    ['school book', work(1, 'Human Geology', 'Ann Lee', { subjects: [], readers: 50, read: 20 })],
    ['several books', work(1, 'Harbour Tales (series) 1-7', 'Ann Lee')],
    ['erotica', work(1, 'Night Tide', 'Ann Lee', { subjects: ['Smut', 'Dark Romance', 'Love'] })],
    ['erotica', work(1, 'BDSM Tales', 'Ann Lee')],
    ['not to be suggested', work(1, 'Mein Kampf', 'Ann Lee')],
    [
      'not to be suggested',
      work(1, 'Der Leviathan in der Staatslehre des Thomas Hobbes', 'Carl Schmitt'),
    ],
    ['not to be suggested', work(1, 'Industrial Society and Its Future', 'Ann Lee')],
    ['no cover', work(1, 'Night Tide', 'Ann Lee', { cover: 0 })],
  ])('%s', (reason, found) => expect(refusalOf(found)).toBe(reason));

  const many = (subject: string) => [
    subject,
    ...Array.from({ length: 20 }, (_, n) => `Topic ${n}`),
  ];
  it.each([
    work(1, 'The Creative Act', 'Ann Lee', { subjects: ['Art'], read: 1 }),
    work(1, 'The Making of a Harbour', 'Ann Lee'),
    work(1, 'The Atlas of Tides', 'Ann Lee', { subjects: ['Sea'], read: 1 }),
    work(1, 'The Sailor’s Dictionary', 'Ann Lee', { subjects: ['Humor'], readers: 200, read: 20 }),
    work(1, 'The Tide Encyclopaedia', 'Ann Lee', { subjects: ['Fiction'], read: 1 }),
    // A classic of the trade, read by many who are no students.
    work(1, 'Harbour Engineering, 2nd edition', 'Ann Lee', { readers: 200, read: 40 }),
    work(1, '1922', 'Ann Lee'),
    // Others with the surname of an ideologue, and books about them.
    work(1, 'Die Wand', 'Marlen Haushofer'),
    work(1, 'Nonviolent Communication', 'Marshall B. Rosenberg'),
    work(1, 'The Life of Joseph Goebbels', 'Ann Lee'),
    work(1, 'Lettere dal mare', 'Ann Lee'),
    // Single works are left out, not everything by their authors.
    work(1, 'Land und Meer', 'Carl Schmitt'),
    work(1, 'Leviathan', 'Ann Lee'),
    work(1, 'Life with Children Ages 2-7', 'Ann Lee'),
    // One reader's word among many.
    work(1, 'Night Tide', 'Ann Lee', { subjects: many('Erotica') }),
    work(1, 'Night Tide', 'Ann Lee', { subjects: many('Fiction, romance, erotica') }),
  ])('but $title is one', (found) => expect(refusalOf(found)).toBeNull());

  it('know an ideologue by the whole name, however it is written', () => {
    for (const name of ['Günther, Hans F. K.', 'Arthur, comte de Gobineau', 'JULIUS EVOLA'])
      expect(isIdeologue(name), name).toBe(true);
    for (const name of [
      'Alex Rosenberg',
      'Joel C. Rosenberg',
      'Walter Rudolf Hess',
      'John Gunther',
    ])
      expect(isIdeologue(name), name).toBe(false);
  });

  it('know who writes nothing but erotica', () => {
    const of = (id: number, author: string, subjects: string[]) =>
      work(id, `Book ${id}`, author, { subjects });
    const works = [
      of(1, 'Ann Lee', many('Smut')),
      of(2, 'Ann Lee', ['BDSM', ...many('Dubcon')]),
      of(5, 'Ann Lee', ['BDSM']),
      of(3, 'Jon Reed', many('Smut')),
      of(4, 'Jon Reed', many('Love')),
      of(6, 'Jon Reed', many('BDSM')),
      ...[7, 8, 9].map((id) => of(id, 'Anonymous', ['BDSM'])),
    ];
    expect([...eroticAuthors(works)]).toEqual([works[0]!.authors[0]!.key]);
  });

  it('are not novels with a school in them', () => {
    expect(refusalOf(work(1, 'The Exam', 'Ann Lee', { subjects: ['Fiction', 'Schools'] }))).toBe(
      null,
    );
    expect(refusalOf(work(1, 'Night Tide', 'Ann Lee', { languages: ['ita'] }))).toBeNull();
  });
});

describe('what a well-known book looks like', () => {
  const known = Array.from({ length: 40 }, (_, at) => ({
    work: work(at, `Known ${at}`, 'Ann Lee', { readers: 900 + at, editions: 60, ratings: 300 }),
    known: true,
  }));
  const others = Array.from({ length: 40 }, (_, at) => ({
    work: work(100 + at, `Other ${at}`, 'Jon Reed', { readers: 30 + at, editions: 2, ratings: 1 }),
    known: false,
  }));

  it('is learned from the rated ones', () => {
    const worth = learnWorth([...known, ...others], () => 0);
    const [good, poor] = [
      work(1, 'A', 'Clara Voss', { readers: 800, editions: 50, ratings: 200 }),
      work(2, 'B', 'Clara Voss', { readers: 25, editions: 1, ratings: 0 }),
    ].map(worth);
    expect(good).toBeGreaterThan(0.8);
    expect(poor).toBeLessThan(0.2);
  });

  it('says how many have read a new one; an old one had its chance', () => {
    const books = [900, 90, 9].flatMap((readers, at) =>
      Array.from({ length: 20 }, (_, i) => ({
        book: rated(i, 'Known', 'Ann Lee', { ratings: 10 ** (6 - at) }),
        work: work(i, 'Known', 'Ann Lee', { readers }),
      })),
    );
    const ratingsOf = learnRatings(books, 2026);
    const popular = work(1, 'New', 'Clara Voss', { readers: 900 });
    const quiet = work(2, 'New', 'Clara Voss', { readers: 12 });
    expect(ratingsOf({ work: popular, year: 2024 })).toBeGreaterThan(5);
    expect(ratingsOf({ work: quiet, year: 2024 })).toBeLessThan(4.6);
    expect(ratingsOf({ work: popular, year: 1990 })).toBeLessThan(4);
  });

  it('solves its equations', () => {
    const [x, y] = solve(
      [
        [4, 0],
        [2, 3],
      ],
      [10, 8],
    );
    expect(x).toBeCloseTo(1.75);
    expect(y).toBeCloseTo(1.5);
  });
});

describe('titles, names and years of libraries', () => {
  it.each([
    ['Holloway, Mira K.', 'Mira K. Holloway'],
    ['MIRA HOLLOWAY', 'Mira Holloway'],
    ['Mira Holloway Ph.D.', 'Mira Holloway'],
    ['Rumi (Jalāl ad-Dīn)', 'Rumi'],
    ['Mira K.', 'Mira K.'],
  ])('%s is shown as %s', (raw, name) => expect(nameAsShown(raw)).toBe(name));

  it('knows a book again under both spellings', () =>
    expect(bookKey('The Night Tide', 'Holloway, Mira')).toBe(
      bookKey('Night tide', 'Mira Holloway'),
    ));

  it('does not believe a date long before all others', () => {
    const of = (years: number[], ofAuthor: number[] = []) =>
      firstYear(work(1, 'A', 'B', { year: years[0]!, years }), 2026, ofAuthor);
    expect(of([1998, 1999, 2003])).toBe(1998);
    // "18.." is no year.
    expect(of([1800, 1850, 1854])).toBe(1850);
    expect(of([1800])).toBe(0);
    expect(of([2000, 2001])).toBe(2000);
    expect(of([1901, 1998, 1999, 2003])).toBe(1998);
    expect(of([1901, 1998], [1990, 1995, 2001])).toBe(1998);
    // Several wrong ones, and some among the author's other books as well.
    expect(
      of([1657, 1755, 1979, 1980], [1657, 1755, 1973, 1976, 1977, 1978, 1980, 1982, 1985]),
    ).toBe(1979);
    // A classic that was printed again and again.
    expect(of([1851, 1892, 1920, 1950, 1990])).toBe(1851);
    expect(of([12, 1998])).toBe(1998);
    expect(of([])).toBe(0);
  });
});
