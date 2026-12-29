// Time, and longest time the main thread was blocked, of restoring and exporting the reference
// library (plans/phase-5a.md contract 6). Opt-in, every browser:
//
//   PLAYWRIGHT_PERF=1 E2E_PORT=4180 npx playwright test e2e/perf/backup-3000 --project=firefox
//
// Blocking is measured by a 5 ms timer (Firefox and WebKit have no `longtask` entries).
import { strToU8, zipSync, type Zippable } from 'fflate';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { makeV3 } from '../../tests/helpers/legacy-v3';
import { expect, test } from '../fixtures';

const BOOKS = 3000;
const COVER_BYTES = 60_000;
test.setTimeout(300_000);
test.describe.configure({ mode: 'serial' });

/** Incompressible, like a JPEG. */
function cover(seed: number): Uint8Array {
  const out = new Uint8Array(COVER_BYTES);
  let x = seed * 2654435761;
  for (let i = 0; i < out.length; i++) {
    x = (Math.imul(x, 1103515245) + 12345) >>> 0;
    out[i] = x >>> 16;
  }
  out.set([0xff, 0xd8, 0xff]);
  return out;
}

const covers = Array.from({ length: 8 }, (_, i) => cover(i + 1));

function libraryV3(): Promise<Uint8Array> {
  return makeV3({
    books: Array.from({ length: BOOKS }, (_, i) => ({
      item_bookTitle: `Book ${i + 1}`,
      item_bookAuthor: 'Author',
      item_bookStatus: 'finished',
      item_bookCoverImg: covers[i % covers.length]!,
    })),
  });
}

function library(version: 4 | 5): Uint8Array {
  const files: Zippable = {};
  const chunks: Uint8Array[] = [];
  for (let id = 1; id <= BOOKS; id++) {
    const jpg = covers[id % covers.length]!;
    if (version === 5) files[`${id}.jpg`] = [jpg, { level: 0 }];
    const json = {
      id,
      title: `Book ${id}`,
      author: 'Author',
      status: 0,
      has_cover: 1,
      description: 'Some words about the book. '.repeat(20),
      date_added: '2026-01-01T00:00:00.000',
      date_modified: '2026-01-01T00:00:00.000',
      ...(version === 4 ? { cover: [...jpg] } : {}),
    };
    chunks.push(strToU8((id > 1 ? '@@@@@' : '') + JSON.stringify(json)));
  }
  files['books.backup'] = [new Uint8Array(Buffer.concat(chunks)), { level: 1 }];
  files['info.txt'] = strToU8('App version: test\nBackup version: 5');
  return zipSync(files);
}

// The library comes from a server of this test's own, which the site's policy rightly refuses.
test.use({ bypassCSP: true });

for (const version of [5, 4, 3] as const) {
  test(`@perf restore v${version} and export, ${BOOKS} books`, async ({ page, browserName }) => {
    const bytes = version === 3 ? await libraryV3() : library(version);
    const server = createServer((_, res) => {
      res.setHeader('Access-Control-Allow-Origin', '*');
      res.end(bytes);
    }).listen(0);
    try {
      await page.goto('/');
      await expect(page.getByRole('navigation')).toBeVisible();
      const result = await page.evaluate(
        async ({ url, version }) => {
          const blob = await (await fetch(url)).blob();
          const measure = async (work: () => Promise<unknown>) => {
            let last = performance.now();
            let blocked = 0;
            const tick = () => {
              const now = performance.now();
              blocked = Math.max(blocked, now - last);
              last = now;
            };
            const timer = setInterval(tick, 5);
            const start = performance.now();
            await work();
            tick();
            clearInterval(timer);
            return {
              seconds: Math.round((performance.now() - start) / 100) / 10,
              longestBlockMs: Math.round(blocked),
            };
          };
          const hooks = window.__bookshelf!;
          const name = { 3: 'openreads_3_x.backup', 4: 'Openreads-4-x.backup', 5: 'x.backup' }[
            version
          ];
          const restore = await measure(() => hooks.restoreFileBytes(name, blob));
          const exported = await measure(() => hooks.exportOnly());
          return { restore, export: exported, missing: (await hooks.checkCovers()).missing.length };
        },
        { url: `http://localhost:${(server.address() as AddressInfo).port}`, version },
      );
      console.log(
        `${browserName} v${version} ${Math.round(bytes.length / 1e6)} MB: ${JSON.stringify(result)}`,
      );
      expect(result.missing).toBe(0);
      expect(result.restore.longestBlockMs).toBeLessThan(200);
      expect(result.export.longestBlockMs).toBeLessThan(200);
    } finally {
      server.close();
    }
  });
}
