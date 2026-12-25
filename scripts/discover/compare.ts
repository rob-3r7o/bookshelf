// What is different in two files books.json, for somebody to read before the app shows the new one:
//
//   node scripts/discover/compare.ts <old books.json> <new books.json>
//
// No Dart counterpart.
import { readFileSync } from 'node:fs';
import { parseCatalogue } from '../../src/model/discover/catalogue.ts';
import { differencesOf } from './report.ts';

const read = (path: string | undefined) => {
  const catalogue = path === undefined ? null : parseCatalogue(readFileSync(path, 'utf8'));
  if (catalogue === null) throw new Error(`${path ?? 'Nothing'}: not a catalogue`);
  return catalogue;
};
const [before, after] = [read(process.argv[2]), read(process.argv[3])];
const differences = Object.entries(differencesOf(before, after));
console.log(`${before.work.length} books, now ${after.work.length}`);
for (const [name, lines] of differences) console.log(`${name}: ${lines.length}`);
for (const [name, lines] of differences)
  if (lines.length > 0) console.log(`\n== ${name}: ${lines.length}\n${lines.join('\n')}`);
