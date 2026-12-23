// P5B-4: Arabic is written right to left. A keyboard journey there and back to English, and what
// the style plugin does not mirror by itself. Synthetic data only.
import { paths } from '../../src/ui/app-shell/routes';
import { expect, test, type Locator, type Page } from '../fixtures';
import { restoreLibrary, type BookSpec } from '../helpers/library';
import { useLanguage } from '../helpers/language';

const BOOKS: BookSpec[] = Array.from({ length: 8 }, (_, i) => ({
  id: i + 1,
  title: `Book number ${i + 1}.`,
  status: 0,
  finishYear: 2024,
}));

const GRID = {
  display_state: 'grid',
  grid_size: 3,
};

const box = async (locator: Locator) => (await locator.boundingBox())!;
const dir = (page: Page) => page.locator('html').getAttribute('dir');
const nav = (page: Page) => page.locator('[data-testid=nav-drawer] .MuiDrawer-paper');

async function chooseLanguage(page: Page, tile: RegExp, name: string) {
  await page.getByTestId('route-settings').getByRole('button', { name: tile }).focus();
  await page.keyboard.press('Enter');
  await page.getByRole('dialog').getByRole('button', { name, exact: true }).press('Enter');
  await expect(page.getByRole('dialog')).toHaveCount(0);
}

test.use({ viewport: { width: 1440, height: 900 } });

test('a keyboard journey in Arabic and back to English', async ({ page }) => {
  await page.addInitScript((display) => {
    localStorage.setItem('bookshelf:pref:v1:DisplayCubit', JSON.stringify(display));
  }, GRID);
  await restoreLibrary(page, BOOKS);
  await page.goto(paths.home);
  const cards = page.locator('[data-book-link]');
  await expect(cards).toHaveCount(8);
  const before = {
    nav: await box(nav(page)),
    first: await box(cards.first()),
    add: await box(page.locator('.MuiFab-root')),
  };
  expect(before.nav.x).toBe(0);

  await nav(page).locator(`a[href="${paths.settings}"]`).press('Enter');
  await chooseLanguage(page, /^Language/, 'العربية');
  expect(await dir(page)).toBe('rtl');
  const tile = page.getByTestId('route-settings').getByRole('button', { name: /^اللغة/ });
  await expect(tile).toBeFocused();
  // The navigation is now on the right.
  await expect.poll(async () => (await box(nav(page))).x).toBeGreaterThan(1000);

  await page.goBack();
  await expect(cards).toHaveCount(8);
  const [first, second] = [cards.nth(0), cards.nth(1)];
  await first.focus();
  // The next book is on the left.
  await page.keyboard.press('ArrowLeft');
  await expect(second).toBeFocused();
  expect((await box(second)).x).toBeLessThan((await box(first)).x);
  await page.keyboard.press('ArrowRight');
  await expect(first).toBeFocused();
  await page.keyboard.press('ArrowLeft');
  await expect(second).toBeFocused();

  // The floating button is on the left, and so is the side panel, which the page makes room for.
  expect((await box(page.locator('.MuiFab-root'))).x).toBeLessThan(100);
  await page.locator('main header button').first().press('Enter');
  const panel = page.getByRole('dialog');
  await expect(panel).toBeVisible();
  await expect.poll(async () => (await box(panel)).x).toBe(0);
  await expect
    .poll(async () => (await box(page.locator('.MuiFab-root'))).x)
    .toBeGreaterThan((await box(panel)).width);
  await expect
    .poll(async () => (await box(page.locator('[data-testid=book-collection]'))).x)
    .toBeGreaterThanOrEqual((await box(panel)).width);
  await page.keyboard.press('Escape');
  await expect(panel).toBeHidden();

  await second.press('Enter');
  await expect(page).toHaveURL(/\/book\/\d+$/);
  // The title is Latin text with a full stop: it stays at its end.
  await expect(page.getByRole('heading', { level: 1 }).locator('bdi')).toHaveText(/^Book .*\.$/);
  const back = page.locator('main header button').first();
  expect((await box(back)).x).toBeGreaterThan(700);
  await expect(back.locator('svg')).toHaveCSS('transform', 'matrix(-1, 0, 0, 1, 0, 0)');
  await back.press('Enter');
  await expect(cards).toHaveCount(8);

  await nav(page).locator(`a[href="${paths.settings}"]`).press('Enter');
  await chooseLanguage(page, /^اللغة/, 'English');
  expect(await dir(page)).toBe('ltr');
  await nav(page).locator(`a[href="${paths.home}"]`).press('Enter');
  await expect(cards).toHaveCount(8);
  await expect.poll(async () => box(nav(page))).toEqual(before.nav);
  await expect.poll(async () => box(cards.first())).toEqual(before.first);
  await expect.poll(async () => box(page.locator('.MuiFab-root'))).toEqual(before.add);
});

test.describe('in Hebrew, on a phone', () => {
  test.use({ viewport: { width: 360, height: 740 } });

  test('codes stay left to right and the picture being cropped is not mirrored', async ({
    page,
  }) => {
    await useLanguage(page, 'he');
    await restoreLibrary(page, [{ id: 1, title: 'אבן על ההר.', status: 0, cover: 1 }]);
    await page.goto(paths.bookEdit(1));
    const field = (id: string) => page.getByTestId(id).locator('input, textarea').first();
    for (const id of ['field-isbn', 'field-olid', 'field-pages', 'field-year']) {
      await expect(field(id)).toHaveCSS('direction', 'ltr');
    }
    // What is typed reads in its own direction.
    await expect(field('field-title')).toHaveCSS('unicode-bidi', 'plaintext');

    await page.getByTestId('cover-change').click();
    await page.getByTestId('cover-option-edit').click();
    const picture = page.getByTestId('crop-image');
    await expect(picture).toBeVisible();
    await expect(picture).toHaveCSS('direction', 'ltr');
    const dialog = page.getByTestId('crop-dialog');
    const [left, right] = [
      dialog.getByTestId('crop-rotate-left'),
      dialog.getByTestId('crop-rotate-right'),
    ];
    expect((await box(left)).x).toBeLessThan((await box(right)).x);
    // The handle named after the top left corner is there.
    const corner = await box(dialog.locator('.ReactCrop__drag-handle.ord-nw'));
    const image = await box(picture);
    expect(corner.x).toBeLessThan(image.x + image.width / 2);
  });
});
