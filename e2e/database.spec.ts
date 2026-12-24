import { expect, test, type Page } from './fixtures';
import { WEB_SCHEMA_VERSION } from '../src/database/web-migrations';
import type { BookshelfTestHooks } from '../src/dev/test-hooks';

declare global {
  interface Window {
    __bookshelf?: BookshelfTestHooks;
  }
}

async function openApp(page: Page) {
  await page.goto('/');
  await expect(page.getByTestId('book-count')).toBeVisible();
}

const count = (page: Page) =>
  page.evaluate(async () => {
    const rows = await window.__bookshelf!.db.select('SELECT COUNT(*) AS n FROM booksTable');
    return Number(rows[0]?.n);
  });

test('data written to the database survives a reload', async ({ page }) => {
  await openApp(page);
  const info = await page.evaluate(() => window.__bookshelf!.db.info);
  expect(info.userVersion).toBe(9);
  expect(info.webSchemaVersion).toBe(WEB_SCHEMA_VERSION);
  expect(info.vfs).toBe('bookshelf-sahpool');

  await page.evaluate(() =>
    window.__bookshelf!.db.exec(
      "INSERT INTO booksTable (title, author, status, deleted) VALUES ('Persisted', 'A', 0, 0)",
    ),
  );
  await page.reload();
  await expect(page.getByTestId('book-count')).toHaveText('1 books');
  expect(await count(page)).toBe(1);
  const uuid = await page.evaluate(async () => {
    const rows = await window.__bookshelf!.db.select('SELECT uuid FROM booksTable');
    return rows[0]?.uuid;
  });
  expect(uuid).toMatch(/^[0-9a-f-]{36}$/);
});

test('a failing batch changes nothing', async ({ page }) => {
  await openApp(page);
  const error = await page.evaluate(async () => {
    try {
      await window.__bookshelf!.db.batch([
        { sql: "INSERT INTO booksTable (title) VALUES ('one')" },
        { sql: 'INSERT INTO no_such_table VALUES (1)' },
      ]);
      return null;
    } catch (e) {
      return (e as Error).message;
    }
  });
  expect(error).toMatch(/no such table/);
  expect(await count(page)).toBe(0);
});

test('a second tab is told the library is open elsewhere, and can retry later', async ({
  page,
  context,
}) => {
  await openApp(page);
  const second = await context.newPage();
  await second.goto('/');
  await expect(second.getByTestId('db-in-use')).toBeVisible();

  await page.close();
  await second.getByRole('button', { name: 'Try again' }).click();
  await expect(second.getByTestId('book-count')).toBeVisible();
});

test('without OPFS the app refuses to start instead of using memory', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(StorageManager.prototype, 'getDirectory', { value: undefined });
  });
  await page.goto('/');
  await expect(page.getByTestId('db-unavailable')).toBeVisible();
});

test('reading challenges survive a reload', async ({ page }) => {
  await openApp(page);
  await page.evaluate(async () => {
    const c = window.__bookshelf!.challenges;
    await c.change(2026, 24, null);
    await c.change(2025, 12, 4000);
  });
  await page.reload();
  await expect(page.getByTestId('book-count')).toBeVisible();
  const list = await page.evaluate(async () =>
    (await window.__bookshelf!.challenges.list()).map((c) => c.toJSON()),
  );
  expect(list).toEqual([
    { year: 2026, books: 24, pages: null },
    { year: 2025, books: 12, pages: 4000 },
  ]);
});
