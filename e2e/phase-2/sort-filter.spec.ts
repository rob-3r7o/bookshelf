// P2-7 acceptance: the sort/filter sheet and the Display screen at phone, large-phone and desktop
// sizes (synthetic data): controls apply live, per-list state, chips, exclusivity, the active
// filters indicator, keyboard-only operation, and no horizontal scroll.
import { expect, test, type Locator, type Page } from '../fixtures';
import { restoreLibrary, type BookSpec } from '../helpers/library';

const VIEWPORTS = [
  { name: 'phone 360x740', width: 360, height: 740 },
  { name: 'phone 390x844', width: 390, height: 844 },
  { name: 'desktop 1440x900', width: 1440, height: 900 },
] as const;

const BOOKS: BookSpec[] = [
  {
    id: 1,
    title: 'Alpha',
    status: 0,
    favourite: true,
    tags: ['sf', 'Café'],
    finishYear: 2024,
    pages: 300,
  },
  { id: 2, title: 'Beta', status: 0, format: 'ebook', tags: ['sf'], finishYear: 2023, pages: 100 },
  { id: 3, title: 'Gamma', status: 0, format: 'audiobook', finishYear: 2023, pages: 200 },
  {
    id: 4,
    title: 'Delta',
    status: 0,
    favourite: true,
    format: 'hardcover',
    tags: ['drama'],
    finishYear: 2022,
    pages: 50,
  },
  { id: 5, title: 'Epsilon', status: 1, tags: ['wip'] },
  { id: 6, title: 'Zeta', status: 1, favourite: true },
];

const titles = (page: Page) => page.locator('[data-testid=book-card] h2').allTextContents();
const count = (page: Page) => page.getByTestId('number-of-books');
const isPhone = (page: Page) => (page.viewportSize()?.width ?? 0) < 600;

async function expectNoHorizontalScroll(page: Page) {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
}

/** Opens the sheet the way a pointer user does on this width. */
async function openSheet(page: Page): Promise<Locator> {
  if (isPhone(page)) {
    await page.getByRole('button', { name: 'More actions' }).click();
    await page.getByRole('menuitem', { name: 'Sort / filter' }).click();
  } else {
    await page.getByRole('button', { name: 'Sort / filter' }).click();
  }
  const sheet = page.getByRole('dialog', { name: 'Sort / filter' });
  await expect(sheet).toBeVisible();
  return sheet;
}

async function closeSheet(page: Page) {
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog', { name: 'Sort / filter' })).toHaveCount(0);
}

/** Selects an option of a MUI select with the keyboard-reachable listbox. */
async function pick(sheet: Locator, select: string, option: string) {
  await sheet.getByRole('combobox', { name: select }).click();
  await sheet.page().getByRole('option', { name: option, exact: true }).click();
}

async function tabTo(page: Page, target: Locator, max = 40) {
  for (let i = 0; i < max; i++) {
    await page.keyboard.press('Tab');
    if (await target.evaluate((el) => el === document.activeElement)) return;
  }
  throw new Error('Tab never reached the target');
}

