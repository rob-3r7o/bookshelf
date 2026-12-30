// "Find missing genres" in Settings (plans/genres.md, step 5), with Open Library mocked: nothing is
// asked before Start and nothing written before Save, what can be left out, stopping, no connection,
// books that get a genre meanwhile, the keyboard, and the width of a phone and of a desktop.
import { expect, test, type Page } from '../fixtures';
import { layoutProblems } from '../helpers/layout';
import { restoreLibrary, type BookSpec } from '../helpers/library';

// The app's service worker would carry the cross-origin requests past `page.route`.
test.use({ serviceWorkers: 'block' });

const CORS = { 'access-control-allow-origin': '*' };
const ISBN = '9780306406157';
const work = (key: string, more: object = {}) => ({ works: [{ key: `/works/${key}` }], ...more });
const ANSWERS: Record<string, object> = {
  '/works/OL1W.json': { subjects: ['Fantasy fiction', 'Detective and mystery stories'] },
  '/books/OL2M.json': work('OL2W'),
  '/works/OL2W.json': { subjects: ['Horror tales'] },
  [`/isbn/${ISBN}.json`]: work('OL3W'),
  '/works/OL3W.json': { subjects: ['Science fiction'] },
  '/works/OL4W.json': { subjects: ['Accessible book'] },
};

/** Answers after `hold`ing; `asked` lists the paths. */
async function mockOpenLibrary(page: Page, status = 200) {
  const mock = { asked: [] as string[], release: () => undefined as void, held: '' };
  await page.route(/^https:\/\/(covers\.)?openlibrary\.org\//, async (route) => {
    const { pathname } = new URL(route.request().url());
    mock.asked.push(pathname);
    if (pathname === mock.held)
      await new Promise<void>((resolve) => (mock.release = () => resolve()));
    const body = ANSWERS[pathname];
    await route
      .fulfill({ status: body ? status : 404, headers: CORS, json: body ?? {} })
      .catch(() => undefined); // the run was stopped meanwhile
  });
  return mock;
}

const BOOKS: BookSpec[] = [
  { id: 1, title: 'By its work', status: 0, extra: { olid: 'OL1W' } },
  { id: 2, title: 'By its edition', status: 1, extra: { olid: 'OL2M' } },
  { id: 3, title: 'By its ISBN', status: 2, extra: { isbn: ISBN } },
  { id: 4, title: 'Without subjects', status: 3, extra: { olid: 'OL4W' } },
  { id: 5, title: 'Nothing to ask by', status: 0 },
  { id: 6, title: 'Has a genre', status: 0, extra: { olid: 'OL1W', bs_genres: '["c:Mine"]' } },
  { id: 7, title: 'In the trash', status: 0, deleted: true, extra: { olid: 'OL1W' } },
];

const screenOf = (page: Page) => page.getByTestId('route-settings-missing-genres');
const button = (page: Page, name: string | RegExp) => screenOf(page).getByRole('button', { name });
const start = (page: Page) => button(page, /^start$/i);
const save = (page: Page) => button(page, /^Save for selected books/);
const status = (page: Page) => page.getByTestId('covers-status');
const counts = (page: Page) => page.getByTestId('covers-counts');
const rows = (page: Page) => page.getByTestId('genre-proposal');
const tick = (page: Page, title: string) => rows(page).getByRole('checkbox', { name: title });
const saved = (page: Page) => page.getByTestId('genres-saved');
const stored = (page: Page) =>
  page.evaluate(async () =>
    Object.fromEntries(
      (
        await window.__bookshelf!.db.select(
          'SELECT id, bs_genres FROM booksTable WHERE bs_genres IS NOT NULL ORDER BY id',
        )
      ).map((row) => [String(row.id), row.bs_genres]),
    ),
  );
const BEFORE = { 6: '["c:Mine"]' };

async function search(page: Page) {
  await page.goto('/settings/missing-genres');
  await start(page).click();
  await expect(status(page)).toHaveText('The search is finished.', { timeout: 20_000 });
}

