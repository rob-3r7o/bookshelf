// A screen whose code cannot be fetched says so, and loads once the connection is back.
import { expect, test } from '../fixtures';

test.use({ serviceWorkers: 'block' });

test('the book form can be loaded again after a failed download', async ({ page }) => {
  let blocked = 0;
  await page.route(/\/assets\/add-book-screen-.*\.js$/, (route) => {
    blocked++;
    return route.abort('internetdisconnected');
  });
  await page.goto('/');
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