for (const vp of VIEWPORTS) {
  test.describe(vp.name, () => {
    test.use({ viewport: { width: vp.width, height: vp.height } });

    test.beforeEach(async ({ page }) => {
      await restoreLibrary(page, BOOKS);
      await expect(page.getByTestId('book-card').first()).toBeVisible();
    });

    test('sorts live by type and direction, and keeps the state per list', async ({ page }) => {
      const sheet = await openSheet(page);
      await pick(sheet, 'Sort by', 'Title');
      const direction = sheet.getByRole('button', { name: /Sort direction/ });
      if ((await direction.getAttribute('aria-label'))?.includes('Descending'))
        await direction.click();
      await expect(direction).toHaveAccessibleName(/Ascending/);
      // Behind the open sheet (a drawer or a dialog covers it, the DOM is live).
      await expect.poll(() => titles(page)).toEqual(['Alpha', 'Beta', 'Delta', 'Gamma']);
      await direction.click();
      await expect.poll(() => titles(page)).toEqual(['Gamma', 'Delta', 'Beta', 'Alpha']);
      await pick(sheet, 'Sort by', 'Pages');
      await expect.poll(() => titles(page)).toEqual(['Alpha', 'Gamma', 'Beta', 'Delta']); // 300 200 100 50
      await expectNoHorizontalScroll(page);
      await closeSheet(page);

      // The in-progress list has its own settings (default: start date) and its own options.
      await page.getByRole('tab', { name: 'In progress' }).click();
      const second = await openSheet(page);
      await expect(second.getByRole('combobox', { name: 'Sort by' })).toHaveText('Start date');
      await expect(second.getByRole('switch', { name: 'Only favourite' })).toHaveCount(0);
      await expect(second.getByTestId('year-chips')).toHaveCount(0);
      await second.getByRole('combobox', { name: 'Sort by' }).click();
      await expect(page.getByRole('option', { name: 'Rating' })).toHaveCount(0);
      await page.keyboard.press('Escape'); // closes the listbox only
      await expect(page.getByRole('option')).toHaveCount(0);
      await closeSheet(page);

      // Persisted across a reload.
      await page.reload();
      await expect(page.getByTestId('book-card').first()).toBeVisible();
      await page.getByRole('tab', { name: 'Finished', exact: true }).click();
      const again = await openSheet(page);
      await expect(again.getByRole('combobox', { name: 'Sort by' })).toHaveText('Pages');
    });

    test('filters by favourite, format, finish year and tags', async ({ page }) => {
      const sheet = await openSheet(page);
      await sheet.getByRole('switch', { name: 'Only favourite' }).check();
      await expect(count(page)).toHaveText('2(4)');
      await pick(sheet, 'Filter by book format', 'Hardcover books');
      await expect(count(page)).toHaveText('1(4)');
      await expect.poll(() => titles(page)).toEqual(['Delta']);
      await pick(sheet, 'Filter by book format', 'All book formats');
      await sheet.getByRole('switch', { name: 'Only favourite' }).uncheck();
      await expect(count(page)).toHaveText('4');

      const years = sheet.getByTestId('year-chips');
      await expect(years.getByRole('button')).toHaveText(['Select all', '2024', '2023', '2022']);
      await years.getByRole('button', { name: '2023' }).click();
      await expect(count(page)).toHaveText('2(4)');
      await years.getByRole('button', { name: 'Select all' }).click();
      await expect(years.getByRole('button', { name: 'Select all' })).toHaveAttribute(
        'aria-pressed',
        'true',
      );
      await expect(count(page)).toHaveText('4');
      await years.getByRole('button', { name: 'Select all' }).click();
      await expect(years.getByRole('button', { name: 'Select all' })).toHaveAttribute(
        'aria-pressed',
        'false',
      );

      const tags = sheet.getByTestId('tag-chips');
      await expect(tags.getByRole('button')).toHaveText([
        'Select all',
        'Café',
        'drama',
        'sf',
        'wip',
      ]);
      await tags.getByRole('button', { name: 'sf' }).click();
      await expect(count(page)).toHaveText('2(4)');
      await tags.getByRole('button', { name: 'Café' }).click();
      const all = sheet.getByRole('switch', { name: 'Only books with all selected tags' });
      const out = sheet.getByRole('switch', { name: 'Filter out selected tags' });
      await all.check();
      await expect(count(page)).toHaveText('1(4)');
      await out.check();
      await expect(all).not.toBeChecked(); // AND and exclude exclude each other
      await expect(count(page)).toHaveText('2(4)'); // Gamma and Delta have neither sf nor Café
      await all.check();
      await expect(out).not.toBeChecked();
      await expectNoHorizontalScroll(page);
    });

    test('shows that filters are active and clears them', async ({ page }) => {
      await expect(page.getByTestId('filters-active')).toHaveCount(0);
      const sheet = await openSheet(page);
      await sheet.getByRole('switch', { name: 'Only favourite' }).check();
      await closeSheet(page);
      const indicator = page.getByTestId('filters-active');
      await expect(indicator).toBeVisible();
      await expect(count(page)).toHaveText('2(4)');
      await page.reload(); // filters are stored
      await expect(indicator).toBeVisible();
      await indicator.getByRole('button', { name: 'Clear filters' }).click();
      await expect(indicator).toHaveCount(0);
      await expect(count(page)).toHaveText('4');
    });

    test('keyboard only: Tab to the trigger, open it, Tab through the sheet, Esc restores focus', async ({
      page,
    }) => {
      // Phones open the sheet from the overflow menu, wider screens from the toolbar button.
      const trigger = page.getByRole('button', {
        name: isPhone(page) ? 'More actions' : 'Sort / filter',
      });
      await tabTo(page, trigger);
      await page.keyboard.press('Enter');
      if (isPhone(page)) {
        const item = page.getByRole('menuitem', { name: 'Sort / filter' });
        await expect(item).toBeFocused();
        await page.keyboard.press('Enter');
      }
      const sheet = page.getByRole('dialog', { name: 'Sort / filter' });
      await expect(sheet).toBeVisible();
      // Tab moves through the sheet's controls in order and never leaves it.
      const controls = [
        sheet.getByRole('combobox', { name: 'Sort by' }),
        sheet.getByRole('button', { name: /Sort direction/ }),
        sheet.getByRole('switch', { name: 'Only favourite' }),
      ];
      for (const control of controls) {
        await tabTo(page, control);
        expect(await sheet.evaluate((el) => el.contains(document.activeElement))).toBe(true);
      }
      await page.keyboard.press('Escape');
      await expect(sheet).toHaveCount(0);
      await expect(trigger).toBeFocused();
    });

    test('keyboard only: f opens the sheet, Tab reaches the controls, Esc closes', async ({
      page,
    }) => {
      await page.keyboard.press('f');
      const sheet = page.getByRole('dialog', { name: 'Sort / filter' });
      await expect(sheet).toBeVisible();
      const favourite = sheet.getByRole('switch', { name: 'Only favourite' });
      await tabTo(page, favourite);
      await page.keyboard.press('Space');
      await expect(count(page)).toHaveText('2(4)');
      const direction = sheet.getByRole('button', { name: /Sort direction/ });
      const before = await direction.getAttribute('aria-label');
      await tabTo(page, direction);
      await page.keyboard.press('Enter');
      await expect(direction).not.toHaveAttribute('aria-label', before!);
      // A chip is a button: Space/Enter toggles it.
      const chip = sheet.getByTestId('tag-chips').getByRole('button', { name: 'sf' });
      await tabTo(page, chip);
      await page.keyboard.press('Enter');
      await expect(chip).toHaveAttribute('aria-pressed', 'true');
      await page.keyboard.press('Escape');
      await expect(sheet).toHaveCount(0);
      // The page shortcuts work again once it is closed.
      await page.keyboard.press('/');
      await expect(page).toHaveURL(/\/search$/);
    });

    test('Display screen: reachable from the menu, switches the display, grid size and toggles persist', async ({
      page,
    }) => {
      if (isPhone(page)) {
        await page.getByRole('button', { name: 'More actions' }).click();
        await page.getByRole('menuitem', { name: 'Display' }).click();
      } else {
        await page.getByRole('button', { name: 'More actions' }).click();
        await page.getByRole('menuitem', { name: 'Display' }).click();
      }
      await expect(page).toHaveURL(/\/display$/);
      await expectNoHorizontalScroll(page);
      await expect(page.getByRole('slider')).toHaveCount(0); // list: no grid size
      await expect(page.getByRole('switch', { name: 'Show tags' })).toBeVisible();
      await expect(page.getByRole('switch', { name: 'Show sort attributes' })).toBeVisible();
      await expect(page.getByRole('switch', { name: 'Show book format' })).toBeVisible();
      // Compact list: only the book format applies (the compact cards ignore the other two).
      await page.getByRole('radio', { name: 'Compact list' }).check();
      await expect(page.getByRole('switch', { name: 'Show book format' })).toBeVisible();
      await expect(page.getByRole('switch', { name: 'Show tags' })).toHaveCount(0);
      await expect(page.getByRole('switch', { name: 'Show sort attributes' })).toHaveCount(0);

      await page.getByRole('radio', { name: 'Grid', exact: true }).check();
      await expect(page.getByRole('switch', { name: 'Show book format' })).toHaveCount(0);
      await expect(page.getByRole('switch', { name: 'Show tags' })).toHaveCount(0);
      await expect(page.getByRole('switch', { name: 'Show title over cover' })).toHaveCount(0);
      const slider = page.getByRole('slider', { name: /Grid size/ });
      await expect(slider).toHaveAttribute('aria-valuemin', '2');
      await expect(slider).toHaveAttribute('aria-valuemax', '4');
      await slider.focus();
      await page.keyboard.press('Home');
      await expect(page.getByTestId('grid-size-value')).toHaveText('(2)');
      await page.keyboard.press('ArrowRight');
      await page.keyboard.press('ArrowRight');
      await expect(page.getByTestId('grid-size-value')).toHaveText('(4)');
      await page.keyboard.press('End');
      await page.keyboard.press('ArrowLeft');
      await expect(page.getByTestId('grid-size-value')).toHaveText('(3)');
      await page.getByRole('radio', { name: 'Detailed grid' }).check();
      await expect(page.getByRole('switch', { name: 'Show title over cover' })).toBeVisible();
      await page.getByRole('switch', { name: 'Show number of books on top of the list' }).uncheck();

      await page.getByRole('button', { name: 'Back' }).click();
      await expect(page).toHaveURL(/\/$/);
      await expect(page.getByTestId('book-card').first()).toBeVisible();
      await expect(page.getByTestId('number-of-books')).toHaveCount(0);
      const columns = await page
        .locator('[data-index]')
        .first()
        .evaluate((el) => getComputedStyle(el).gridTemplateColumns.split(' ').length);
      if (isPhone(page)) expect(columns).toBe(3);
      else expect(columns).toBeGreaterThanOrEqual(3);
      await expectNoHorizontalScroll(page);

      await page.reload();
      await expect(page.getByTestId('book-card').first()).toBeVisible();
      await expect(page.getByTestId('number-of-books')).toHaveCount(0);
    });

    test('Display screen: keyboard only (arrow keys in the radio group, Space on switches)', async ({
      page,
    }) => {
      await page.goto('/display');
      const list = page.getByRole('radio', { name: 'List', exact: true });
      await list.focus();
      await page.keyboard.press('ArrowRight');
      await expect(page.getByRole('radio', { name: 'Compact list' })).toBeChecked();
      await page.keyboard.press('ArrowRight');
      await expect(page.getByRole('radio', { name: 'Grid', exact: true })).toBeChecked();
      await page.keyboard.press('ArrowLeft');
      await page.keyboard.press('ArrowLeft');
      await expect(list).toBeChecked();
      const format = page.getByRole('switch', { name: 'Show book format' });
      await format.focus();
      await page.keyboard.press('Space');
      await expect(format).not.toBeChecked();
    });
  });
}

