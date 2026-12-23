// P5A-6: reorder the book lists by mouse, touch and keyboard (announced, kept, shown on Home) and
// set the default tags of new books.
import { expect, test, type Page } from '../fixtures';

const VIEWPORTS = [
  { name: 'phone 360x740', width: 360, height: 740 },
  { name: 'desktop 1440x900', width: 1440, height: 900 },
] as const;
const DEFAULT = ['Finished', 'In progress', 'For later', 'Unfinished'];

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const rows = (page: Page) => page.getByTestId('lists-order-row').locator('p');
const announced = (page: Page) =>
  page.getByTestId('route-settings-lists-order').getByRole('status');
const noHorizontalScroll = async (page: Page) =>
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    ),
  ).toBe(0);

async function homeTabs(page: Page, names: string[]) {
  await page.goto('/');
  await expect(page.getByRole('tab')).toHaveText(names.map((n) => new RegExp(`^${n}`)));
}

async function open(page: Page) {
  await page.goto('/settings/lists-order');
  await expect(rows(page)).toHaveText(DEFAULT);
}

async function centre(page: Page, name: string) {
  const box = (await button(page, `Drag to reorder ${name}`).boundingBox())!;
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

for (const vp of VIEWPORTS) {
  test.describe(vp.name, () => {
    test.use({ viewport: { width: vp.width, height: vp.height } });

    test('mouse drag reorders, survives a reload and shows on Home', async ({ page }) => {
      await open(page);
      await noHorizontalScroll(page);
      const from = await centre(page, 'Finished');
      const to = await centre(page, 'For later');
      await page.mouse.move(from.x, from.y);
      await page.mouse.down();
      await page.mouse.move(to.x, to.y, { steps: 8 });
      await page.mouse.up();
      const moved = ['In progress', 'For later', 'Finished', 'Unfinished'];
      await expect(rows(page)).toHaveText(moved);
      await expect(announced(page)).toHaveText('Finished moved to position 3 of 4');
      await expect(button(page, 'Drag to reorder Finished')).toBeFocused();
      await page.reload();
      await expect(rows(page)).toHaveText(moved);
      await homeTabs(page, moved);
    });

    test('Escape cancels a drag', async ({ page }) => {
      await open(page);
      const from = await centre(page, 'Unfinished');
      const to = await centre(page, 'Finished');
      await page.mouse.move(from.x, from.y);
      await page.mouse.down();
      await page.mouse.move(to.x, to.y, { steps: 8 });
      await page.keyboard.press('Escape');
      await page.mouse.up();
      await expect(rows(page)).toHaveText(DEFAULT);
      await expect(announced(page)).toHaveText('');
    });

    test('the keyboard reorders with buttons and arrow keys, keeping focus', async ({ page }) => {
      await open(page);
      const down = button(page, 'Move Finished down');
      // Tab order: Back, then handle, up, down of the first row.
      for (let i = 0; i < 10 && !(await down.evaluate((el) => el === document.activeElement)); i++)
        await page.keyboard.press('Tab');
      await expect(down).toBeFocused();
      await expect(down).toHaveCSS('outline-style', 'solid');
      for (const position of [2, 3, 4]) {
        await page.keyboard.press('Enter');
        await expect(announced(page)).toHaveText(`Finished moved to position ${position} of 4`);
        await expect(down).toBeFocused();
      }
      await expect(down).toHaveAttribute('aria-disabled', 'true');
      await page.keyboard.press('Shift+Tab');
      await page.keyboard.press('Space');
      await expect(button(page, 'Move Finished up')).toBeFocused();
      await expect(announced(page)).toHaveText('Finished moved to position 3 of 4');
      await page.keyboard.press('Shift+Tab');
      const handle = button(page, 'Drag to reorder Finished');
      await expect(handle).toBeFocused();
      await page.keyboard.press('ArrowUp');
      await page.keyboard.press('ArrowUp');
      await page.keyboard.press('ArrowDown');
      await expect(handle).toBeFocused();
      const moved = ['In progress', 'Finished', 'For later', 'Unfinished'];
      await expect(rows(page)).toHaveText(moved);
      await homeTabs(page, moved);
    });

    test('default tags are added, removed and given to a new book', async ({ page }) => {
      await page.goto('/settings/default-tags');
      const field = page.getByRole('textbox', { name: 'Add new default tag:' });
      const chip = (name: string) => button(page, name);
      await expect(field).toHaveAttribute('maxlength', '99');
      await field.fill('x'.repeat(150));
      await expect(field).toHaveValue('x'.repeat(99));
      await field.press('Enter');
      await expect(chip('x'.repeat(99))).toHaveAttribute('aria-pressed', 'true');
      await field.fill('sci|fi');
      await button(page, 'Add tag').click();
      await field.fill('scifi');
      await field.press('Enter');
      await expect(page.getByTestId('default-tag-chip')).toHaveCount(2);
      await noHorizontalScroll(page);
      await chip('x'.repeat(99)).focus();
      await page.keyboard.press('Enter');
      await expect(page.getByTestId('default-tag-chip')).toHaveText(['scifi']);
      await expect(chip('scifi')).toBeFocused();
      await page.reload();
      await expect(chip('scifi')).toHaveAttribute('aria-pressed', 'true');

      await page.goto('/book/new');
      const tags = page.getByRole('group', { name: 'Selected tags' });
      await expect(tags.getByTestId('tag-chip')).toHaveText(['scifi']);
    });
  });
}

test.describe('touch', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

  test('a drag on the handle reorders, and only the handle holds touches', async ({
    page,
    browserName,
  }) => {
    await open(page);
    await expect(button(page, 'Drag to reorder Unfinished')).toHaveCSS('touch-action', 'none');
    const touchActions = await page
      .getByTestId('lists-order-row')
      .first()
      .evaluate((row) => {
        const found: string[] = [];
        for (let el: Element | null = row; el; el = el.parentElement)
          found.push(getComputedStyle(el).touchAction);
        return found;
      });
    expect(new Set(touchActions)).toEqual(new Set(['auto']));

    const from = await centre(page, 'Unfinished');
    const to = await centre(page, 'Finished');
    const path = [1, 2, 3, 4, 5].map((i) => from.y + ((to.y - from.y) * i) / 5);
    if (browserName === 'chromium') {
      // Real touch input, so the browser's own gesture handling takes part.
      const cdp = await page.context().newCDPSession(page);
      const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', y?: number) =>
        cdp.send('Input.dispatchTouchEvent', {
          type,
          touchPoints: y === undefined ? [] : [{ x: from.x, y }],
        });
      await touch('touchStart', from.y);
      for (const y of path) await touch('touchMove', y);
      // The finger rests before lifting: after a flick, Chromium swallows the next tap.
      await page.waitForTimeout(300);
      await touch('touchMove', to.y);
      await touch('touchEnd');
    } else {
      // No touch gestures outside Chromium: the same pointer events from the mouse.
      await page.mouse.move(from.x, from.y);
      await page.mouse.down();
      for (const y of path) await page.mouse.move(from.x, y);
      await page.mouse.up();
    }
    const moved = ['Unfinished', 'Finished', 'In progress', 'For later'];
    await expect(rows(page)).toHaveText(moved);
    await expect(announced(page)).toHaveText('Unfinished moved to position 1 of 4');

    await button(page, 'Move Unfinished down').tap();
    await expect(rows(page).nth(1)).toHaveText('Unfinished');
  });
});
