// Writes /licences.json at build time (plans/phase-5a.md P5A-12): everything whose code or files
// are in the production output, with its licence text. The list is what the bundler loaded (the
// app and its workers), the parts of the service worker, and code that comes compiled or copied
// into something else. Texts are read, never written here: a missing one fails the build.
import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import type { Plugin, Rollup } from 'vite';
import type { LicenceData } from '../src/core/licences-data';

const TEXTS = join(import.meta.dirname, 'licence-texts');

/**
 * For packages published without a licence file: the file from their own repository. By version,
 * so that an update is looked at again.
 */
const SUPPLIED: Readonly<Record<string, string>> = {
  // https://github.com/woltapp/blurhash/blob/712a47f946b98c30097eb1ada086ea00b18681ec/License.md
  'blurhash@2.0.5': 'blurhash.txt',
};

/**
 * Code of others that is not a package of its own. `when`: the loaded module or package that
 * brings it in.
 */
const EMBEDDED = [
  {
    // Compiled into zxing-wasm's .wasm, whose package carries only its own licence.
    // https://github.com/zxing-cpp/zxing-cpp/blob/16f1d281f280700abb73ea14b16f6af197a98a09/LICENSE
    name: 'zxing-cpp',
    version: '16f1d281f280700abb73ea14b16f6af197a98a09',
    licence: 'Apache-2.0',
    file: 'zxing-cpp.txt',
    when: 'zxing-wasm',
  },
  {
    // The table in diacritic-map.ts (scripts/port-diacritic-map.mjs).
    // https://github.com/agilord/diacritic/blob/master/LICENSE
    name: 'diacritic (Dart package)',
    version: '0.1.6',
    licence: 'BSD-3-Clause',
    file: 'diacritic.txt',
    when: 'src/core/helpers/diacritic-map.ts',
  },
] as const;

/**
 * What the service worker and its registration are made of. The bundler never sees them: the
 * `workbox:` names in the generated files are checked against this list after the build.
 */
export const SERVICE_WORKER_PACKAGES: readonly string[] = [
  '@trickfilm400/rollup-plugin-off-main-thread', // the module loader in sw.js
  'vite-plugin-pwa', // registerSW.js
  'workbox-build', // the template of sw.js
  'workbox-core',
  'workbox-precaching',
  'workbox-routing',
  'workbox-strategies',
];

/** The package a module belongs to; also for the bundler's own helpers. */
export function packageOf(id: string, root: string): { name: string; dir: string } | null {
  const helper = /^\0(vite|rolldown)\//.exec(id)?.[1];
  if (helper) return { name: helper, dir: join(root, 'node_modules', helper) };
  const path = id.replace(/^\0/, '').split('?')[0]!.replaceAll('\\', '/');
  const match = /^(.*\/node_modules\/(@[^/]+\/[^/]+|[^@/][^/]*))\//.exec(path);
  return match ? { dir: match[1]!, name: match[2]! } : null;
}

const clean = (text: string) => text.replaceAll('\r\n', '\n').trimEnd();

const LICENCE_FILE = /^(licen[cs]e|copying)([-.][\w.-]*)?$/i;
const NOTICE_FILE = /^notice([-.][\w.-]*)?$/i;
const CODE_FILE = /\.([cm]?[jt]sx?|json|map)$/i;

export interface Entry {
  name: string;
  version: string;
  licence: string;
  texts: string[];
  notices: string[];
}

interface Manifest {
  name: string;
  version: string;
  license?: string | { type: string };
  licenses?: { type: string }[];
}

export function readPackage(dir: string): Entry {
  const json = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8')) as Manifest;
  const { name, version, license } = json;
  const licence =
    (typeof license === 'string' ? license : license?.type) ??
    json.licenses?.map((l) => l.type).join(' OR ') ??
    'unknown';
  const files = readdirSync(dir)
    .filter((file) => !CODE_FILE.test(file))
    .sort();
  const read = (pattern: RegExp) =>
    files.filter((f) => pattern.test(f)).map((f) => clean(readFileSync(join(dir, f), 'utf8')));
  let texts = read(LICENCE_FILE);
  const supplied = SUPPLIED[`${name}@${version}`];
  if (texts.length === 0 && supplied) texts = [clean(readFileSync(join(TEXTS, supplied), 'utf8'))];
  // Vite's file goes on with the licences of what Vite itself bundles, none of which the app
  // ships: its helpers are Vite's own code.
  if (name === 'vite')
    texts = texts.map((t) => clean(t.split('\n# Licenses of bundled dependencies')[0]!));
  return { name, version, licence, texts, notices: read(NOTICE_FILE) };
}

