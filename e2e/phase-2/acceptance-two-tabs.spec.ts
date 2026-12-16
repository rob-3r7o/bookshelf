// P2-13 acceptance: contract 3 across two tabs. The library has one writer at a time (a Web Lock
// held by the tab that opened the database), so a second tab never reaches the data: it says so,
// writes nothing, and works again once the first tab is gone, seeing everything the first one
// saved. Two pages of one browser context stand in for two tabs.
import { expect, test, type Page } from '../fixtures';
import { restoreLibrary, type BookSpec } from '../helpers/library';

const BOOKS: BookSpec[] = [
  { id: 1, title: 'Alpha', status: 0, finishYear: 2024 },
  { id: 2, title: 'Beta', status: 1 },
];

test.use({ viewport: { width: 390, height: 844 } });

const inUse = (page: Page) => page.getByTestId('db-in-use');
const rows = (page: Page) =>
  page.evaluate(() =>
    window.__bookshelf!.db.select('SELECT id, title, notes FROM booksTable ORDER BY id'),
  );

test('a second tab is told the library is open elsewhere, on every route', async ({
  context,
  page,
}) => {
  await restoreLibrary(page, BOOKS);
  await expect(page.getByTestId('book-card').first()).toBeVisible();
  const other = await context.newPage();
  for (const path of ['/', '/book/1', '/book/1/edit', '/trash', '/search', '/display']) {
    await other.goto(path);
    await expect(inUse(other)).toBeVisible();
    await expect(
      other.getByRole('heading', { name: 'Bookshelf is open in another tab' }),
    ).toBeVisible();
  }
  // The first tab is not disturbed.
  await expect(page.getByTestId('book-card').first()).toBeVisible();
  expect(await rows(page)).toHaveLength(2);
});

test('Try again keeps saying so while the first tab is open, then opens once it is closed', async ({
  context,
  page,
}) => {
  await restoreLibrary(page, BOOKS);
  await page.goto('/book/1/edit');
  await page.getByRole('textbox', { name: 'Enter the title' }).fill('Edited in tab one');
  await page.getByTestId('save-button').click();
  await expect(page).toHaveURL(/\/book\/1$/);

  const other = await context.newPage();
  await other.goto('/book/1');
  await expect(inUse(other)).toBeVisible();
  await other.getByRole('button', { name: 'Try again' }).click();
  await expect(inUse(other)).toBeVisible();

  await page.close(); // the lock goes with the tab
  await other.getByRole('button', { name: 'Try again' }).click();
  await expect(other.getByText('Edited in tab one').first()).toBeVisible();
  expect(await rows(other)).toEqual([
    { id: 1, title: 'Edited in tab one', notes: null },
    { id: 2, title: 'Beta', notes: null },
  ]);
});

test('the second tab can do everything after the first one saved, including the guarded save', async ({
  context,
  page,
}) => {
  await restoreLibrary(page, BOOKS);
  await expect(page.getByTestId('book-card').first()).toBeVisible();
  const other = await context.newPage();
  await other.goto('/');
  await expect(inUse(other)).toBeVisible();
  await page.close();
  await other.getByRole('button', { name: 'Try again' }).click();
  await expect(other.getByTestId('book-card').first()).toBeVisible();
  // Edit, then a write behind the form's back (what a stale second writer would do): conflict.
  await other.goto('/book/2/edit');
  await other.getByRole('textbox', { name: 'Enter the title' }).fill('Beta two');
  await other.evaluate(() =>
    window.__bookshelf!.db.exec("UPDATE booksTable SET notes = 'other writer' WHERE id = 2"),
  );
  await other.getByTestId('save-button').click();
  await expect(
    other.getByRole('dialog', { name: 'This book was changed meanwhile' }),
  ).toBeVisible();
  await other.getByRole('button', { name: 'Reload book' }).click();
  await expect(other.getByRole('textbox', { name: 'Enter the title' })).toHaveValue('Beta');
  await expect(other.getByRole('textbox', { name: 'Notes' })).toHaveValue('other writer');
});

test('a reload hands the library back: the tab keeps it, another tab still waits', async ({
  context,
  page,
}) => {
  await restoreLibrary(page, BOOKS);
  const other = await context.newPage();
  await other.goto('/');
  await expect(inUse(other)).toBeVisible();
  await page.reload();
  await expect(page.getByTestId('book-card').first()).toBeVisible();
  await other.getByRole('button', { name: 'Try again' }).click();
  await expect(inUse(other)).toBeVisible();
});
