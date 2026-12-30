// The steps of the daily job, and what they tell GitHub. job.ts starts them.
import { appendFileSync } from 'node:fs';
import { CHART_COUNTRIES } from '../../src/model/discover/countries.ts';
import { dayOf } from './history.ts';
import { politeClient, type Clock } from './http.ts';
import { LEAST_COUNTRIES, renew, type Report } from './renew.ts';
import { readBack, seal, SITE, waitUntilLive, type FileSize } from './site.ts';

export const USAGE = `node scripts/discover/job.ts <step> <folder>
  state   fills the empty folder with what the site has now
  charts  fetches the charts and the trending list and renews their files
  check   checks all files and adds the pages: after this the folder may be published
  live    waits until the site serves the files of the folder
  all     state, charts and check: everything but publishing`;

export interface Surroundings {
  fetch: typeof fetch;
  clock: Clock;
  log: (line: string) => void;
  /** `process.env`: what GitHub says about the run, and where it wants the answers. */
  env: Readonly<Record<string, string | undefined>>;
}

const kB = (bytes: number) => `${(bytes / 1000).toFixed(bytes < 10_000 ? 1 : 0)} kB`;
const share = (part: number, whole: number) =>
  whole === 0 ? 'none' : `${((part / whole) * 100).toFixed(0)}%`;

/** Markdown for GitHub's page of the run. No titles: whatever is in them would be formatted. */
function describe({
  today,
  renewed,
  kept,
  charts,
  world,
  trending,
  notes,
  problems,
}: Report): string {
  const books = charts.flatMap((file) => file.books);
  const having = (key: 'cover' | 'isbn' | 'work') =>
    share(books.filter((book) => book[key] !== undefined).length, books.length);
  const known = charts.map((file) => file.known);
  const list = (title: string, lines: readonly string[]) =>
    lines.length === 0 ? '' : `\n**${title}**\n\n${lines.map((line) => `- ${line}\n`).join('')}`;
  return (
    `### Charts of ${today}\n\n` +
    `- Countries: ${renewed.length} of ${CHART_COUNTRIES.length}\n` +
    `- Books: ${books.length}, with cover ${having('cover')}, ISBN ${having('isbn')}, ` +
    `in the catalogue ${having('work')}\n` +
    `- All the world: ${world.books.length} books, ${world.climbing.length} climbing\n` +
    `- Climbing: ${charts.reduce((sum, file) => sum + file.climbing.length, 0)} books, ` +
    `compared with ${Math.min(...known)} to ${Math.max(...known)} days ago\n` +
    `- Trending: ${trending === null ? 'none' : `${trending.works.length} works of ${trending.updated}`}\n` +
    list('Needs a look', problems) +
    list(
      'Kept from an earlier day',
      kept.map(({ country, updated, reason }) => `${country} (${updated ?? 'never'}): ${reason}`),
    ) +
    list('Notes', notes)
  );
}

function describeFiles(files: readonly FileSize[]): string {
  const total = (key: 'bytes' | 'packed') => files.reduce((sum, file) => sum + file[key], 0);
  const largest = [...files].sort((a, b) => b.packed - a.packed).slice(0, 5);
  return (
    `### Files\n\n- All ${files.length}: ${kB(total('bytes'))}, compressed ${kB(total('packed'))}\n` +
    largest
      .map(({ path, bytes, packed }) => `- ${path}: ${kB(bytes)}, compressed ${kB(packed)}\n`)
      .join('')
  );
}

export async function run(step: string, folder: string, around: Surroundings): Promise<void> {
  const { clock, log, env } = around;
  const client = (everyMs: number, send = around.fetch) =>
    politeClient({ everyMs, fetch: send, clock, log });
  const tell = (markdown: string) => {
    log(markdown);
    if (env.GITHUB_STEP_SUMMARY) appendFileSync(env.GITHUB_STEP_SUMMARY, `${markdown}\n`);
  };
  /** The workflow goes on and publishes, but ends as failed: a warning would be seen by nobody. */
  const needsALook = (problems: readonly string[]) => {
    if (problems.length > 0 && env.GITHUB_OUTPUT)
      appendFileSync(env.GITHUB_OUTPUT, 'problems=yes\n');
  };

  switch (step) {
    case 'state': {
      const found = await readBack(client(50), folder);
      if (found) return log(`Read back from ${SITE}`);
      // Somebody who starts the job for the first time is there and knows. On any other day the site
      // only seems to be empty, and a new one would take the place of its history and catalogue.
      if (env.GITHUB_EVENT_NAME === 'schedule')
        throw new Error(`${SITE} seems to be empty. To make it anew, start the workflow by hand`);
      const what = 'this run starts without a history and without a catalogue';
      return tell(`### A first run\n\n${SITE} was empty: ${what}.`);
    }
    case 'charts': {
      // One day for all files, also when midnight comes in between.
      const today = dayOf(clock.now());
      const report = await renew(folder, today, { apple: client(350), openLibrary: client(1000) });
      tell(describe(report));
      return needsALook(report.problems);
    }
    case 'check':
      return tell(describeFiles(seal(folder, LEAST_COUNTRIES)));
    case 'live': {
      let headers = new Headers();
      const site = client(50, async (input, init) => {
        const answer = await around.fetch(input, init);
        headers = answer.headers;
        return answer;
      });
      const warnings = await waitUntilLive(site, folder, () => headers, clock, log);
      if (warnings.length > 0)
        tell(`### The site\n\n${warnings.map((line) => `- ${line}\n`).join('')}`);
      return log(`${SITE} serves the files of ${folder}`);
    }
    case 'all':
      for (const each of ['state', 'charts', 'check']) await run(each, folder, around);
      return;
    default:
      throw new Error(USAGE);
  }
}
