// A screen whose code cannot be fetched says so, and loads once the connection is back.
import { expect, test } from '../fixtures';
import { restoreLibrary } from '../helpers/library';

test.use({ serviceWorkers: 'block' });

test('the book form can be loaded again after a failed download', async ({ page }) => {
  let blocked = 0;
  await page.route(/\/assets\/add-book-screen-.*\.js$/, (route) => {
    blocked++;
    return route.abort('internetdisconnected');
  });
  await page.goto('/');
  // The page has just been loaded again by itself: that is not tried twice.
  await page.evaluate(() => sessionStorage.setItem('bookshelf:reloaded-at', String(Date.now())));
  await expect.poll(() => blocked).toBeGreaterThan(0); // fetched early, right after the start
  await page.getByRole('button', { name: 'Add book', exact: true }).click();
  await page.getByRole('menuitem', { name: /manually/ }).click();
  const error = page.getByTestId('screen-error');
  await expect(error).toContainText('This page could not be loaded.');
  expect(new URL(page.url()).pathname).toBe('/book/new');

  await error.getByRole('button', { name: 'Try again' }).click();
  await expect(error).toBeVisible();
  await page.unroute(/\/assets\/add-book-screen-.*\.js$/);
  await error.getByRole('button', { name: 'Try again' }).click();
  await expect(page.getByTestId('book-form')).toBeVisible();
});

test('a tab left open during an update loads the new version by itself, at the same address', async ({
  page,
}) => {
  let gone = true;
  let asked = 0;
  await page.route(/\/assets\/add-book-screen-.*\.js$/, (route) => {
    asked++;
    return gone ? route.fulfill({ status: 404, body: 'Not found' }) : route.continue();
  });
  await page.goto('/');
  await expect.poll(() => asked).toBeGreaterThan(0);
  await page.evaluate(() => Object.assign(window, { oldTab: true }));
  // The page asked for after this is the new version's, whose files are there.
  await page.route(/\/book\/new/, (route) => {
    gone = false;
    return route.continue();
  });
  await page.getByRole('button', { name: 'Add book', exact: true }).click();
  await page.getByRole('menuitem', { name: /manually/ }).click();
  await expect(page.getByTestId('book-form')).toBeVisible();
  expect(new URL(page.url()).pathname).toBe('/book/new');
  expect(await page.evaluate(() => 'oldTab' in window)).toBe(false);
});

for (const [dialog, button] of [
  ['progress-dialog', 'update-progress'],
  ['quote-dialog', 'add-quote'],
] as const) {
  test(`so does a tab that opens the ${dialog} after an update`, async ({ page }) => {
    await restoreLibrary(page, [{ id: 1, title: 'Tides', status: 1 }]);
    let gone = true;
    await page.route(new RegExp(`/assets/${dialog}-.*\\.js$`), (route) =>
      gone ? route.fulfill({ status: 404, body: 'Not found' }) : route.continue(),
    );
    await page.goto('/book/1');
    const open = page.getByTestId(button);
    await expect(open).toBeVisible();
    await page.route(/\/book\/1$/, (route) => {
      gone = false;
      return route.continue();
    });
    await open.click();
    await expect.poll(() => gone).toBe(false);
    await open.click();
    await expect(page.getByTestId(dialog)).toBeVisible();
  });

  test(`the ${dialog} opens once the connection is back`, async ({ page }) => {
    await restoreLibrary(page, [{ id: 1, title: 'Tides', status: 1 }]);
    await page.goto('/book/1');
    // The page has just been loaded again by itself: that is not tried twice.
    await page.evaluate(() => sessionStorage.setItem('bookshelf:reloaded-at', String(Date.now())));
    const code = new RegExp(`/assets/${dialog}-.*\\.js$`);
    await page.route(code, (route) => route.abort('internetdisconnected'));
    await page.getByTestId(button).click();
    const error = page.getByTestId('screen-error');
    await expect(error).toContainText('This page could not be loaded.');
    await page.unroute(code);
    await error.getByRole('button', { name: 'Try again' }).click();
    await page.getByTestId(button).click();
    await expect(page.getByTestId(dialog)).toBeVisible();
  });
}

const SCANNER = /\/assets\/scanner-dialog-.*\.js$/;

test('so does the page whose scanner is opened after an update', async ({ page }) => {
  let gone = true;
  await page.route(SCANNER, (route) =>
    gone ? route.fulfill({ status: 404, body: 'Not found' }) : route.continue(),
  );
  await page.goto('/');
  const scan = async () => {
    await page.getByRole('button', { name: 'Add book', exact: true }).click();
    await page.getByRole('menuitem', { name: 'Scan a barcode' }).click();
  };
  await page.route(/:\d+\/$/, (route) => {
    gone = false;
    return route.continue();
  });
  await scan();
  await expect.poll(() => gone).toBe(false);
  await scan();
  await expect(page.getByRole('button', { name: 'Close scanner' })).toBeVisible();
});

test('a book form whose scanner cannot be loaded keeps what was typed', async ({ page }) => {
  await page.goto('/book/new');
  const title = page.getByRole('textbox', { name: 'Enter the title' });
  await title.fill('Half a Garden');
  await page.route(SCANNER, (route) => route.abort('internetdisconnected'));
  const scan = page.getByTestId('isbn-scan-button');
  await scan.click();
  await expect(page.getByText('This page could not be loaded.')).toBeVisible();
  await expect(title).toHaveValue('Half a Garden');
  await expect(scan).toBeFocused();

  await page.unroute(SCANNER);
  await scan.click();
  await page.getByRole('button', { name: 'Close scanner' }).click();
  await expect(scan).toBeFocused();
  await expect(title).toHaveValue('Half a Garden');
});
