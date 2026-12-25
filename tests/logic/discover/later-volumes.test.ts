// Books that only the chart has, and whose title says that they are a later volume of a series.
import { describe, expect, it } from 'vitest';
import { BookStatus } from '../../../src/core/constants/enums/book-status';
import type { OwnBook, ShelfId } from '../../../src/logic/discover/contract';
import type { Charts } from '../../../src/model/discover/charts';
import type { ChartCountry } from '../../../src/model/discover/countries';
import { genreMask } from '../../../src/model/discover/genres';
import { catalogueOf, DATA_DAY, type BookSpec } from '../../helpers/discover-data';
import { ALL, engineWith, ownBook, readerWith, titles } from '../../helpers/discover-reader';

const AUTHOR = 'Ada Corwick';
const LIKED: BookSpec = {
  work: 1,
  title: 'The Quiet Orbit',
  author: 'Ben Halloway',
  genres: ['scifi'],
  readers: 80,
};
type Listed = string | [title: string, author: string];
interface Files {
  own?: OwnBook[];
  known?: BookSpec[];
  country?: ChartCountry;
}

function chartOf(listed: Listed[], country: ChartCountry): Charts {
  const books = listed.map((each, i) => {
    const [title, author] = typeof each === 'string' ? [each, AUTHOR] : each;
    return {
      id: String(100 + i),
      title,
      author,
      genre: genreMask(['scifi']),
      rank: i + 1,
      days: 3,
      released: DATA_DAY,
    };
  });
  const all = books.map((_, place) => place);
  return { format: 1, country, updated: DATA_DAY, known: 7, books, charts: { all }, climbing: [] };
}

/** What a reader of science fiction sees of these books of the chart on a shelf. */
function shown(
  shelf: ShelfId,
  listed: Listed[],
  { own = [], known = [], country = 'us' }: Files = {},
) {
  const engine = engineWith({
    catalogue: catalogueOf([LIKED, ...known]),
    charts: chartOf(listed, country),
    reader: readerWith([ownBook(LIKED.title, 'Ben Halloway', { rating: 50 }), ...own]),
  });
  const inChart = listed.map((each) => (typeof each === 'string' ? each : each[0]));
  const books = titles(engine.shelf(shelf, ALL, 200).books);
  return inChart.filter((title) => books.includes(title));
}
/** Of these books of the chart, each alone in it, those that are suggested. */
const suggested = (listed: Listed[], files?: Files) =>
  listed.filter((each) => {
    const both = (['foryou', 'new'] as const).map((shelf) => shown(shelf, [each], files).length);
    expect(both[0]).toBe(both[1]);
    return both[0] === 1;
  });

const SPACE = 'Asleep as a Star Pilot: I Woke Up in the Best Ship! (Light Novel)';