export function licenceData(entries: Entry[]): LicenceData {
  const missing = entries.filter((e) => e.texts.length === 0);
  if (missing.length > 0)
    throw new Error(
      `No licence text for ${missing.map((e) => `${e.name}@${e.version}`).join(', ')}. ` +
        "Add the file from the package's own repository to scripts/licence-texts and name it " +
        'in SUPPLIED (scripts/licences.ts).',
    );
  const texts: string[] = [];
  const index = (text: string) => {
    const found = texts.indexOf(text);
    return found >= 0 ? found : texts.push(text) - 1;
  };
  const packages = [...entries]
    .sort((a, b) => a.name.localeCompare(b.name, 'en') || a.version.localeCompare(b.version, 'en'))
    .map((e) => ({ ...e, texts: e.texts.map(index), notices: e.notices.map(index) }));
  return { packages, texts };
}

/** The `workbox-*` packages whose code a generated service worker file contains. */
export const workboxPackagesIn = (code: string): string[] => [
  ...new Set([...code.matchAll(/["'`]workbox:([a-z-]+):/g)].map((m) => `workbox-${m[1]}`)),
];

/** Every entry for the loaded modules `ids`. */
export async function collectLicences(ids: Iterable<string>, root: string): Promise<LicenceData> {
  const dirs = new Map<string, string>(); // directory -> package name
  const loaded = [...ids];
  for (const id of loaded) {
    const found = packageOf(id, root);
    if (found) dirs.set(found.dir, found.name);
  }
  for (const name of SERVICE_WORKER_PACKAGES) dirs.set(join(root, 'node_modules', name), name);
  // The same version installed twice is listed once.
  const entries = new Map<string, Entry>();
  for (const dir of dirs.keys()) {
    const entry = readPackage(dir);
    entries.set(`${entry.name}@${entry.version}`, entry);
  }
  const names = new Set(dirs.values());
  for (const { name, version, licence, file, when } of EMBEDDED) {
    if (!names.has(when) && !loaded.some((id) => id.replaceAll('\\', '/').endsWith(`/${when}`)))
      continue;
    const text = clean(readFileSync(join(TEXTS, file), 'utf8'));
    entries.set(name, { name, version, licence, texts: [text], notices: [] });
  }
  if (names.has('zxing-wasm')) {
    const { ZXING_CPP_COMMIT } = await import('zxing-wasm/reader');
    const listed = EMBEDDED[0].version;
    if (ZXING_CPP_COMMIT !== listed)
      throw new Error(
        `zxing-wasm now builds zxing-cpp ${ZXING_CPP_COMMIT}, not ${listed}: check its ` +
          'licence and NOTICE files and update EMBEDDED (scripts/licences.ts).',
      );
  }
  return licenceData([...entries.values()]);
}

/** The graph, and the chunks' own lists: the bundler's runtime helpers are only in those. */
function addModules(ids: Set<string>, context: Rollup.PluginContext, bundle: Rollup.OutputBundle) {
  for (const id of context.getModuleIds()) ids.add(id);
  for (const file of Object.values(bundle))
    if (file.type === 'chunk') for (const id of file.moduleIds) ids.add(id);
}

/** `app` goes among the plugins, after the PWA one; `worker()` among the workers' plugins. */
export function licences(): { app: Plugin; worker: () => Plugin } {
  const ids = new Set<string>();
  let root = '';
  let outDir = '';
  return {
    app: {
      name: 'bookshelf-licences',
      apply: 'build',
      configResolved(config) {
        root = config.root;
        outDir = resolve(config.root, config.build.outDir);
      },
      buildStart: () => ids.clear(),
      // The workers are built while the app is, so their modules are all in by now.
      async generateBundle(_, bundle) {
        addModules(ids, this, bundle);
        try {
          const source = JSON.stringify(await collectLicences(ids, root));
          this.emitFile({ type: 'asset', fileName: 'licences.json', source });
        } catch (error) {
          this.error(error instanceof Error ? error.message : String(error));
        }
      },
      // After the PWA plugin has written the service worker.
      closeBundle: {
        order: 'post',
        sequential: true,
        handler(error) {
          if (error) return;
          const unlisted = readdirSync(outDir)
            .filter((f) => /^(sw|workbox-[\w-]+)\.js$/.test(f))
            .flatMap((f) => workboxPackagesIn(readFileSync(join(outDir, f), 'utf8')))
            .filter((name) => !SERVICE_WORKER_PACKAGES.includes(name));
          if (unlisted.length > 0)
            this.error(
              `The service worker holds ${[...new Set(unlisted)].join(', ')}: add to ` +
                'SERVICE_WORKER_PACKAGES (scripts/licences.ts).',
            );
        },
      },
    },
    worker: () => ({
      name: 'bookshelf-licences-worker',
      generateBundle(_, bundle) {
        addModules(ids, this, bundle);
      },
    }),
  };
}
