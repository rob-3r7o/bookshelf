// The folder that is published as the data site, and the site itself: reads back what was published
// last, checks everything before it goes out, and looks at the site afterwards. The site is the only
// place where yesterday's data is, so whatever is wrong with it ends the job before a deployment.
import { createHash } from 'node:crypto';
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { dirname, join, sep } from 'node:path';
import { gzipSync } from 'node:zlib';
import { parseCatalogue } from '../../src/model/discover/catalogue.ts';
import { isDay, parseCharts } from '../../src/model/discover/charts.ts';
import { CHART_COUNTRIES, isChartCountry } from '../../src/model/discover/countries.ts';
import { parseTrending } from '../../src/model/discover/trending.ts';
import { parseHistory } from './history.ts';
import type { Clock, Polite } from './http.ts';

export const SITE = 'https://data.bookshelf-1ep.pages.dev';

export const CATALOGUE = 'v1/books.json';
export const TRENDING = 'v1/trending.json';
export const HISTORY = 'state/history.json';
export const chartsOf = (country: string) => `v1/charts/${country}.json`;

/** What the site consists of: `check` writes it, the next run reads the files by it. */
const FILE_LIST = 'state/files.json';
const FILE_LIST_FORMAT = 1;
const PAGES = join(import.meta.dirname, 'pages');

interface FileList {
  format: typeof FILE_LIST_FORMAT;
  updated: string;
  /** SHA-256 of every file under v1/ and state/, but this one. */
  files: Record<string, string>;
}

/** Below v1/ or state/, and nothing that could lead out of the folder. */
const isSafePath = (path: string) => /^(?:v1|state)(?:\/[\w-][\w.-]*)+$/.test(path);
const hashOf = (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex');

function parseFileList(text: string): FileList | null {
  try {
    const list = JSON.parse(text) as Partial<FileList> | null;
    return list?.format === FILE_LIST_FORMAT &&
      isDay(list.updated) &&
      typeof list.files === 'object' &&
      Object.entries(list.files).every(
        ([path, hash]) => isSafePath(path) && /^[\da-f]{64}$/.test(hash),
      )
      ? (list as FileList)
      : null;
  } catch {
    return null;
  }
}

export const readText = (folder: string, path: string): string | null => {
  const file = join(folder, path);
  return existsSync(file) ? readFileSync(file, 'utf8') : null;
};

export function writeFile(folder: string, path: string, content: string | Uint8Array): void {
  const file = join(folder, path);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, content);
}

/** The files under v1/ and state/, in order. */
function filesIn(folder: string): string[] {
  return ['v1', 'state']
    .filter((name) => existsSync(join(folder, name)))
    .flatMap((name) =>
      readdirSync(join(folder, name), { recursive: true, withFileTypes: true })
        .filter((entry) => entry.isFile())
        .map((entry) => join(entry.parentPath, entry.name).slice(join(folder, sep).length)),
    )
    .map((path) => path.split(sep).join('/'))
    .sort();
}

/**
 * Fills the folder with what the site has. False when the site has nothing at all: the first run.
 * Rejects when anything is missing, unreadable or not what was published.
 */
export async function readBack(site: Polite, folder: string): Promise<boolean> {
  if (existsSync(folder) && readdirSync(folder).length > 0)
    throw new Error(`${folder} is not empty: old files in it would be published`);
  mkdirSync(folder, { recursive: true });
  const text = await site.text(`${SITE}/${FILE_LIST}`);
  if (text === null) {
    // Only when nothing else is there either is it the first run, and not a loss.
    for (const path of ['', HISTORY, chartsOf('it'), chartsOf('us'), TRENDING, CATALOGUE])
      if ((await site.bytes(`${SITE}/${path}`)) !== null)
        throw new Error(`The site has /${path} but no list of its files`);
    return false;
  }
  const list = parseFileList(text);
  if (list === null) throw new Error(`The site's ${FILE_LIST} cannot be read`);
  for (const [path, hash] of Object.entries(list.files)) {
    // A country that the app does not offer any more.
    const country = /^v1\/charts\/(\w+)\.json$/.exec(path)?.[1];
    if (country !== undefined && !isChartCountry(country)) continue;
    const bytes = await site.bytes(`${SITE}/${path}`);
    if (bytes === null) throw new Error(`The site has lost ${path}`);
    if (hashOf(bytes) !== hash) throw new Error(`The site's ${path} is not what was published`);
    writeFile(folder, path, bytes);
  }
  return true;
}

