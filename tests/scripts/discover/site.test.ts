import { describe, expect, it } from 'vitest';
import { HISTORY_FORMAT } from '../../../scripts/discover/history';
import { readBack, seal, SITE, waitUntilLive } from '../../../scripts/discover/site';
import { CHART_COUNTRIES, WORLD, type ChartRegion } from '../../../src/model/discover/countries';
import { testCatalogue, testCharts, testTrending } from '../../helpers/discover-data';
import { fakeInternet, filesOf, fill, newFolder, page } from './internet';

const LIST = 'state/files.json';
const chartFile = (country: ChartRegion): [string, string] => [
  `v1/charts/${country}.json`,
  JSON.stringify(testCharts(country)),
];
const history: [string, string] = [
  'state/history.json',
  JSON.stringify({ format: HISTORY_FORMAT, charts: { it: { '2026-12-25': ['9001', '9002'] } } }),
];
const wholeSite = (): [string, string][] => [
  ...CHART_COUNTRIES.map(chartFile),
  chartFile(WORLD),
  ['v1/trending.json', JSON.stringify(testTrending())],
  ['v1/books.json', JSON.stringify(testCatalogue())],
  history,
  // What another step wants to find again.
  ['state/catalogue/made.json', '{"day":"2026-12-01"}'],
];

/** A folder with these files, checked, and the internet with a site that serves them. */
function published(files = wholeSite()) {
  const folder = newFolder();
  fill(folder, files);
  const sizes = seal(folder, 30);
  const web = fakeInternet();
  web.site = filesOf(folder);
  return { web, folder, sizes };
}

describe('the state of the day before', () => {
  it('comes back byte for byte, without the pages', async () => {
    const { web, folder } = published();
    const next = newFolder();
    expect(await readBack(web.client(), next)).toBe(true);
    const files = filesOf(folder);
    for (const path of ['index.html', '404.html', 'robots.txt', '_headers', LIST])
      files.delete(path);
    expect(filesOf(next)).toEqual(files);
    // And is published again as it was.
    seal(next, 30);
    expect(filesOf(next)).toEqual(filesOf(folder));
  });

  it('is none before the first deployment', async () => {
    const folder = newFolder();
    expect(await readBack(fakeInternet().client(), folder)).toBe(false);
    expect(filesOf(folder).size).toBe(0);
  });

  it.each(['index.html', ...['state/history.json', 'v1/charts/it.json', 'v1/books.json']])(
    'is lost, and not a first run, when the site only has %s',
    async (path) => {
      const web = fakeInternet();
      web.site = new Map([
        [path, 'something'],
        ['404.html', 'Not found'],
      ]);
      await expect(readBack(web.client(), newFolder())).rejects.toThrow('no list of its files');
    },
  );

  it.each<[string, string]>([
    ['a page', '<!doctype html><title>Bookshelf</title>'],
    ['nothing', ''],
    ['of another format', '{"format":2,"updated":"2026-12-25","files":{}}'],
    ['without a day', '{"format":1,"files":{}}'],
    ['without files', '{"format":1,"updated":"2026-12-25"}'],
    ['without hashes', '{"format":1,"updated":"2026-12-25","files":{"v1/a.json":"1"}}'],
    ...['../a.json', 'v1/../../a.json', '/etc/a.json', 'v1/.a', 'index.html', 'v1//a.json'].map(
      (path): [string, string] => [
        `with the path ${path}`,
        JSON.stringify({ format: 1, updated: '2026-12-25', files: { [path]: 'a'.repeat(64) } }),
      ],
    ),
  ])('ends the job when the list of files is %s', async (_, list) => {
    const { web } = published();
    web.site.set(LIST, list);
    const folder = newFolder();
    await expect(readBack(web.client(), folder)).rejects.toThrow('cannot be read');
    expect(filesOf(folder).size).toBe(0);
  });

  it('ends the job when a file is missing or another one', async () => {
    const { web } = published();
    const file = web.site.get('v1/charts/jp.json')!;
    web.site.set('v1/charts/jp.json', `${file} `);
    await expect(readBack(web.client(), newFolder())).rejects.toThrow('jp.json is not what was');
    web.site.delete('v1/charts/jp.json');
    await expect(readBack(web.client(), newFolder())).rejects.toThrow('has lost v1/charts/jp.json');
  });

  it.each([LIST, 'state/history.json'])('ends the job when %s cannot be had', async (path) => {
    const { web } = published();
    web.instead.set(path, () => page(503));
    await expect(readBack(web.client(), newFolder())).rejects.toThrow('status 503');
  });

  it('does not mix with old files', async () => {
    const { web } = published();
    const folder = newFolder();
    fill(folder, [['v1/charts/it.json', 'old']]);
    await expect(readBack(web.client(), folder)).rejects.toThrow('is not empty');
  });

  it('leaves out countries that the app does not offer any more', async () => {
    const { web } = published();
    const list = JSON.parse(web.site.get(LIST)!) as { files: Record<string, string> };
    list.files['v1/charts/zz.json'] = 'a'.repeat(64);
    web.site.set(LIST, JSON.stringify(list));
    const folder = newFolder();
    await readBack(web.client(), folder);
    expect(filesOf(folder).has('v1/charts/zz.json')).toBe(false);
    expect(filesOf(folder).has('v1/charts/it.json')).toBe(true);
  });
});

