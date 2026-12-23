// Writes src/core/i18n/languages/*.json from Openreads' translations (../openreads): only the keys
// that en.ts has, without empty values. Languages with almost no texts are left out.
// Run it after adding an upstream key to en.ts: node scripts/languages.mjs
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const upstreamDir = path.resolve(root, '../openreads/assets/translations');
export const outDir = path.join(root, 'src/core/i18n/languages');
/** A language needs this share of the texts to be offered. */
export const MIN_SHARE = 0.05;

const read = (file) => JSON.parse(readFileSync(file, 'utf8'));

/** `{ 'it-IT': { key: text } }` for every language worth offering. `keys`: the upstream keys of en.ts. */
export function buildLanguages(keys) {
  const languages = {};
  for (const file of readdirSync(upstreamDir).sort()) {
    const tag = path.basename(file, '.json');
    if (!file.endsWith('.json') || tag === 'en-US') continue;
    const all = read(path.join(upstreamDir, file));
    const texts = {};
    for (const key of keys) {
      const value = all[key];
      if (typeof value === 'string' ? value.trim() !== '' : value) texts[key] = value;
    }
    if (Object.keys(texts).length >= keys.length * MIN_SHARE) languages[tag] = texts;
  }
  return languages;
}

export const toJson = (texts) => `${JSON.stringify(texts, null, 2)}\n`;

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  if (!existsSync(upstreamDir))
    throw new Error(`Openreads' translations not found: ${upstreamDir}`);
  const { en } = await import('../src/core/i18n/en.ts');
  const keys = Object.keys(en).filter((key) => !key.startsWith('bookshelf_'));
  const languages = buildLanguages(keys);
  rmSync(outDir, { recursive: true, force: true });
  mkdirSync(outDir, { recursive: true });
  for (const [tag, texts] of Object.entries(languages))
    writeFileSync(path.join(outDir, `${tag}.json`), toJson(texts));
  process.stdout.write(`${Object.keys(languages).length} languages, ${keys.length} keys\n`);
}
