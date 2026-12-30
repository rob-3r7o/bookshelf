import { describe, expect, it } from 'vitest';
import { NEEDED_CHARTS } from '../../../scripts/discover/apple-genres';
import { dayOf } from '../../../scripts/discover/history';
import { renew } from '../../../scripts/discover/renew';
import { parseCharts } from '../../../src/model/discover/charts';
import { CHART_COUNTRIES, GENRE_CHART_COUNTRIES } from '../../../src/model/discover/countries';
import { GENRES } from '../../../src/model/discover/genres';
import { testCatalogue } from '../../helpers/discover-data';
import { bestsellers, fakeInternet, feedAnswer, filesOf, fill, newFolder, page } from './internet';

const TODAY = '2026-12-25';
/** The day so many days later. */
const later = (days: number) => dayOf(Date.parse(TODAY) + days * 86_400_000);
const mainChart = (country: string) => `/${country}/rss/toppaidebooks/limit=100/json`;

const chartsIn = (folder: string, country: string) =>
  parseCharts(filesOf(folder).get(`v1/charts/${country}.json`)!)!;
const historyIn = (folder: string) =>
  JSON.parse(filesOf(folder).get('state/history.json')!) as {
    charts: Record<string, Record<string, string[]>>;
  };

/** A folder and an internet after a first run in which nothing was wrong. */
async function dayOne() {
  const web = fakeInternet();
  const folder = newFolder();
  const report = await renew(folder, TODAY, web.sources());
  return { web, folder, report };
}

describe('the files of a day', () => {
  it('are the charts of all countries, their history, and the trending list', async () => {
    const { web, folder, report } = await dayOne();
    expect(report).toMatchObject({ renewed: CHART_COUNTRIES, kept: [], notes: [], problems: [] });
    expect([...filesOf(folder).keys()]).toEqual([
      'state/history.json',
      ...[...CHART_COUNTRIES].sort().map((country) => `v1/charts/${country}.json`),
      'v1/charts/world.json',
      'v1/trending.json',
    ]);
    for (const country of CHART_COUNTRIES) {
      const { charts, updated } = chartsIn(folder, country);
      expect(updated).toBe(TODAY);
      expect(charts.all).toHaveLength(40);
      const genres = GENRE_CHART_COUNTRIES.includes(country) ? GENRES : [];
      expect(Object.keys(charts), country).toEqual(['all', ...genres]);
    }
    const world = chartsIn(folder, 'world');
    expect(Object.keys(world.charts)).toEqual(['all', ...GENRES]);
    // The usual feeds have the same titles by the same author everywhere.
    expect(world.charts.all).toHaveLength(40);
    // The charts of all books come first, and nothing is asked for twice.
    expect(web.asked.slice(0, 39).every((url) => url.endsWith('/limit=100/json'))).toBe(true);
    expect(web.asked).toHaveLength(39 + GENRE_CHART_COUNTRIES.length * NEEDED_CHARTS.length + 1);
    expect(new Set(web.asked).size).toBe(web.asked.length);
  });

  it('are the same, byte for byte, when the job runs again with the same charts', async () => {
    const { web, folder } = await dayOne();
    const files = filesOf(folder);
    await renew(folder, TODAY, web.sources());
    expect(filesOf(folder)).toEqual(files);
  });

  it('have the charts of the last run of the day', async () => {
    const { web, folder } = await dayOne();
    web.chart = (country) => bestsellers(country).reverse();
    await renew(folder, TODAY, web.sources());
    expect(chartsIn(folder, 'it').books[0]!.title).toBe('Story 40');
    const { it: days } = historyIn(folder).charts;
    expect(Object.keys(days!)).toEqual([TODAY]);
    expect(days![TODAY]![0]).toMatch(/040$/);
  });

  it('say which books the catalogue has', async () => {
    const web = fakeInternet();
    const folder = newFolder();
    const catalogue = testCatalogue();
    fill(folder, [['v1/books.json', JSON.stringify(catalogue)]]);
    const author = [catalogue.author[3]!].flat()[0]!;
    web.chart = (country) => [
      { id: 5, title: catalogue.title[3]!, author: catalogue.authors[author]! },
      ...bestsellers(country),
    ];
    await renew(folder, TODAY, web.sources());
    const { books } = chartsIn(folder, 'jp');
    expect(books[0]!.work).toBe(catalogue.work[3]);
    expect(books[1]).not.toHaveProperty('work');
  });
});

