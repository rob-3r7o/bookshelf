// npx vite build --manifest | node scripts/check-statistics-budget.mjs
// Compare Vite's own decimal gzip kB to its P4-3 baseline. Node zlib produces
// different sizes. Count shared static dependencies once across both routes.
import { readFileSync } from 'node:fs';
import { stripVTControlCharacters } from 'node:util';
import { strict as assert } from 'node:assert';
import console from 'node:console';

const report = stripVTControlCharacters(readFileSync(0, 'utf8'));
const manifest = JSON.parse(readFileSync('dist/.vite/manifest.json', 'utf8'));
const sw = readFileSync('dist/sw.js', 'utf8');
const counted = new Set();
function gzipBytes(key) {
  const { file, imports = [], css = [] } = manifest[key];
  if (counted.has(file)) return 0;
  counted.add(file);
  for (const asset of [file, ...css])
    assert(sw.includes(asset), 'Missing precache entry for ' + asset);
  const line = report.split('\n').find((row) => row.includes(file));
  const size = line?.match(/gzip:\s*([\d.]+) kB/);
  assert(size, 'No Vite gzip measurement for ' + file);
  return Math.round(Number(size[1]) * 1000) + imports.reduce((n, dep) => n + gzipBytes(dep), 0);
}
const initial = gzipBytes('index.html');
const baseline = 324170; // P4-3 original initial JavaScript, 324.17 kB gzip
const screen = 'src/ui/statistics-screen/statistics-screen.tsx';
// The Statistics screen itself is lazy since Phase 9; the charts load after it.
const lazy = [
  ['index.html', screen],
  [screen, 'src/ui/statistics-screen/widgets/read-stats-by-month.tsx'],
  ['index.html', 'src/ui/year-summary-screen/year-summary-screen.tsx'],
].reduce((n, [from, key]) => {
  assert(manifest[from].dynamicImports.includes(key), key + ' must remain lazy');
  assert(!counted.has(manifest[key].file), key + ' loaded eagerly');
  return n + gzipBytes(key);
}, 0);
console.log({ baseline, initial, growth: initial - baseline, lazy });
assert(initial - baseline <= 10000, 'Initial JavaScript grew by more than 10 kB gzip');
assert(lazy <= 150000, 'Lazy statistics JavaScript exceeds 150 kB gzip');
