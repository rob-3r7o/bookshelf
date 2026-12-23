// P5A-3a in a real browser: zipping runs in the worker, and a backup file goes through the dev
// screen as the picked file itself. The reference-size measurement is e2e/perf.
import { strToU8, zipSync, type Zippable } from 'fflate';
import { expect, test } from '../fixtures';

function backup(books: number): Buffer {
  const files: Zippable = {};
  const entries = [];
  for (let id = 1; id <= books; id++) {
    entries.push(
      JSON.stringify({
        id,
        title: `Book ${id}`,
        author: 'A',
        status: 0,
        has_cover: 1,
        date_added: '2026-01-01T00:00:00.000',
        date_modified: '2026-01-01T00:00:00.000',
      }),
    );
    const jpg = new Uint8Array(20_000).fill(id & 0xff);
    jpg.set([0xff, 0xd8, 0xff]);
    files[`${id}.jpg`] = [jpg, { level: 0 }];
  }
  files['books.backup'] = strToU8(entries.join('@@@@@'));
  files['info.txt'] = strToU8('App version: test\nBackup version: 5');
  return Buffer.from(zipSync(files));
}

test('restore and export go through the zip worker and round-trip', async ({ page }) => {
  await page.addInitScript(() => {
    const w = window as unknown as { __workers: string[] };
    w.__workers = [];
    const Original = window.Worker;
    window.Worker = class extends Original {
      constructor(url: string | URL, options?: WorkerOptions) {
        super(url, options);
        w.__workers.push(String(url));
      }
    };
  });
  await page.goto('/');
  await expect(page.getByRole('navigation')).toBeVisible();
  const result = await page.evaluate(async (b64) => {
    const hooks = window.__bookshelf!;
    const restored = await hooks.restoreBase64(b64);
    const again = await hooks.restoreBase64(await hooks.exportBase64());
    const { missing } = await hooks.checkCovers();
    const w = window as unknown as { __workers: string[] };
    return {
      restored: [restored.books, restored.covers],
      again: [again.books, again.covers],
      missing,
      zipWorkers: w.__workers.filter((u) => u.includes('zip-worker')).length,
    };
  }, backup(40).toString('base64'));
  expect(result).toEqual({ restored: [40, 40], again: [40, 40], missing: [], zipWorkers: 3 });
});

test('files that are no backup are refused with a code', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('navigation')).toBeVisible();
  const codes = await page.evaluate(async () => {
    const code = (name: string) =>
      window.__bookshelf!.restoreFileBase64(name, btoa('hello')).then(
        () => 'restored',
        (e: unknown) => (e as { code?: string }).code,
      );
    return [await code('a.backup'), await code('Openreads-4-a.backup')];
  });
  expect(codes).toEqual(['not-a-zip', 'not-a-zip']);
});