describe('the check before a deployment', () => {
  it('adds the pages and the list of all files', () => {
    const { web, sizes } = published();
    const { files, updated } = JSON.parse(web.site.get(LIST)!) as {
      files: Record<string, string>;
      updated: string;
    };
    expect(updated).toBe('2026-12-25');
    expect(Object.keys(files)).toEqual(
      [...web.site.keys()].filter((path) => path.includes('/') && path !== LIST),
    );
    expect(sizes.map(({ path }) => path)).toEqual(Object.keys(files));
    expect(web.site.has('404.html')).toBe(true);
    expect(web.site.get('robots.txt')).toContain('Disallow: /v1/');
    expect(web.site.get('_headers')).toBe('/v1/*\n  Access-Control-Expose-Headers: ETag\n');
    const start = web.site.get('index.html');
    for (const text of [
      'https://github.com/rob-3r7o/bookshelf',
      'Zygmunt Zając',
      'https://creativecommons.org/licenses/by-sa/4.0/',
      'https://openlibrary.org',
      'https://www.wikidata.org',
    ])
      expect(start).toContain(text);
  });

  const changed = (path: string, content: string) =>
    [...new Map(wholeSite()).set(path, content)] as [string, string][];
  it.each<[string, [string, string][]]>([
    ['v1/charts/fr.json: the app would refuse it', changed('v1/charts/fr.json', '{"format":1}')],
    ['v1/charts/fr.json: it is about it', changed('v1/charts/fr.json', chartFile('it')[1])],
    ['v1/trending.json: the app would refuse it', changed('v1/trending.json', '')],
    ['v1/books.json: the app would refuse it', changed('v1/books.json', '{}')],
    ['state/history.json: the next run could not', changed('state/history.json', '{}')],
    ['v1/charts/zz.json: the app would refuse it', changed('v1/charts/zz.json', '{}')],
    ['v1/notes.txt: nobody knows what it is', changed('v1/notes.txt', 'x')],
    ['state/a b.json: nobody knows what it is', changed('state/a b.json', '{}')],
    ['charts of 29 countries only', [...CHART_COUNTRIES.slice(0, 29).map(chartFile), history]],
    ['state/history.json is missing', CHART_COUNTRIES.map(chartFile)],
  ])('stops everything: %s', (fault, files) => {
    const folder = newFolder();
    fill(folder, files);
    expect(() => seal(folder, 30)).toThrow(fault);
    // Without them nobody takes the folder for a checked one.
    for (const path of [LIST, 'index.html']) expect(filesOf(folder).has(path)).toBe(false);
  });

  it('does without a trending list and a catalogue', () => {
    const { sizes } = published([...CHART_COUNTRIES.map(chartFile), history]);
    expect(sizes).toHaveLength(CHART_COUNTRIES.length + 1);
  });
});