describe('a country that fails', () => {
  it('keeps its files, whatever Apple sends', async () => {
    const { web, folder } = await dayOne();
    const before = filesOf(folder);
    const answers: Record<string, () => Response> = {
      fr: () => page(404),
      de: () => page(),
      es: () => feedAnswer([]),
      pl: () => feedAnswer([{ id: 1, title: 'The only one' }]),
      jp: () => new Response('{"error":"try later"}'),
      us: () => page(400),
      se: () => page(500),
    };
    for (const [country, answer] of Object.entries(answers))
      web.instead.set(mainChart(country), answer);
    const report = await renew(folder, later(1), web.sources());

    const failed = Object.keys(answers);
    expect(report.renewed).toEqual(CHART_COUNTRIES.filter((c) => !failed.includes(c)));
    expect(report.kept.map(({ country }) => country).sort()).toEqual(failed.sort());
    expect(report.kept.every(({ updated }) => updated === TODAY)).toBe(true);
    // Yesterday's chart is no news to anybody.
    expect(report.problems).toEqual([]);
    for (const country of failed) {
      const path = `v1/charts/${country}.json`;
      expect(filesOf(folder).get(path), country).toBe(before.get(path));
      expect(Object.keys(historyIn(folder).charts[country]!)).toEqual([TODAY]);
    }
    expect(chartsIn(folder, 'it').updated).toBe(later(1));
    expect(Object.keys(historyIn(folder).charts.it!)).toEqual([TODAY, later(1)]);
  });

  it('is a problem after a week, or when it never had a chart', async () => {
    const { web, folder } = await dayOne();
    web.instead.set(mainChart('fr'), () => page(404));
    web.chart = (country) => bestsellers(country).reverse();
    expect((await renew(folder, later(6), web.sources())).problems).toEqual([]);
    expect((await renew(folder, later(7), web.sources())).problems).toEqual([
      `fr: the chart is still that of ${TODAY}`,
    ]);
    expect((await renew(newFolder(), TODAY, web.sources())).problems).toEqual([
      'fr: there is no chart yet',
    ]);
  });

  it('is not alone when Apple is down: then nothing is changed, and Apple is left alone', async () => {
    const { web, folder } = await dayOne();
    const before = filesOf(folder);
    web.asked.length = 0;
    web.instead.set('itunes.apple.com', () => page(503));
    await expect(renew(folder, later(1), web.sources())).rejects.toThrow(
      'Charts of 0 countries only, at least 30 are needed',
    );
    expect(filesOf(folder)).toEqual(before);
    expect(web.asked.length).toBeLessThanOrEqual(25);
  });

  it('may be one of nine, but not of ten', async () => {
    const { web, folder } = await dayOne();
    const before = filesOf(folder);
    for (const country of CHART_COUNTRIES.slice(0, 9))
      web.instead.set(mainChart(country), () => page(404));
    expect((await renew(folder, TODAY, web.sources())).renewed).toHaveLength(30);
    expect(filesOf(folder)).toEqual(before);
    web.instead.set(mainChart(CHART_COUNTRIES[9]), () => page(404));
    await expect(renew(folder, later(1), web.sources())).rejects.toThrow('Charts of 29 countries');
    expect(filesOf(folder)).toEqual(before);
  });
});