describe('a later volume that only the chart has', () => {
  it('is not suggested to who has none of the series, but stays among the bestsellers', () => {
    const listed = [`${SPACE} Vol. 17`, 'A Harbour of Glass'];
    expect(shown('foryou', listed)).toEqual(['A Harbour of Glass']);
    expect(shown('new', listed)).toEqual(['A Harbour of Glass']);
    expect(shown('charts', listed)).toEqual(listed);
  });

  it('is known by the words of all the languages, and by the name of a series in brackets', () => {
    expect(
      suggested([
        'Glass Harbour, Volume 3',
        'Glass Harbour Vol.3',
        'Night Ferry (Glass Harbour, Book Four)',
        'Glass Harbour: Part II',
        'Night Ferry (Glass Harbour #6)',
        'Hafen aus Glas – Band 5',
        'Nachtfähre (Hafen aus Glas, Teil 2)',
        'Il traghetto (Il porto di vetro - Libro 3)',
        'Il porto di vetro. Parte 2',
        'Le Port de verre - Tome 2 Le Bac de nuit',
        'Le Port de verre - Partie 2',
        'El puerto de cristal. Volumen 2',
        'El puerto de cristal nº 03/06',
        'El transbordador (El puerto de cristal 3)',
        'Il porto di vetro - 2. Il traghetto',
        'Glass Harbour, Books 4-6',
      ]),
    ).toEqual([]);
    expect(suggested(['Glass Harbour T04'], { country: 'fr' })).toEqual([]);
  });

  it('is not the first volume, nor all of them in one', () => {
    const listed = [
      `${SPACE} Vol. 1`,
      'Night Ferry (Glass Harbour, Book One)',
      'Night Ferry (Glass Harbour 1)',
      'Glass Harbour: Books 1-3',
      'Glass No. 8 (Vol. 1)',
      'Glass Harbour #1',
    ];
    expect(suggested(listed)).toEqual(listed);
  });

  it('is not a title with a number in it', () => {
    const listed = [
      'Catch-22',
      'Fahrenheit 451',
      'Fahrenheit 451: A Novel',
      '1984',
      'Station 11',
      'Slaughterhouse-Five',
      '48 Laws of the Harbour',
      '22/11/63',
      'Table for Two',
      'Harbour 2077: No Way Out',
      'What Then? 10th Anniversary Edition',
      'Harbours of the World (TOP 10)',
      'The Book of Glass',
      'Operation T4',
    ];
    expect(suggested(listed)).toEqual(listed);
  });

  it('is a title with a number behind it when the author has others of that name', () => {
    expect(shown('foryou', ['Glass Harbour 11', 'Glass Harbour 12'])).toEqual([]);
    expect(
      shown('foryou', ['Glass Harbour 11', ['Glass Harbour 12', 'Eva Fenstone']]),
    ).toHaveLength(2);
    // Two editions of one book are no series.
    expect(shown('foryou', ['Catch-22', 'Catch 22: A Novel'])).toHaveLength(2);
    const known = [{ work: 2, title: 'What Then?', author: AUTHOR, readers: 50 }];
    expect(suggested(['What Then? 2'], { known })).toEqual([]);
  });

  describe('is suggested to who has begun an earlier one', () => {
    const later = `${SPACE} Vol. 17`;
    const has = (title: string, changes: Partial<OwnBook> = {}, author = AUTHOR) =>
      suggested([later], { own: [ownBook(title, author, changes)] }).length === 1;

    it('by the title, or by the name and number that the library has', () => {
      expect(has(`${SPACE} Vol. 16`)).toBe(true);
      expect(has('Asleep as a Star Pilot, Volume 2')).toBe(true);
      expect(has('The Ship', { series: 'Asleep as a Star Pilot', seriesNumber: 3 })).toBe(true);
    });

    it('also when that is the first and has only the name of the series', () => {
      const own = [ownBook('Glass Harbour', AUTHOR)];
      expect(suggested(['Glass Harbour, Vol. 3'], { own })).toEqual(['Glass Harbour, Vol. 3']);
    });

    it('and to nobody else', () => {
      expect(has(`${SPACE} Vol. 18`)).toBe(false);
      expect(has('The Ship', { series: 'Asleep as a Star Pilot', seriesNumber: 18 })).toBe(false);
      expect(has('Another Book')).toBe(false);
      expect(has(`${SPACE} Vol. 1`, {}, 'Eva Fenstone')).toBe(false);
      expect(has(`${SPACE} Vol. 1`, { status: BookStatus.forLater })).toBe(false);
    });
  });

  it('follows the usual rule when the catalogue knows the series', () => {
    const known = [1, 2].map((number): BookSpec => ({
      work: 10 + number,
      title: ['The Night Ferry', 'The Day Ferry'][number - 1]!,
      author: AUTHOR,
      genres: ['scifi'],
      readers: 60 - number,
      series: ['Glass Harbour', number],
    }));
    const after = (...own: OwnBook[]) =>
      suggested(['Glass Harbour 3', 'Low Tide (Glass Harbour, Book 4)'], { known, own });
    const one = ownBook('The Night Ferry', AUTHOR, { rating: 50 });
    const two = ownBook('The Day Ferry', AUTHOR, { rating: 50 });
    expect(after()).toEqual([]);
    expect(after(one)).toEqual([]);
    expect(after(one, two)).toEqual(['Glass Harbour 3']);
    expect(after(one, { ...two, rating: 10 })).toEqual([]);
  });
});
