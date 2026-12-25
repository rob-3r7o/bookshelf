import { describe, expect, it } from 'vitest';
import { authorsOf, finderOf } from '../../../src/model/discover/finder';
import { catalogueOf, testCatalogue } from '../../helpers/discover-data';

const catalogue = testCatalogue();
const finder = finderOf(catalogue);
const titleAt = (at: number) => (at < 0 ? null : catalogue.title[at]);

describe('finder', () => {
  it('knows the works', () => {
    expect(titleAt(finder.byWork(11))).toBe('Murder at Pier Nine');
    expect(finder.byWork(77777)).toBe(-1);
  });

  it('finds every book by its own title and author', () => {
    catalogue.title.forEach((title, at) =>
      expect(finder.byName(title, authorsOf(catalogue, at)), title).toBe(at),
    );
  });

  it.each([
    ['the salt crown', 'Holloway, Mira', 'The Salt Crown'],
    ['La corona di sale', 'Mira Holloway', 'The Salt Crown'],
    ['Die Salzkrone: Roman', 'M. Holloway', 'The Salt Crown'],
    ['The Pier Nine Mystery', 'Clara Voss', 'Murder at Pier Nine'],
    ['Inspector Lund: The Silent Ferry', 'Clara Voss', 'The Silent Ferry'],
    ["Everyone's Summer", 'Ada Bellamy', 'Everyone’s Summer'],
    ['The Ninth Witness', 'Paul Rey & Nadia Brandt', 'The Ninth Witness'],
  ])('finds %s by %s', (title, author, found) =>
    expect(titleAt(finder.byName(title, author))).toBe(found),
  );

  it.each([
    ['The Salt Crown', 'Edwin Marsh'],
    ['The Salt Crown', ''],
    ['', 'Mira Holloway'],
    ['A Novel', 'Mira Holloway'],
  ])('does not find %j by %j', (title, author) => expect(finder.byName(title, author)).toBe(-1));

  it('takes the most read of several, and a whole title before a part of one', () => {
    const books = catalogueOf([
      { work: 1, title: 'Tides: The Early Stories', author: 'Ann Lee', readers: 90 },
      { work: 2, title: 'Tides', author: 'Ann Lee', readers: 50 },
      { work: 3, title: 'Tides', author: 'Ann Lee', readers: 60 },
    ]);
    expect(books.work[finderOf(books).byName('Tides', 'Ann Lee')]).toBe(3);
  });

  it('takes what follows the name of a series for a title too', () => {
    const books = catalogueOf([
      {
        work: 1,
        title: 'Low Tide',
        author: 'Ann Lee',
        readers: 90,
        also: ['Maree: la barca'],
        series: ['Tides', 1],
      },
      {
        work: 2,
        title: 'High Tide',
        author: 'Ann Lee',
        readers: 80,
        also: ['Maree: il porto'],
        series: ['Tides', 2],
      },
      {
        work: 3,
        title: 'Oak',
        author: 'Ann Lee',
        readers: 70,
        also: ['Maree: la quercia'],
        series: ['Tides', 3],
      },
      { work: 4, title: 'La quercia', author: 'Ann Lee', readers: 60 },
      { work: 5, title: 'Ash', author: 'Ann Lee', readers: 50, also: ['Alberi: il frassino'] },
    ]);
    const find = (title: string) => books.work[finderOf(books).byName(title, 'Ann Lee')];
    expect(find('Il porto')).toBe(2);
    expect(find('Le maree - 2. Il porto')).toBe(2);
    expect(find('La quercia')).toBe(4);
    // Nothing says that "Alberi" is more than a part of this one title.
    expect(find('Il frassino')).toBeUndefined();
  });

  describe('with what follows the name of a series', () => {
    /** Books of one author, the most read first, each with its title in another language. */
    const finds = (author: string, books: [title: string, translated: string][]) => {
      const catalogue = catalogueOf(
        books.map(([title, translated], i) => ({
          work: i + 1,
          title,
          author,
          readers: 90 - i,
          also: [translated],
        })),
      );
      const finder = finderOf(catalogue);
      return (title: string) => catalogue.title[finder.byName(title, author)] ?? null;
    };

    it('finds a book by that alone, and behind the name of its series', () => {
      const find = finds('Suzanne Collins', [
        ['The Hunger Games', 'Die Tribute von Panem – Tödliche Spiele'],
        ['Catching Fire', 'Die Tribute von Panem – Gefährliche Liebe'],
      ]);
      expect(find('Tödliche Spiele')).toBe('The Hunger Games');
      expect(find('Die Tribute von Panem: Tödliche Spiele')).toBe('The Hunger Games');
      expect(find('Die Tribute von Panem 2. Gefährliche Liebe')).toBe('Catching Fire');
    });

    it('finds none behind another name', () => {
      const vampires = finds('L.J. Smith', [
        ['The Awakening', 'Il diario del vampiro - Il risveglio'],
        ['The Struggle', 'Il diario del vampiro - La lotta'],
      ]);
      expect(vampires('Il diario del vampiro. Il risveglio')).toBe('The Awakening');
      expect(vampires('La setta dei vampiri. Il risveglio')).toBeNull();

      const hunters = finds('Cassandra Clare', [
        ['City of Bones', 'Shadowhunters - Città di ossa'],
        ['Clockwork Angel', 'Shadowhunters - Le origini'],
        ['Clockwork Princess', 'Shadowhunters - Le origini. La principessa'],
      ]);
      expect(hunters('Shadowhunters. Le origini. La principessa')).toBe('Clockwork Princess');
      expect(hunters('Le origini. La principessa')).not.toBe('Clockwork Angel');
    });

    it('finds none by the number of a part', () => {
      const find = finds('William Shakespeare', [
        ['Henry VI, Part 2', 'Enrique VI - Segunda Parte'],
        ['Henry VI, Part 3', 'Enrique VI - Tercera Parte'],
      ]);
      expect(find('Enrique VI: Segunda parte')).toBe('Henry VI, Part 2');
      expect(find('El rey Enrique IV - Segunda parte')).toBeNull();
      expect(find('Segunda parte')).toBeNull();
    });
  });

  it('takes an own title before a name of another book', () => {
    const books = catalogueOf([
      { work: 1, title: 'Night Tide', author: 'Ann Lee', readers: 90, also: ['Low Water'] },
      { work: 2, title: 'Low Water', author: 'Ann Lee', readers: 50 },
    ]);
    expect(books.work[finderOf(books).byName('Low Water', 'Ann Lee')]).toBe(2);
  });
});