describe('the genres of a country', () => {
  it('may lack one for a day', async () => {
    const { web, folder } = await dayOne();
    web.instead.set('/it/rss/toppaidebooks/limit=40/genre=9032/', () => page(400));
    const report = await renew(folder, later(1), web.sources());
    expect(report).toMatchObject({ kept: [], problems: [] });
    expect(chartsIn(folder, 'it').updated).toBe(later(1));
    expect(chartsIn(folder, 'it').charts).not.toHaveProperty('crime');
    expect(chartsIn(folder, 'us').charts).toHaveProperty('crime');
  });

  it('may not lack half: then the file of yesterday is better', async () => {
    const { web, folder } = await dayOne();
    const before = filesOf(folder).get('v1/charts/it.json');
    for (const genre of NEEDED_CHARTS.slice(0, Math.floor(NEEDED_CHARTS.length / 2) + 1))
      web.instead
        .set(`/it/rss/toppaidebooks/limit=100/genre=${genre}/`, () => page(400))
        .set(`/it/rss/toppaidebooks/limit=40/genre=${genre}/`, () => page(400));
    const report = await renew(folder, later(1), web.sources());
    expect(report.kept).toMatchObject([{ country: 'it', updated: TODAY }]);
    expect(filesOf(folder).get('v1/charts/it.json')).toBe(before);
  });

  it('are not the chart of all books, which Apple sends for a genre it does not know', async () => {
    const { web, folder } = await dayOne();
    web.genreChart = (country, genre) =>
      genre === '9032' && country === 'it' ? bestsellers('it') : undefined;
    const one = await renew(folder, later(1), web.sources());
    expect(one.notes).toEqual(['it: what came for crime is not of that genre']);
    expect(one.problems).toEqual([]);
    // In all countries it is the table of the job that is wrong.
    web.genreChart = (_, genre) => (genre === '9032' ? bestsellers('it') : undefined);
    const all = await renew(folder, later(2), web.sources());
    expect(all.problems).toEqual(['No country has a chart for crime']);
  });
});

describe('what Apple may change', () => {
  it('its genres: a new one is worth a note, many are a problem', async () => {
    const { web, folder } = await dayOne();
    web.chart = (country) =>
      bestsellers(country).map((book, i) => (i === 7 ? { ...book, genre: '50000999' } : book));
    const few = await renew(folder, later(1), web.sources());
    const text = "Genres of Apple's that apple-genres.ts does not have: 50000999 (Genre 50000999)";
    expect(few).toMatchObject({ notes: [text], problems: [] });
    web.chart = (country) => bestsellers(country).map((book) => ({ ...book, genre: '50000999' }));
    const many = await renew(folder, later(2), web.sources());
    expect(many).toMatchObject({ notes: [], problems: [text] });
  });

  it('its pictures', async () => {
    const { web, folder } = await dayOne();
    web.chart = (country) =>
      bestsellers(country).map((book) => ({ ...book, picture: '../cover.jpg' }));
    const { problems } = await renew(folder, later(1), web.sources());
    expect(problems).toEqual([expect.stringMatching(/^1560 of \d+ books have no cover$/)]);
  });

  it('nothing at all, for days', async () => {
    const { web, folder } = await dayOne();
    for (const day of [1, 2])
      expect((await renew(folder, later(day), web.sources())).problems).toEqual([]);
    expect((await renew(folder, later(3), web.sources())).problems).toEqual([
      'The charts of 39 countries are the same as three days ago or longer',
    ]);
  });
});

describe('the trending list', () => {
  it('stays when there is no new one, and is a problem after a week', async () => {
    const { web, folder } = await dayOne();
    const before = filesOf(folder).get('v1/trending.json');
    web.instead.set('openlibrary.org', () => page());
    const next = await renew(folder, later(1), web.sources());
    expect(next.trending?.updated).toBe(TODAY);
    expect(next.notes).toEqual([expect.stringMatching(/^No new trending list: /)]);
    expect(next.problems).toEqual([]);
    expect(filesOf(folder).get('v1/trending.json')).toBe(before);
    const { problems } = await renew(folder, later(7), web.sources());
    expect(problems).toContain(`The trending list is still that of ${TODAY}`);
    // The charts do not wait for it.
    const first = await renew(newFolder(), TODAY, web.sources());
    expect(first).toMatchObject({ trending: null, problems: ['There is no trending list yet'] });
    expect(first.renewed).toHaveLength(39);
  });
});

describe('the job ends before it asks for anything', () => {
  it.each<[string, string, string]>([
    ['state/history.json', '<!doctype html>', 'state/history.json cannot be read'],
    ['state/history.json', '', 'state/history.json cannot be read'],
    ['v1/books.json', '{"format":9}', 'v1/books.json cannot be read'],
    [
      'state/history.json',
      '{"format":1,"charts":{"jp":{"2026-12-26":["1"]}}}',
      'The last charts are of 2026-12-26, but today is 2026-12-25',
    ],
  ])('when %s is %j', async (path, content, message) => {
    const web = fakeInternet();
    const folder = newFolder();
    fill(folder, [[path, content]]);
    await expect(renew(folder, TODAY, web.sources())).rejects.toThrow(message);
    expect(web.asked).toEqual([]);
    expect([...filesOf(folder)]).toEqual([[path, content]]);
  });
});