/** Why the file must not go out; null when it may. */
function faultOf(path: string, text: string): string | null {
  const refused = (parsed: unknown) => (parsed === null ? 'the app would refuse it' : null);
  const country = /^v1\/charts\/(\w+)\.json$/.exec(path)?.[1];
  if (country !== undefined) {
    const charts = parseCharts(text);
    return charts !== null && charts.country !== country
      ? `it is about ${charts.country}`
      : refused(charts);
  }
  if (path === TRENDING) return refused(parseTrending(text));
  if (path === CATALOGUE) return refused(parseCatalogue(text));
  if (path === HISTORY)
    return parseHistory(text) === null ? 'the next run could not read it' : null;
  // The other steps of the job may keep what they need there.
  if (path.startsWith('state/') && isSafePath(path)) return null;
  return 'nobody knows what it is';
}

export interface FileSize {
  path: string;
  bytes: number;
  /** As it is sent. */
  packed: number;
}

/** Checks every file, then adds the pages and the list of the files: only now may the folder go out. */
export function seal(folder: string, leastCountries: number): FileSize[] {
  rmSync(join(folder, FILE_LIST), { force: true });
  const files = filesIn(folder);
  const faults = files.flatMap((path) => {
    const fault = faultOf(path, readFileSync(join(folder, path), 'utf8'));
    return fault === null ? [] : [`${path}: ${fault}`];
  });
  const countries = CHART_COUNTRIES.filter((country) => files.includes(chartsOf(country)));
  if (countries.length < leastCountries)
    faults.push(`charts of ${countries.length} countries only`);
  if (!files.includes(HISTORY)) faults.push(`${HISTORY} is missing`);
  if (faults.length > 0) throw new Error(`Nothing may be published:\n${faults.join('\n')}`);

  for (const page of readdirSync(PAGES)) copyFileSync(join(PAGES, page), join(folder, page));
  const contents = files.map((path) => ({ path, bytes: readFileSync(join(folder, path)) }));
  const days = countries.map(
    (country) => parseCharts(readText(folder, chartsOf(country))!)!.updated,
  );
  const list: FileList = {
    format: FILE_LIST_FORMAT,
    updated: days.reduce((last, day) => (day > last ? day : last)),
    files: Object.fromEntries(contents.map(({ path, bytes }) => [path, hashOf(bytes)])),
  };
  writeFile(folder, FILE_LIST, JSON.stringify(list));
  return contents.map(({ path, bytes }) => ({
    path,
    bytes: bytes.length,
    packed: gzipSync(bytes, { level: 6 }).length,
  }));
}

/** What the app and the next run need of the site; null when all of it is right. */
async function wrongAt(site: Polite, folder: string, headers: () => Headers) {
  const text = readText(folder, FILE_LIST);
  const list = text === null ? null : parseFileList(text);
  if (list === null) throw new Error(`${folder} was not checked: run "check" first`);
  if ((await site.text(`${SITE}/${FILE_LIST}`)) !== text) return 'it still has other files';
  for (const [path, hash] of Object.entries(list.files)) {
    const bytes = await site.bytes(`${SITE}/${path}`);
    if (bytes === null || hashOf(bytes) !== hash) return `${path} is another one`;
    if (path.startsWith('v1/') && headers().get('Access-Control-Allow-Origin') !== '*')
      return `browsers may not read ${path}`;
  }
  // The first run is told by this, and the app would take a page for data.
  if ((await site.bytes(`${SITE}/v1/charts/none.json`)) !== null)
    return 'it has an answer for addresses that do not exist';
  return (await site.text(`${SITE}/`))?.includes('Bookshelf') ? null : 'the start page is missing';
}

/**
 * Whether the app can find out that a file has not changed: it asks for the headers of the catalogue
 * before it loads it again, and may read only those that pages/_headers names.
 */
async function withoutETag(site: Polite, headers: () => Headers): Promise<string[]> {
  if ((await site.bytes(`${SITE}/${TRENDING}`, { method: 'HEAD' })) === null) return [];
  const exposed = headers().get('Access-Control-Expose-Headers') ?? '';
  return [
    ...(headers().has('ETag') ? [] : ['The site sends no ETag']),
    ...(/(?:^|,)\s*etag\s*(?:,|$)/i.test(exposed) ? [] : ['Browsers may not read the ETag']),
  ].map((fault) => `${fault}: the app loads the catalogue again every week`);
}

/**
 * Waits until the site serves exactly the files of the folder; rejects after a few minutes. Gives
 * what is not as it should be, but does no harm.
 */
export async function waitUntilLive(
  site: Polite,
  folder: string,
  /** Of the last answer. */
  headers: () => Headers,
  clock: Clock,
  log: (line: string) => void,
): Promise<string[]> {
  const tries = 12;
  for (let n = 1; n <= tries; n++) {
    const wrong = await wrongAt(site, folder, headers);
    if (wrong === null) return withoutETag(site, headers);
    log(`Not yet (${n} of ${tries}): ${wrong}`);
    if (n < tries) await clock.sleep(15_000);
  }
  throw new Error(`${SITE} does not serve the files of today`);
}