describe('finder: two names of one author', () => {
  const [king, bachman] = ['Stephen King', 'Richard Bachman'];
  /** `pen`: pairs of names, a pen name and the main one; missing ones are added to the authors. */
  const withPens = (specs: Parameters<typeof catalogueOf>[0], ...pairs: [string, string][]) => {
    const books = catalogueOf(specs);
    const placeOf = (name: string) =>
      books.authors.includes(name) ? books.authors.indexOf(name) : books.authors.push(name) - 1;
    books.pen = pairs.map(([pen, main]) => [placeOf(pen), placeOf(main)]);
    return books;
  };
  const books = withPens(
    [
      { work: 1, title: 'The Institute', author: king, readers: 90 },
      { work: 2, title: 'Thinner', author: bachman, readers: 80 },
      { work: 3, title: 'Naked in Death', author: 'J.D. Robb', readers: 70 },
      { work: 4, title: 'The Wave', author: 'Morton Rhue', readers: 60 },
      { work: 5, title: 'Thinner', author: 'Ann Lee', readers: 50 },
    ],
    [bachman, king],
    ['J.D. Robb', 'Nora Roberts'],
    ['Morton Rhue', 'Todd Strasser'],
  );
  const find = finderOf(books);

  it.each([
    ['The Institute', bachman, 1],
    ['The Institute', king, 1],
    ['Thinner', king, 2],
    ['Thinner', bachman, 2],
    ['Naked in Death', 'Nora Roberts', 3],
    ['Naked in Death', 'Robb, J. D.', 3],
    // The main name is that of no book here.
    ['The Wave', 'Todd Strasser', 4],
    ['Thinner', 'Ann Lee', 5],
  ])('finds %s by %s', (title, author, work) =>
    expect(books.work[find.byName(title, author)]).toBe(work),
  );

  it('does not lead to other people', () => {
    expect(find.byName('The Institute', 'Nora Roberts')).toBe(-1);
    expect(find.byName('The Institute', 'Ann Lee')).toBe(-1);
  });

  it('finds none of two books that have one title, each under another name', () => {
    const two = withPens(
      [
        { work: 1, title: 'Rage', author: king, readers: 90 },
        { work: 2, title: 'Rage', author: bachman, readers: 80 },
        { work: 3, title: 'Night Shift', author: king, readers: 70 },
        { work: 4, title: 'Night', author: bachman, readers: 60 },
      ],
      [bachman, king],
    );
    const finder = finderOf(two);
    expect(finder.byName('Rage', king)).toBe(-1);
    expect(finder.byName('Rage', bachman)).toBe(-1);
    // Similar titles do not disturb each other.
    expect(two.work[finder.byName('Night Shift', king)]).toBe(3);
    expect(two.work[finder.byName('Night', king)]).toBe(4);
  });
});

