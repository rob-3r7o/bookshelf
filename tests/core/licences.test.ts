// P5A-12: how the licence list is put together at build time (scripts/licences.ts).
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import pkg from '../../package.json';
import {
  collectLicences,
  licenceData,
  packageOf,
  readPackage,
  SERVICE_WORKER_PACKAGES,
  workboxPackagesIn,
  type Entry,
} from '../../scripts/licences';

const root = process.cwd();
let tmp: string;
beforeAll(async () => (tmp = await mkdtemp(join(tmpdir(), 'bookshelf-licences-'))));
afterAll(() => rm(tmp, { recursive: true, force: true }));

async function fakePackage(name: string, files: Record<string, string>, json: object = {}) {
  const dir = join(tmp, name);
  await mkdir(dir, { recursive: true });
  const manifest = { name, version: '1.0.0', license: 'MIT', ...json };
  await writeFile(join(dir, 'package.json'), JSON.stringify(manifest));
  for (const [file, text] of Object.entries(files)) await writeFile(join(dir, file), text);
  return dir;
}

const entry = (name: string, text: string | null, notices: string[] = []): Entry => ({
  name,
  version: '1.0.0',
  licence: 'MIT',
  texts: text === null ? [] : [text],
  notices,
});

describe('which package a module belongs to', () => {
  it('takes the innermost node_modules, scoped names and queries included', () => {
    expect(packageOf('/p/node_modules/a/node_modules/b/x.js', '/p')).toEqual({
      name: 'b',
      dir: '/p/node_modules/a/node_modules/b',
    });
    expect(packageOf('/p/node_modules/@fontsource/lato/files/l.woff2?url', '/p')?.name).toBe(
      '@fontsource/lato',
    );
    expect(packageOf('\0/p/node_modules/react/index.js?commonjs-proxy', '/p')?.name).toBe('react');
  });

  it("knows the bundler's helpers, and leaves the app's own files out", () => {
    expect(packageOf('\0vite/preload-helper.js', '/p')?.name).toBe('vite');
    expect(packageOf('\0rolldown/runtime.js', '/p')?.name).toBe('rolldown');
    expect(packageOf('/p/src/app.tsx', '/p')).toBeNull();
  });
});

describe('reading a package', () => {
  it('takes every licence and notice file, but no code', async () => {
    const dir = await fakePackage('two', {
      LICENSE: 'first\r\nline\n\n',
      'LICENSE.BSD': 'second',
      NOTICE: 'notice',
      'license.js': 'code()',
      'README.md': 'readme',
    });
    expect(readPackage(dir)).toEqual({
      name: 'two',
      version: '1.0.0',
      licence: 'MIT',
      texts: ['first\nline', 'second'],
      notices: ['notice'],
    });
  });

  it('reads the old forms of the licence field', async () => {
    const dir = await fakePackage(
      'old',
      { COPYING: 'x' },
      { license: undefined, licenses: [{ type: 'MIT' }, { type: 'ISC' }] },
    );
    expect(readPackage(dir).licence).toBe('MIT OR ISC');
  });

  it('fails the build for a package without a text, and names it', async () => {
    const bare = readPackage(await fakePackage('bare', { NOTICE: 'only a notice' }));
    expect(bare.texts).toEqual([]);
    expect(() => licenceData([entry('fine', 'text'), bare])).toThrow(
      /No licence text for bare@1\.0\.0\..*scripts\/licence-texts/,
    );
  });
});

describe('the data', () => {
  it('stores identical files once and keeps each other one', () => {
    const data = licenceData([
      entry('b', 'Copyright B'),
      entry('a', 'Copyright A', ['Copyright B']),
      entry('c', 'Copyright A'),
    ]);
    expect(data.texts).toEqual(['Copyright A', 'Copyright B']);
    expect(data.packages.map((p) => [p.name, p.texts, p.notices])).toEqual([
      ['a', [0], [1]],
      ['b', [1], []],
      ['c', [0], []],
    ]);
  });

  it('finds the workbox parts of a service worker file', () => {
    const code = 'try{self["workbox:core:7.4.0"]&&_()}catch{}self["workbox:routing:7.4.0"]';
    expect(workboxPackagesIn(code)).toEqual(['workbox-core', 'workbox-routing']);
  });
});

describe('the real packages', () => {
  const module = (name: string) => join(root, 'node_modules', name, 'index.js');

  it('every production dependency, font and service worker part has its text', async () => {
    const names = Object.keys(pkg.dependencies);
    const data = await collectLicences(
      [...names.map(module), join(root, 'src/core/helpers/diacritic-map.ts')],
      root,
    );
    const listed = data.packages.map((p) => p.name);
    for (const name of [...names, ...SERVICE_WORKER_PACKAGES]) expect(listed).toContain(name);
    expect(listed).toContain('zxing-cpp');
    expect(listed).toContain('diacritic (Dart package)');
    expect(listed.filter((n) => n.startsWith('@fontsource/'))).toHaveLength(15);
    for (const p of data.packages) {
      expect(p.texts.length, p.name).toBeGreaterThan(0);
      for (const i of p.texts) expect(data.texts[i]!.length, p.name).toBeGreaterThan(200);
    }
    const text = (name: string) =>
      data.texts[data.packages.find((p) => p.name === name)!.texts[0]!];
    // Published without a licence file: the one from its repository.
    expect(text('blurhash')).toContain('Copyright (c) 2018 Wolt Enterprises');
    expect(text('@fontsource/lato')).not.toBe(text('@fontsource/lora'));
  });

  it('leaves out what was not loaded', async () => {
    const data = await collectLicences([module('react')], root);
    expect(data.packages.map((p) => p.name)).not.toContain('zxing-cpp');
    expect(data.packages.map((p) => p.name)).not.toContain('diacritic (Dart package)');
  });

  it("takes only Vite's own licence from its file", async () => {
    const whole = await readFile(join(root, 'node_modules/vite/LICENSE.md'), 'utf8');
    const [text] = readPackage(join(root, 'node_modules/vite')).texts;
    expect(text).toContain('MIT License');
    expect(text!.length).toBeLessThan(whole.length / 10);
  });
});