describe('the look at the site after a deployment', () => {
  const look = ({ web, folder }: { web: ReturnType<typeof fakeInternet>; folder: string }) =>
    waitUntilLive(web.client(), folder, () => new Headers(web.siteHeaders), web.clock, web.log);

  it('is content when the site has exactly these files', async () => {
    const site = published();
    expect(await look(site)).toEqual([]);
    expect(site.web.lines).toEqual([]);
  });

  it('waits while the site still has the files of yesterday', async () => {
    const site = published();
    const today = site.web.site;
    site.web.site = new Map([...today, [LIST, '{}']]);
    const sleep = site.web.clock.sleep;
    site.web.clock.sleep = (ms) => {
      if (ms >= 15_000 && site.web.lines.length === 3) site.web.site = today;
      return sleep(ms);
    };
    await look(site);
    expect(site.web.lines).toHaveLength(3);
    expect(site.web.lines[0]).toBe('Not yet (1 of 12): it still has other files');
  });

  it.each<[string, (site: Map<string, string>) => unknown]>([
    ['it still has other files', (site) => site.clear()],
    ['v1/charts/jp.json is another one', (site) => site.set('v1/charts/jp.json', '{}')],
    ['v1/charts/jp.json is another one', (site) => site.delete('v1/charts/jp.json')],
    ['it has an answer for addresses that do not exist', (site) => site.delete('404.html')],
    ['the start page is missing', (site) => site.delete('index.html')],
  ])('gives up after some minutes: %s', async (wrong, change) => {
    const site = published();
    change(site.web.site);
    const start = site.web.clock.time;
    await expect(look(site)).rejects.toThrow(`${SITE} does not serve the files of today`);
    expect(site.web.lines.at(-1)).toBe(`Not yet (12 of 12): ${wrong}`);
    expect(site.web.clock.time - start).toBeLessThan(10 * 60_000);
  });

  it('notices when browsers may not read the files', async () => {
    const site = published();
    site.web.siteHeaders = { ETag: '"1f"', 'Access-Control-Expose-Headers': 'ETag' };
    await expect(look(site)).rejects.toThrow('does not serve');
    expect(site.web.lines[0]).toContain('browsers may not read v1/');
  });

  it.each<[string, Record<string, string>, RegExp[]]>([
    ['among others', { ETag: 'W/"1f"', 'Access-Control-Expose-Headers': 'Age, etag' }, []],
    ['hidden', { ETag: '"1f"' }, [/^Browsers may not read the ETag: /]],
    [
      'hidden behind another',
      { ETag: '"1f"', 'Access-Control-Expose-Headers': 'X-ETag' },
      [/^Browsers may not read the ETag: /],
    ],
    ['missing', { 'Access-Control-Expose-Headers': 'ETag' }, [/^The site sends no ETag: /]],
  ])('only warns about an ETag that is %s', async (_, headers, warnings) => {
    const site = published();
    site.web.siteHeaders = { 'Access-Control-Allow-Origin': '*', ...headers };
    expect(await look(site)).toEqual(warnings.map((text) => expect.stringMatching(text) as string));
  });

  it('does not ask for the headers of a trending list that is not there', async () => {
    const site = published([...CHART_COUNTRIES.map(chartFile), history]);
    site.web.siteHeaders = { 'Access-Control-Allow-Origin': '*' };
    expect(await look(site)).toEqual([]);
  });

  it('is only for a folder that was checked', async () => {
    const { web } = published();
    await expect(look({ web, folder: newFolder() })).rejects.toThrow('was not checked');
  });
});
