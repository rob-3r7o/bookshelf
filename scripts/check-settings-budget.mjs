// VITE_DEV_TOOLS= npx vite build --manifest | node scripts/check-settings-budget.mjs
// Phase 5A, contract 11: initial JavaScript grows by at most 12 kB gzip over `main`, and licence
// texts and fonts are never in the initial load. Sizes are Vite's own decimal gzip kB, as in
// check-statistics-budget.mjs.
// The baseline is `main` before Phase 5A (314c688), built by the same command and summed by the
// same rule. To measure it again, run this on a build of that commit: it prints `initial` first.
// The book form, part of the first script on `main`, is now a chunk fetched right after the start
// (app-routes.tsx). It is not initial JavaScript; its size is printed too, so that it stays seen.
import { readFileSync } from 'node:fs';
import { stripVTControlCharacters } from 'node:util';
import { strict as assert } from 'node:assert';
import console from 'node:console';

const BASELINE = 330810;
const LIMIT = 12000;

const report = stripVTControlCharacters(readFileSync(0, 'utf8'));
const manifest = JSON.parse(readFileSync('dist/.vite/manifest.json', 'utf8'));

/** The entry and everything it imports statically: what is fetched before the app starts. */
function closure(key, keys = new Set()) {
  if (keys.has(key)) return keys;
  keys.add(key);
  for (const dep of manifest[key].imports ?? []) closure(dep, keys);
  return keys;
}
const initialKeys = closure('index.html');
const chunks = [...initialKeys].map((key) => manifest[key]);

const gzipBytes = (keys) =>
  [...keys].reduce((sum, key) => {
    const { file } = manifest[key];
    const size = report
      .split('\n')
      .find((row) => row.includes(file))
      ?.match(/gzip:\s*([\d.]+) kB/);
    assert(size, 'No Vite gzip measurement for ' + file);
    return sum + Math.round(Number(size[1]) * 1000);
  }, 0);
const initial = gzipBytes(initialKeys);
const form = manifest['src/ui/add-book-screen/add-book-screen.tsx'];
const bookForm = form
  ? gzipBytes(
      [...closure('src/ui/add-book-screen/add-book-screen.tsx')].filter((k) => !initialKeys.has(k)),
    )
  : 0; // on `main` it is in the first script
console.log({ baseline: BASELINE, initial, growth: initial - BASELINE, bookForm });
assert(initial - BASELINE <= LIMIT, 'Initial JavaScript grew by more than 12 kB gzip');

// Loaded when first needed: the screens under Settings, the fonts, the restore and zip code.
for (const key of [
  'src/ui/settings-screen/set-book-lists-order-screen.tsx',
  'src/ui/settings-screen/set-default-book-tags-screen.tsx',
  'src/ui/settings-screen/download-missing-covers-screen.tsx',
  'src/ui/settings-screen/settings-backup-screen.tsx',
  'src/ui/settings-screen/settings-apperance-screen.tsx',
  'src/ui/settings-screen/settings-accent-screen.tsx',
  'src/ui/settings-screen/settings-licences-screen.tsx',
  'src/ui/settings-screen/account-pages.ts',
  'src/core/themes/font-loader.ts',
  'src/core/helpers/backup/backup-import.ts',
  'src/core/helpers/backup/backup-export.ts',
]) {
  // Code that several chunks share has no entry under its source, only a file with its name.
  const name = key.match(/([^/]+)\.tsx?$/)[1];
  const chunk = manifest[key]?.isDynamicEntry
    ? key
    : Object.keys(manifest).find((k) => k.startsWith('_') && manifest[k].name === name);
  assert(chunk, key + ' must remain a chunk of its own');
  assert(!initialKeys.has(chunk), key + ' loaded eagerly');
}

const firstLoad = ['index.html', ...chunks.flatMap(({ file, css = [] }) => [file, ...css])];
for (const file of firstLoad) {
  const text = readFileSync('dist/' + file, 'utf8');
  for (const word of ['.woff', 'SIL OPEN FONT LICENSE', 'Permission is hereby granted'])
    assert(!text.includes(word), `${file} has "${word}"`);
}
// Not precached either: a font is stored when it is chosen (contract 3).
assert(!readFileSync('dist/sw.js', 'utf8').includes('.woff2"'), 'A font is precached');
