// Makes v1/books.json, the books that Discover knows, and keeps in state/catalogue.json what it
// learned for the next time:
//
//   node scripts/discover/catalogue.ts <folder> [--kept <folder>] [--leave-out <readers>]
//                                           [--minutes <minutes>] [--anyway] [--when-due]
//                                           [--titles-at-once]
//
//   --kept       keeps every answer of the sources in this folder, and asks nothing twice
//   --leave-out  learns without so many readers and writes their ratings to <folder>/readers.json,
//                to measure how well the suggestions fit them
//   --minutes    after so many minutes, by default 90, it asks nothing more that can wait for the
//                next run, and finishes in a few minutes
//   --anyway     replaces the file even when the new one has much less in it
//   --when-due   does nothing when this month has a catalogue that is as good as complete
//   --titles-at-once  shows new titles that only one source has without the wait of a month: for a
//                file with gaps that is finished now and that somebody reads
//
// It needs no packages: Node 22 runs it as it is.
import {
  appendFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { parseCatalogue } from '../../src/model/discover/catalogue.ts';
import { buildCatalogue, type Services } from './build.ts';
import { politeClient } from './http.ts';
import { keeping } from './kept.ts';
import { OPEN_LIBRARY_EVERY_MS } from './open-library.ts';
import { ratedWorks } from './rated-works.ts';
import { describeCatalogue, lossesOf } from './report.ts';
import { isCatalogueDue, readState, stateText } from './state.ts';
import { WIKIDATA_EVERY_MS } from './wikidata.ts';

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    kept: { type: 'string' },
    'leave-out': { type: 'string', default: '0' },
    minutes: { type: 'string', default: '90' },
    anyway: { type: 'boolean', default: false },
    'when-due': { type: 'boolean', default: false },
    'titles-at-once': { type: 'boolean', default: false },
  },
});
const [folder] = positionals;
if (folder === undefined)
  throw new Error('Which folder? node scripts/discover/catalogue.ts <folder>');

const read = (path: string) => (existsSync(path) ? readFileSync(path, 'utf8') : null);
/** The folder is published as it is: it must never hold half a file, so that lies beside it. */
function write(path: string, text: string): void {
  mkdirSync(dirname(path), { recursive: true });
  const part = `${resolve(folder!)}.part`;
  try {
    writeFileSync(part, text);
    renameSync(part, path);
  } finally {
    rmSync(part, { force: true });
  }
}

/** GitHub's page of the run. */
function toSummary(text: string): void {
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${text}\n`);
}

/** The addresses of questions are pages long. */
const shortened = (text: string) =>
  text.replace(/https?:\S{200,}?(?=:? |$)/g, (url) => `${url.slice(0, 200)}…`);
const client = (everyMs: number, timeoutMs: number, tries?: number) => {
  const polite = politeClient({
    everyMs,
    timeoutMs,
    ...(tries === undefined ? {} : { tries }),
    log: (line) => console.log(shortened(line)),
  });
  return values.kept === undefined ? polite : keeping(polite, values.kept);
};
const services: Services = {
  goodbooks: client(200, 120_000),
  // What fails is asked again later, and in smaller parts: that helps more than many tries.
  openLibrary: client(OPEN_LIBRARY_EVERY_MS, 60_000, 3),
  wikidata: client(WIKIDATA_EVERY_MS, 90_000),
};

const [booksFile, stateFile] = [
  join(folder, 'v1/books.json'),
  join(folder, 'state/catalogue.json'),
];
const before = parseCatalogue(read(booksFile) ?? '');
const state = readState(read(stateFile));
const today = new Date().toISOString().slice(0, 10);
if (values['when-due'] && !isCatalogueDue(before?.made ?? null, state, today)) {
  console.log(`The catalogue of ${before!.made} stays`);
  process.exit();
}
try {
  const built = await buildCatalogue(services, state, {
    today,
    readersLeftOut: Number(values['leave-out']),
    minutes: Number(values.minutes),
    pairs: ratedWorks(),
    before,
    titlesAtOnce: values['titles-at-once'],
    log: (line) => {
      console.log(line);
      // GitHub stops a step that takes too long, and `finally` is not run then.
      write(stateFile, stateText(state));
    },
  });
  const report = describeCatalogue(built.catalogue, built, before);
  console.log(report);
  toSummary(report);
  const text = JSON.stringify(built.catalogue);
  if (parseCatalogue(text) === null) throw new Error('The app would refuse the new catalogue');
  const losses = before === null || values.anyway ? [] : lossesOf(before, built.catalogue);
  if (losses.length > 0)
    throw new Error(
      `The new catalogue has much less in it, so the old one stays:\n${losses.join('\n')}`,
    );
  write(booksFile, text);
  state.made = today;
  state.open = built.open;
  if (built.readers.length > 0) write(join(folder, 'readers.json'), JSON.stringify(built.readers));
} catch (error) {
  toSummary(
    `**No new catalogue**\n\n${shortened(error instanceof Error ? error.message : String(error))}`,
  );
  throw error;
} finally {
  // What was learned is right even if something failed afterwards: the next run asks less.
  write(stateFile, stateText(state));
}
const { maxRSS } = process.resourceUsage();
console.log(
  `${Math.round(performance.now() / 1000)} s, at most ${Math.round(maxRSS / 1000)} MB of memory`,
);
