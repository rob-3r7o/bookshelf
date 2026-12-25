// Which work of Open Library each rated book is. The ratings are of 2017 and stay as they are, so what
// earlier runs have found need not be found again: rated-works.csv has a pair a line. To write it
// from what the builder has learned since:
//
//   node scripts/discover/rated-works.ts <folder>/state/catalogue.json
//
// No Dart counterpart.
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { readState } from './state.ts';

const FILE = new URL('./rated-works.csv', import.meta.url);
const HEAD = 'book,work';

/** Sorted by the number in the ratings; without the books that were looked for in vain. */
export const pairsText = (works: ReadonlyMap<number, number>): string =>
  `${[
    HEAD,
    ...[...works]
      .filter(([, work]) => work > 0)
      .sort(([a], [b]) => a - b)
      .map((pair) => pair.join(',')),
  ].join('\n')}\n`;

export function readPairs(text: string): Map<number, number> {
  const [head, ...lines] = text.trimEnd().split('\n');
  if (head !== HEAD) throw new Error('rated-works.csv has another first line');
  return new Map(
    lines.map((line) => {
      const pair = /^([1-9]\d*),([1-9]\d*)$/.exec(line);
      if (pair === null) throw new Error(`rated-works.csv: "${line}" is no pair`);
      return [Number(pair[1]), Number(pair[2])];
    }),
  );
}

export const ratedWorks = (): Map<number, number> => readPairs(readFileSync(FILE, 'utf8'));

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { works } = readState(readFileSync(process.argv[2] ?? '', 'utf8'));
  // An unusable state is read as an empty one.
  if (works.size === 0) throw new Error('Nothing is known there: the file stays as it was');
  writeFileSync(FILE, pairsText(works));
  console.log(`${readPairs(pairsText(works)).size} works of rated books`);
}