test('from Settings: asks, shows, leaves out what is not wanted, saves, and the book shows it', async ({
  page,
}) => {
  const { asked } = await mockOpenLibrary(page);
  await restoreLibrary(page, BOOKS);
  await page.goto('/settings');
  await page.getByRole('link', { name: 'Find missing genres' }).click();
  await expect(start(page)).not.toHaveAttribute('aria-disabled', 'true');
  expect(asked).toEqual([]);

  await start(page).click();
  await expect(status(page)).toHaveText('Looking for genres…');
  await expect(rows(page)).toHaveCount(0);
  await expect(status(page)).toHaveText('The search is finished.', { timeout: 20_000 });
  expect(asked).toEqual([
    '/works/OL1W.json',
    '/books/OL2M.json',
    '/works/OL2W.json',
    `/isbn/${ISBN}.json`,
    '/works/OL3W.json',
    '/works/OL4W.json',
  ]);
  for (const line of [
    'Books checked: 5 of 5',
    'Books with a suggestion: 3',
    'No genre found: 1',
    'Skipped: 1',
    'Failed: 0',
  ])
    await expect(counts(page)).toContainText(line);
  await expect(rows(page)).toHaveCount(3);
  await expect(rows(page).first().locator('.MuiChip-label')).toHaveText([
    'Crime and thrillers',
    'Fantasy',
  ]);
  expect(await stored(page)).toEqual(BEFORE);

  await tick(page, 'By its edition').uncheck();
  // The suggestions and the choice stay while the reader looks at something else.
  await page.getByRole('button', { name: 'Back', exact: true }).click();
  await page.getByRole('link', { name: 'Find missing genres' }).click();
  await expect(tick(page, 'By its edition')).not.toBeChecked();
  await expect(save(page)).toHaveText('Save for selected books: 2');
  expect(await stored(page)).toEqual(BEFORE);

  await save(page).click();
  await expect(saved(page)).toHaveText('Books that have genres now: 2');
  expect(await stored(page)).toEqual({ 1: '["g:crime","g:fantasy"]', 3: '["g:scifi"]', ...BEFORE });
  await expect(rows(page)).toHaveCount(1);
  await expect(save(page)).toHaveAttribute('aria-disabled', 'true');
  expect(asked).toHaveLength(6);

  await page.goto('/book/1');
  await expect(page.getByTestId('genre-chip')).toHaveText(['Crime and thrillers', 'Fantasy']);
});

test('a book that gets a genre meanwhile keeps it', async ({ page }) => {
  await mockOpenLibrary(page);
  await restoreLibrary(page, BOOKS);
  await search(page);
  await expect(rows(page)).toHaveCount(3);
  // As another tab does it: this one is not told.
  await page.evaluate(() =>
    window.__bookshelf!.db.exec(`UPDATE booksTable SET bs_genres = '["g:poetry"]' WHERE id = 1`),
  );
  await save(page).click();
  await expect(saved(page)).toContainText('Books that have genres now: 2');
  await expect(saved(page)).toContainText('Left out because they have changed since: 1');
  expect(await stored(page)).toMatchObject({ 1: '["g:poetry"]', 2: '["g:horror"]' });
  // And one that this tab is told of is not offered any more.
  await search(page);
  await expect(rows(page)).toHaveCount(0);
});

test('can be stopped, and what was found by then can be saved', async ({ page }) => {
  const mock = await mockOpenLibrary(page);
  mock.held = '/books/OL2M.json';
  await restoreLibrary(page, BOOKS);
  await page.goto('/settings/missing-genres');
  await start(page).click();
  await expect.poll(() => mock.asked).toContain('/books/OL2M.json');
  await button(page, 'Stop').click();
  await expect(status(page)).toHaveText('The search was stopped.');
  mock.release();
  await expect(rows(page)).toHaveCount(1);
  await expect(counts(page)).toContainText('Remaining: 4');
  await save(page).click();
  await expect(saved(page)).toHaveText('Books that have genres now: 1');
  await expect(start(page)).not.toHaveAttribute('aria-disabled', 'true');
  expect(mock.asked).toHaveLength(2);
});

