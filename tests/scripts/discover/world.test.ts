import { describe, expect, it } from 'vitest';
import { buildWorld, type CountryFile } from '../../../scripts/discover/world';
import { parseCharts, type ChartBook } from '../../../src/model/discover/charts';
import type { ChartCountry } from '../../../src/model/discover/countries';

const TODAY = '2026-12-30';
type Spec = [id: number, title: string, author: string, work?: number];

/** A country whose chart has these books, today and on the days before. */
function country(name: ChartCountry, books: Spec[], before: Record<string, string[]> = {}) {
  const charts: CountryFile['charts'] = {
    format: 1,
    country: name,
    updated: TODAY,
    known: 0,
    books: books.map(([id, title, author, work], at): ChartBook => ({
      id: String(id),
      title,
      author,
      genre: 1,
      rank: at + 1,
      work,
    })),
    charts: { all: books.map((_, at) => at) },
    climbing: [],
  };
  return { charts, days: { ...before, [TODAY]: books.map(([id]) => String(id)) } };
}
const titles = (files: CountryFile[]) => buildWorld(TODAY, files).books.map(({ title }) => title);

describe('the chart of the world', () => {
  it('has first what is high in many countries, whatever their size', () => {
    const everywhere: Spec = [1, 'Everywhere', 'Ann Bell'];
    expect(
      titles([
        country('us', [[2, 'Only here', 'Bo Carr'], everywhere]),
        country('mt', [[3, 'Only there', 'Cy Dunn'], everywhere]),
        country('it', [everywhere]),
      ]),
    ).toEqual(['Everywhere', 'Only here', 'Only there']);
  });

  it('takes translations and other editions for one book, with the edition that is highest', () => {
    const world = buildWorld(TODAY, [
      country('it', [
        [9, 'Un altro', 'Eva Fini'],
        [1, 'Il mare', 'Ann Bell', 77],
      ]),
      country('de', [[2, 'Das Meer', 'Ann Bell', 77]]),
      country('us', [[3, 'The Sea', 'Ann Bell']]),
      country('gb', [[4, 'The Sea', 'Ann Bell', 77]]),
      country('fr', [[5, 'The Sea', 'Another Writer']]),
    ]);
    expect(world.books.map(({ title, store }) => [title, store])).toContainEqual([
      'Das Meer',
      'de',
    ]);
    expect(world.books.map(({ work }) => work).sort()).toEqual([77, undefined, undefined]);
    expect(world.books.some(({ author }) => author === 'Another Writer')).toBe(true);
  });

  it('knows the work of a book from any of its editions, whatever comes first', () => {
    const world = buildWorld(TODAY, [
      country('us', [[1, 'The Sea', 'Ann Bell']]),
      country('it', [
        [8, 'Un altro', 'Eva Fini'],
        [2, 'Il mare', 'Ann Bell', 77],
      ]),
      country('gb', [
        [9, 'Another', 'Cy Dunn'],
        [3, 'The Sea', 'Ann Bell', 77],
      ]),
    ]);
    expect(world.books).toHaveLength(3);
    expect(world.books[0]).toMatchObject({ title: 'The Sea', work: 77, store: 'us' });
  });

  it('gives what comes after two editions of a book the points of its own place', () => {
    const sea: Spec[] = [
      [1, 'Il mare', 'Ann Bell', 77],
      [2, 'The Sea', 'Ann Bell', 77],
    ];
    const third: Spec = [3, 'Third', 'Bo Carr'];
    const second: Spec = [4, 'Second', 'Cy Dunn'];
    expect(
      titles([country('it', [...sea, third]), country('de', [[5, 'Wald', 'Eva Fini'], second])]),
    ).toEqual(['Il mare', 'Wald', 'Second', 'Third']);
  });

  it('counts a book once in a country that lists it twice', () => {
    const twice: Spec[] = [
      [1, 'Il mare', 'Ann Bell', 77],
      [2, 'The Sea', 'Ann Bell', 77],
    ];
    expect(titles([country('it', twice), country('de', [[3, 'Wald', 'Eva Fini']])])).toHaveLength(
      2,
    );
  });

  it('knows from the countries what climbs, translations too', () => {
    const before = (...ids: number[]) => ({ '2026-12-23': ids.map(String) });
    const others = Array.from({ length: 9 }, (_, i): Spec => [100 + i, `Story ${i}`, 'Bo Carr']);
    const old = others.map(([id]) => id);
    const world = buildWorld(TODAY, [
      country('it', [[1, 'Il mare', 'Ann Bell', 77], ...others], before(...old, 1)),
      country('de', [[2, 'Das Meer', 'Ann Bell', 77], ...others], before(...old, 2)),
    ]);
    expect(world.known).toBe(7);
    expect(world.books[0]).toMatchObject({ rank: 1, was: 10, work: 77 });
    expect(world.climbing).toEqual([0]);
  });

  it('is compared with no day on which most countries are missing', () => {
    const book: Spec = [1, 'Il mare', 'Ann Bell'];
    const world = buildWorld(TODAY, [
      country('it', [book], { '2026-12-23': ['1'] }),
      country('de', [book]),
    ]);
    expect(world.known).toBe(0);
  });

  it('is a file that the app takes, and only with the shop of every book', () => {
    const world = buildWorld(TODAY, [country('it', [[1, 'Il mare', 'Ann Bell', 77]])]);
    expect(parseCharts(JSON.stringify(world))).toMatchObject({ country: 'world' });
    delete world.books[0]!.store;
    expect(parseCharts(JSON.stringify(world))).toBeNull();
  });
});
