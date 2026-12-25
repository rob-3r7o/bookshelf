// The daily job that makes the data site of Discover (.github/workflows/discover-data.yml):
// README.md in this folder says how to try it.
import process from 'node:process';
import { systemClock } from './http.ts';
import { run, USAGE } from './steps.ts';

const [, , step = '', folder] = process.argv;
try {
  if (folder === undefined) throw new Error(USAGE);
  await run(step, folder, { fetch, clock: systemClock, log: console.log, env: process.env });
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
}
