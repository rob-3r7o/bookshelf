// "Select" in the menu of Home: no checkbox on the books before it; after it a press anywhere on a
// book chooses it instead of opening it.
import { expect, test, type Page } from '../fixtures';
import { restoreLibrary } from '../helpers/library';
import { startSelecting } from '../helpers/select';

const count = (page: Page) => page.getByTestId('selection-count');
const cards = (page: Page) => page.getByTestId('book-card');
const boxes = (page: Page) => cards(page).getByRole('checkbox');

for (const vp of [
  { width: 360, height: 740, hasTouch: true },
  { width: 1440, height: 900, hasTouch: false },
]) {
  test.describe(`${vp.width}x${vp.height}`, () => {
    test.use({ viewport: { width: vp.width, height: vp.height }, hasTouch: vp.hasTouch });

    test.beforeEach(async ({ page }) => {
      await restoreLibrary(page, [
        { id: 1, title: 'Alpha', status: 0, finishYear: 2025, cover: 1, tags: ['sea', 'long'] },
        { id: 2, title: 'Beta', status: 0, finishYear: 2024 },
        { id: 3, title: 'Gamma', status: 0, finishYear: 2023 },
      ]);
      await page.goto('/display');
      await page.getByRole('switch', { name: 'Show tags' }).check();
      await page.goto('/');
      await expect(cards(page)).toHaveCount(3);
    });

    test('no checkbox, not even under the mouse, until Select is pressed', async ({ page }) => {
      await cards(page).first().hover();
      await expect(boxes(page)).toHaveCount(0);
      await startSelecting(page);
      await expect(boxes(page)).toHaveCount(3);
      await expect(count(page)).toHaveText('0 selected');
      // Nothing to act on yet, and no other button in its place.
      await expect(page.getByTestId('bulk-delete')).toHaveCount(0);
      await expect(page.getByTestId('bulk-speed-dial')).toHaveCount(0);
      await page.keyboard.press('Delete');
      await expect(page.getByRole('dialog')).toHaveCount(0);
      await page.getByRole('button', { name: 'Clear selection' }).click();
      await expect(boxes(page)).toHaveCount(0);
      await page.getByRole('link', { name: 'Alpha' }).click();
      await expect(page).toHaveURL(/\/book\/1$/);
    });

    test('a press on the title, the cover, a tag or the box chooses; the last one off stays in the mode', async ({
      page,
    }) => {
      await startSelecting(page);
      const alpha = cards(page).filter({ hasText: 'Alpha' });
      const press = async (part: ReturnType<typeof alpha.locator>) => {
        const box = (await part.boundingBox())!;
        const at = [box.x + box.width / 2, box.y + box.height / 2] as const;
        await (vp.hasTouch ? page.touchscreen.tap(...at) : page.mouse.click(...at));
      };
      const parts = [
        alpha.getByRole('heading'),
        alpha.getByTestId('book-cover'),
        alpha.getByText('sea', { exact: true }),
        alpha.getByRole('checkbox'),
      ];
      for (const [i, part] of parts.entries()) {
        await press(part);
        await expect(count(page)).toHaveText(`${(i + 1) % 2} selected`);
      }
      await expect(page).toHaveURL(/\/$/);
      await page.getByRole('link', { name: 'Beta' }).click();
      await page.getByRole('link', { name: 'Gamma' }).click();
      await expect(count(page)).toHaveText('2 selected');
      await expect(alpha.getByRole('checkbox')).not.toBeChecked();
    });

    test('Back ends it and stays on Home; a deletion ends it too', async ({ page }) => {
      await startSelecting(page);
      await page.waitForFunction(
        () =>
          (history.state as { usr?: { bookshelfSelection?: boolean } } | null)?.usr
            ?.bookshelfSelection === true,
      );
      await page.goBack();
      await expect(count(page)).toHaveCount(0);
      await expect(cards(page)).toHaveCount(3);
      await expect(boxes(page)).toHaveCount(0);

      await startSelecting(page);
      await page.getByRole('link', { name: 'Beta' }).click();
      if (vp.width < 600)
        await page.getByTestId('bulk-speed-dial').getByRole('button', { name: 'Selected' }).click();
      await page.getByTestId('bulk-delete').click();
      await page.getByRole('dialog').getByRole('button', { name: 'Yes' }).click();
      await expect(cards(page)).toHaveCount(2);
      await expect(count(page)).toHaveCount(0);
      await expect(boxes(page)).toHaveCount(0);
    });

    test('by keyboard: from the menu straight into the list', async ({ page }) => {
      await page.getByRole('button', { name: 'More actions' }).press('Enter');
      await page.keyboard.press('ArrowDown');
      await expect(page.getByRole('menuitem', { name: 'Select', exact: true })).toBeFocused();
      await page.keyboard.press('Enter');
      await expect(page.locator('[data-book-link]:focus')).toHaveCount(1);
      await page.keyboard.press('Enter'); // like a press: chooses, does not open
      await expect(count(page)).toHaveText('1 selected');
      await page.keyboard.press('ArrowDown');
      await page.keyboard.press('Space');
      await expect(count(page)).toHaveText('2 selected');
      await page.keyboard.press('Escape');
      await expect(count(page)).toHaveCount(0);
    });

    test('a tag that has the focus is no link any more once books are chosen', async ({ page }) => {
      const tag = page.getByRole('link', { name: 'sea', exact: true });
      await tag.focus();
      await page.keyboard.press('ControlOrMeta+a');
      await expect(count(page)).toHaveText('3 selected');
      await expect(tag).toHaveCount(0);
      await expect(page.locator('[data-book-link]:focus')).toHaveCount(1); // the focus went to a book
      await page.keyboard.press('Enter');
      await expect(count(page)).toHaveText('2 selected');
      await expect(page).toHaveURL(/\/$/);
    });
  });
}

test('an empty library has nothing to select', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'More actions' }).click();
  await expect(page.getByRole('menuitem', { name: 'Sort / filter' })).toBeVisible();
  await expect(page.getByRole('menuitem', { name: 'Select', exact: true })).toHaveCount(0);
});