test.describe('desktop side panel', () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test('page shortcuts do not fire while the panel is open', async ({ page }) => {
    await restoreLibrary(page, BOOKS);
    await expect(page.getByTestId('book-card').first()).toBeVisible();
    const sheet = await openSheet(page);
    await expect(sheet).toBeFocused();
    await page.keyboard.press('n'); // would open the new-book form
    await page.keyboard.press('/'); // would open the search
    await expect(page).toHaveURL(/\/$/);
    await expect(sheet).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(sheet).toHaveCount(0);
    await page.keyboard.press('/');
    await expect(page).toHaveURL(/\/search$/);
  });

  test('stays open next to the list, which remains usable, without horizontal scroll', async ({
    page,
  }) => {
    await restoreLibrary(page, BOOKS);
    await expect(page.getByTestId('book-card').first()).toBeVisible();
    const sheet = await openSheet(page);
    await expect(sheet).toHaveAttribute('aria-modal', 'false');
    await expectNoHorizontalScroll(page);
    // The cards are not covered by the panel.
    const panel = (await sheet.boundingBox())!;
    const widest = await page.evaluate(() =>
      Math.max(
        ...[...document.querySelectorAll('[data-testid=book-card]')].map(
          (c) => c.getBoundingClientRect().right,
        ),
      ),
    );
    expect(widest).toBeLessThanOrEqual(panel.x + 1);
    // Selecting a book works while the panel is open.
    await page
      .locator('[data-book-link]')
      .first()
      .click({ modifiers: ['Control'] });
    await expect(page.getByTestId('selection-count')).toHaveText('1 selected');
    await sheet.getByRole('switch', { name: 'Only favourite' }).check();
    await expect(page.getByTestId('number-of-books')).toHaveText('2(4)');
    await sheet.getByRole('button', { name: 'Close' }).click();
    await expect(sheet).toHaveCount(0);
  });
});
