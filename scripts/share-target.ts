// Puts the service worker's share handler (src/service-worker/share-target.js) into the build. The
// generated worker imports it by a name with the hash of its content: another handler makes another
// worker, which the browser then fetches, and a cache can never give it the handler of before.
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Plugin } from 'vite';

const SOURCE = join(import.meta.dirname, '../src/service-worker/share-target.js');

export function shareTarget(): { file: string; plugin: Plugin } {
  const source = readFileSync(SOURCE, 'utf8');
  const hash = createHash('sha256').update(source).digest('hex').slice(0, 12);
  // Under assets/, where a file that is not there is a 404 and not the app's page.
  const file = `assets/share-target-${hash}.js`;
  return {
    file,
    plugin: {
      name: 'bookshelf-share-target',
      apply: 'build',
      generateBundle() {
        this.emitFile({ type: 'asset', fileName: file, source });
      },
    },
  };
}