test('waits when Open Library refuses', async ({ page }) => {
  await mockOpenLibrary(page, 429);
  await restoreLibrary(page, BOOKS);
  await page.goto('/settings/missing-genres');
  await start(page).click();
  await expect(status(page)).toContainText('Waiting because of the Open Library limit.');
  await expect(button(page, 'Continue now')).toBeVisible();
  await button(page, 'Stop').click();
  await expect(rows(page)).toHaveCount(0);
});

test('offline, and with no book to ask about: Start waits and says why', async ({
  page,
  context,
}) => {
  const { asked } = await mockOpenLibrary(page);
  await restoreLibrary(page, BOOKS.slice(4));
  await page.goto('/settings/missing-genres');
  await expect(screenOf(page)).toContainText('No book without a genre has an ISBN');
  await expect(start(page)).toHaveAttribute('aria-disabled', 'true');
  await context.setOffline(true);
  await expect(screenOf(page)).toContainText('You are offline. Connect to the internet');
  await start(page).focus();
  await page.keyboard.press('Enter');
  await expect(status(page)).toHaveCount(0);
  expect(asked).toEqual([]);
});

test('with the keyboard alone', async ({ page }) => {
  await mockOpenLibrary(page);
  await restoreLibrary(page, BOOKS);
  await page.goto('/settings/missing-genres');
  await expect(start(page)).not.toHaveAttribute('aria-disabled', 'true');
  await start(page).focus();
  await page.keyboard.press('Enter');
  await expect(button(page, 'Stop')).toBeFocused();
  // The button goes when the search ends: the suggestions are next.
  await expect(page.getByRole('heading', { name: 'Suggested genres' })).toBeFocused({
    timeout: 20_000,
  });
  await page.keyboard.press('Tab');
  await expect(page.getByRole('checkbox', { name: 'Select all' })).toBeFocused();
  await page.keyboard.press('Space');
  await expect(save(page)).toHaveText('Save for selected books: 0');
  await page.keyboard.press('Tab');
  await page.keyboard.press('Space');
  await expect(tick(page, 'By its work')).toBeChecked();
  await expect(tick(page, 'By its work')).toHaveAccessibleDescription(/Crime and thrillers/);
  await page.keyboard.press('Tab');
  await page.keyboard.press('Tab');
  await page.keyboard.press('Tab');
  await expect(save(page)).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(saved(page)).toHaveText('Books that have genres now: 1');
  await expect(page.getByRole('status').filter({ hasText: 'Books that have' })).toHaveCount(1);
  // All chosen and saved: the list goes, and the focus is not lost.
  await page.keyboard.press('Shift+Tab');
  await page.keyboard.press('Shift+Tab');
  await page.keyboard.press('Shift+Tab');
  await page.keyboard.press('Space');
  await save(page).focus();
  await page.keyboard.press('Enter');
  await expect(rows(page)).toHaveCount(0);
  await expect(screenOf(page).getByRole('link', { name: 'Go to books' })).toBeFocused();
  expect(Object.keys(await stored(page))).toEqual(['1', '2', '3', '6']);
});

for (const [name, width, height] of [
  ['narrow phone', 320, 640],
  ['desktop', 1440, 900],
] as const)
  test(`${name}: long names fit, and Save stays in sight`, async ({ page }) => {
    test.setTimeout(60_000);
    await page.setViewportSize({ width, height });
    await mockOpenLibrary(page);
    const long = 'Supercalifragilisticexpialidocious'.repeat(4);
    await restoreLibrary(
      page,
      // One work: it is asked for once.
      Array.from({ length: 30 }, (_, i) => ({
        id: i + 1,
        title: i === 0 ? long : `Book ${i + 1}`,
        author: i === 0 ? long : 'Somebody',
        status: 0,
        extra: { olid: 'OL1W' },
      })),
    );
    await search(page);
    await expect(rows(page)).toHaveCount(30);
    expect(await layoutProblems(page)).toEqual([]);
    await expect(save(page)).toBeInViewport();
    // A row that gets the focus is not under the bar.
    for (const i of [3, 12, 29]) {
      const box = rows(page).nth(i).getByRole('checkbox');
      await box.focus();
      const bar = (await save(page).boundingBox())!;
      const own = (await box.boundingBox())!;
      expect(own.y + own.height).toBeLessThanOrEqual(bar.y);
    }
  });