/** Titles as shops and libraries write them: with the series, the volume, and what sells. */
describe('finder: series, volumes and notes', () => {
  const herbert = 'Frank Herbert';
  const collins = 'Suzanne Collins';
  const books = catalogueOf([
    {
      work: 1,
      title: 'The Hunger Games',
      author: collins,
      readers: 99,
      series: ['The Hunger Games', 1],
      titles: { it: 'Hunger Games', es: 'Los juegos del hambre' },
      also: ['Die Tribute von Panem – Tödliche Spiele'],
    },
    {
      work: 2,
      title: 'Catching Fire',
      author: collins,
      readers: 95,
      series: ['The Hunger Games', 2],
      titles: { es: 'En llamas', it: 'La ragazza di fuoco' },
      also: ['Die Tribute von Panem – Gefährliche Liebe'],
    },
    {
      work: 3,
      title: 'Dune',
      author: herbert,
      readers: 90,
      series: ['Dune', 1],
      titles: { de: 'Der Wüstenplanet' },
    },
    { work: 4, title: 'Dune Messiah', author: herbert, readers: 70, series: ['Dune', 2] },
    { work: 5, title: 'Children of Dune', author: herbert, readers: 60, series: ['Dune', 3] },
    {
      work: 6,
      title: 'House Harkonnen',
      author: ['Brian Herbert', 'Kevin J. Anderson'],
      readers: 30,
      series: ['Prelude to Dune', 2],
      also: ['Dune: House Harkonnen'],
    },
    {
      work: 7,
      title: 'My Brilliant Friend',
      author: 'Elena Ferrante',
      readers: 80,
      series: ['The Neapolitan Novels', 1],
      titles: { it: 'L’amica geniale' },
    },
    {
      work: 8,
      title: 'The Story of a New Name',
      author: 'Elena Ferrante',
      readers: 60,
      series: ['The Neapolitan Novels', 2],
      titles: { it: 'Storia del nuovo cognome' },
    },
    { work: 9, title: 'Sapiens', author: 'Yuval Noah Harari', readers: 85 },
    {
      work: 10,
      title: 'The Lion, the Witch and the Wardrobe',
      author: 'C.S. Lewis',
      readers: 92,
      series: ['The Chronicles of Narnia', 1],
    },
    { work: 11, title: 'Fahrenheit 451', author: 'Ray Bradbury', readers: 88 },
    {
      work: 12,
      title: 'The Sea of Monsters',
      author: 'Rick Riordan',
      readers: 78,
      series: ['Percy Jackson and the Olympians', 2],
    },
    { work: 13, title: 'Les Misérables', author: 'Victor Hugo', readers: 77 },
    { work: 14, title: '13 Reasons Why', author: 'Jay Asher', readers: 76 },
  ]);
  const find = finderOf(books);
  const found = (title: string, author: string) => {
    const at = find.byName(title, author);
    return at < 0 ? null : books.title[at];
  };

  it.each([
    ['Dune - Ciclo di Dune vol. 1', herbert, 'Dune'],
    ['Dune (Las crónicas de Dune 1)', herbert, 'Dune'],
    ['Dune (Urania)', herbert, 'Dune'],
    ['Dune. Il ciclo di Dune', herbert, 'Dune'],
    ['Dune: 50th Anniversary Edition', herbert, 'Dune'],
    ['Dune 2', herbert, 'Dune Messiah'],
    ['Der Wüstenplanet: Roman', herbert, 'Dune'],
    ['Dune - Tome 3 Les Enfants de Dune', herbert, 'Children of Dune'],
    ['The Hunger Games (Hunger Games, Book One)', collins, 'The Hunger Games'],
    ['Los Juegos del Hambre 2 - En llamas', collins, 'Catching Fire'],
    ['Hunger Games. La ragazza di fuoco', collins, 'Catching Fire'],
    ['Die Tribute von Panem 2', collins, 'Catching Fire'],
    ['L’amica geniale. Volume 1', 'Elena Ferrante', 'My Brilliant Friend'],
    ['L’amica geniale - Storia del nuovo cognome', 'Elena Ferrante', 'The Story of a New Name'],
    ['Storia del nuovo cognome. L’amica geniale', 'Elena Ferrante', 'The Story of a New Name'],
    ['Sapiens: Una breve storia dell’umanità', 'Yuval Noah Harari', 'Sapiens'],
    // The number is that of another way to count the volumes; the title is plain.
    [
      'The Lion, the Witch and the Wardrobe (The Chronicles of Narnia, Book 2)',
      'C.S. Lewis',
      'The Lion, the Witch and the Wardrobe',
    ],
    ['Fahrenheit 451: A Novel', 'Ray Bradbury', 'Fahrenheit 451'],
    ['Percy Jackson 2', 'Rick Riordan', 'The Sea of Monsters'],
    ['13 Reasons Why (Movie Tie-In)', 'Jay Asher', '13 Reasons Why'],
  ])('finds %s', (title, author, wanted) => expect(found(title, author)).toBe(wanted));

  it('goes by the number of a volume when the first one lends its name to all', () => {
    const catalogue = catalogueOf(
      ['Dune', 'Dune Messiah', 'Children of Dune'].map((title, i) => ({
        work: i + 1,
        title,
        author: herbert,
        readers: 90 - i,
        series: ['Dune Chronicles', i + 1] as [string, number],
      })),
    );
    const { byName } = finderOf(catalogue);
    expect(byName('Dune - Tome 2 Le Messie de Dune', herbert)).toBe(1);
    expect(byName('Dune - Tome 7 Les Chasseurs de Dune', herbert)).toBe(-1);
    // One of four issues, and what is no volume.
    expect(byName('Dune nº 01/04 (Nueva edición)', herbert)).toBe(0);
    expect(byName('Dune: 50 Years Edition', herbert)).toBe(0);
  });

  it.each([
    // A volume that the catalogue does not have is not the first one.
    ['Sunrise on the Reaping (The Hunger Games)', collins],
    ['Hunger Games - L’alba sulla mietitura', collins],
    ['Dune - Gli eretici di Dune', herbert],
    ['The Hunger Games: The Complete Trilogy', collins],
    ['The Hunger Games 4', collins],
    ['The Neapolitan Novels', 'Elena Ferrante'],
    ['L’amica geniale 3', 'Elena Ferrante'],
    ['Les Misérables, tome 2', 'Victor Hugo'],
    // Somebody else's series, and other books made of a book.
    ['Dune', 'Brian Herbert'],
    ['Dune: The Graphic Novel, Book 1', herbert],
    ['Sapiens: A Graphic History', 'Yuval Noah Harari'],
    ['Summary: Sapiens', 'Yuval Noah Harari'],
    // Several books in one.
    ['Dune Messiah / Children of Dune', herbert],
    ['Dune (#1-3)', herbert],
    ['The Hunger Games, Books 1 – 3', collins],
  ])('does not take %s for another book', (title, author) =>
    expect(found(title, author)).toBeNull(),
  );
});
