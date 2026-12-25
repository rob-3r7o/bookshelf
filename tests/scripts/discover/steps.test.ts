import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import process from 'node:process';
import { describe, expect, it } from 'vitest';
import { run } from '../../../scripts/discover/steps';
import { parseCharts } from '../../../src/model/discover/charts';
import { CHART_COUNTRIES } from '../../../src/model/discover/countries';
import { bestsellers, DAY_MS, fakeInternet, filesOf, fill, newFolder, page } from './internet';

type Web = ReturnType<typeof fakeInternet>;

/** Runs steps as GitHub does, and gives what they told it. */
async function onGitHub(web: Web, steps: string[], folder: string, event = 'schedule') {
  const files = newFolder();
  const env = {
    GITHUB_EVENT_NAME: event,
    GITHUB_OUTPUT: join(files, 'output'),
    GITHUB_STEP_SUMMARY: join(files, 'summary'),
  };
  for (const step of steps) await run(step, folder, { ...web, env });
  const read = (file: string) => (existsSync(file) ? readFileSync(file, 'utf8') : '');
  return { output: read(env.GITHUB_OUTPUT), summary: read(env.GITHUB_STEP_SUMMARY) };
}

/** A day of the job, with its deployment. */
async function oneDay(web: Web, event?: string) {
  const folder = newFolder();
  const before = await onGitHub(web, ['state', 'charts', 'check'], folder, event);
  web.site = filesOf(folder);
  const after = await onGitHub(web, ['live'], folder, event);
  return { ...before, after, folder };
}

describe('the daily job', () => {
  it('goes on from day to day with what the site has, also after a long pause', async () => {
    const web = fakeInternet();
    const start = web.clock.time;
    // Every day another book comes in on place 3, and all below it move one down.
    const chartOf = (day: number) => (place: number) =>
      place < 3 ? place : place < 3 + day ? 200 + day - (place - 3) : place - day;
    const days = [0, 1, 2, 3, 4, 5, 6, 7, 8, 21];
    for (const day of days) {
      web.clock.time = start + day * DAY_MS;
      web.chart = (country) => bestsellers(country, chartOf(day));
      const { output, folder } = await oneDay(web, day === 0 ? 'workflow_dispatch' : 'schedule');
      expect(output, `day ${day}`).toBe('');
      const { updated, known, books, climbing } = parseCharts(
        filesOf(folder).get('v1/charts/it.json')!,
      )!;
      expect(updated).toBe(new Date(web.clock.time).toISOString().slice(0, 10));
      // Compared is with a week ago, or what is nearest to it.
      expect(known, `day ${day}`).toBe(day === 21 ? 13 : Math.min(day, 7));
      expect(books[0]).toMatchObject({ rank: 1, days: day === 21 ? 1 : day + 1 });
      if (day === 0) continue;
      expect(books[1]!.was).toBe(2);
      // What came in since then, the highest first; the day after the compared one counts as well.
      const since = day < 4 || day === 21 ? known : known - 1;
      const newOnes = Array.from({ length: since }, (_, i) => `Story ${200 + day - i}`);
      expect(climbing.map((at) => books[at]!.title)).toEqual(newOnes);
    }
    const { charts } = JSON.parse(web.site.get('state/history.json')!) as {
      charts: Record<string, Record<string, string[]>>;
    };
    expect(Object.keys(charts)).toEqual(CHART_COUNTRIES);
    // The first day is three weeks ago now.
    for (const kept of Object.values(charts)) expect(Object.keys(kept)).toHaveLength(9);
  }, 20_000);

  it('takes the day on which it started for all files, also around midnight', async () => {
    const web = fakeInternet('2026-12-24T23:59:30Z');
    const { folder } = await oneDay(web);
    expect(new Date(web.clock.time).toISOString()).toMatch(/^2026-12-25T00:/);
    for (const [path, content] of filesOf(folder))
      if (path.startsWith('v1/')) expect(content, path).toContain('"updated":"2026-12-24"');
    expect(web.site.get('state/history.json')).not.toContain('2026-12-25');
  });

  it('reports a site that is empty, unless somebody started the job by hand', async () => {
    const byHand = await oneDay(fakeInternet(), 'workflow_dispatch');
    expect(byHand.output).toBe('');
    expect(byHand.summary).toContain('starts without a history');
    // The site is made anew all the same.
    const web = fakeInternet();
    expect((await oneDay(web)).output).toBe('problems=yes\n');
    expect(web.site.has('v1/charts/it.json')).toBe(true);
  });

  it('describes what it did, and what needs a look', async () => {
    const web = fakeInternet();
    web.instead.set('/fr/rss/', () => page(404));
    const { summary, output } = await oneDay(web, 'workflow_dispatch');
    expect(output).toBe('problems=yes\n');
    for (const line of [
      '### Charts of 2026-12-25',
      '- Countries: 38 of 39',
      '**Needs a look**\n\n- fr: there is no chart yet\n',
      '- fr (never): https://itunes.apple.com/fr/rss/toppaidebooks/limit=100/json: 0 books only',
      '- Trending: 30 works of 2026-12-25',
      '- All 40: ',
    ])
      expect(summary).toContain(line);
  });

  it('only mentions what the app can do without', async () => {
    const web = fakeInternet();
    delete web.siteHeaders.ETag;
    const { after } = await oneDay(web, 'workflow_dispatch');
    expect(after.summary).toContain('- The site sends no ETag: ');
    expect(after.output).toBe('');
  });

  it('does not take an unknown step for a success', async () => {
    const around = { ...fakeInternet(), env: {} };
    await expect(run('deploy', newFolder(), around)).rejects.toThrow('job.ts <step> <folder>');
  });
});

describe('plain Node', () => {
  it('runs the job without the packages of the project', async () => {
    const web = fakeInternet();
    const { folder } = await oneDay(web, 'workflow_dispatch');
    const elsewhere = newFolder();
    for (const path of ['scripts/discover', 'src/model/discover'])
      cpSync(path, join(elsewhere, path), { recursive: true });
    fill(elsewhere, [['package.json', '{"type":"module"}']]);
    const script = (name: string, ...args: string[]) =>
      spawnSync(process.execPath, [join('scripts', 'discover', name), ...args], {
        cwd: elsewhere,
        encoding: 'utf8',
      });
    const node = (...args: string[]) => script('job.ts', ...args);
    expect(script('catalogue.ts').stderr).toContain('Which folder?');
    const usage = node();
    expect(usage.stderr).toContain('<step> <folder>');
    expect(usage.status).toBe(1);
    const files = filesOf(folder);
    const check = node('check', folder);
    expect(check.stdout + check.stderr).toContain('- All 41: ');
    expect(check.status).toBe(0);
    expect(filesOf(folder)).toEqual(files);
  });
});
