// P5B-2: the diagnostics page on a phone and a desktop: facts and counts, asking for the data to be
// kept, the database check, and a copied report with nothing of the books in it.
import { expect, test, type Locator, type Page } from '../fixtures';
import { restoreLibrary } from '../helpers/library';

const VIEWPORTS = [
  { name: 'phone 360x740', width: 360, height: 740 },
  { name: 'desktop 1440x900', width: 1440, height: 900 },
] as const;

const BOOKS = [
  { id: 1, title: 'Zanzibar Title', author: 'Quokka Author', status: 0, cover: 1 as const },
  { id: 2, title: 'Zanzibar Other', status: 2, tags: ['quokka-tag'] },
  { id: 3, title: 'Zanzibar Gone', status: 0, deleted: true },
];
const SECRETS = /zanzibar|quokka/i;

const root = (page: Page) => page.getByTestId('route-settings-diagnostics');
const value = (page: Page, label: string) =>
  root(page)
    .locator('dt', { hasText: new RegExp(`^${label}$`) })
    .locator('+ dd');
const button = (page: Page, name: string) => root(page).getByRole('button', { name });

const noHorizontalScroll = async (page: Page) =>
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    ),
  ).toBe(0);

async function tabTo(page: Page, target: Locator) {
  for (let i = 0; i < 40; i++) {
    if (await target.evaluate((el) => el === document.activeElement)) return;
    await page.keyboard.press('Tab');
  }
  await expect(target).toBeFocused();
}

/**
 * The answers of a browser that has not yet promised anything, and a clipboard whose text the test
 * can read in every browser. `refuse`: the clipboard refuses.
 */
async function browser(page: Page, { refuse = false } = {}) {
  await page.addInitScript((refuse) => {
    let kept = false;
    StorageManager.prototype.persisted = () => Promise.resolve(kept);
    StorageManager.prototype.persist = () => {
      // The request at start is refused; the one from the page is granted.
      kept = location.pathname === '/settings/diagnostics';
      return Promise.resolve(kept);
    };
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: {
        writeText: (text: string) => {
          if (refuse) return Promise.reject(new DOMException('no', 'NotAllowedError'));
          (window as unknown as { copied: string }).copied = text;
          return Promise.resolve();
        },
      },
    });
  }, refuse);
}

const copied = (page: Page) =>
  page.evaluate(() => (window as unknown as { copied?: string }).copied ?? '');

for (const vp of VIEWPORTS) {
  test.describe(vp.name, () => {
    test.use({ viewport: { width: vp.width, height: vp.height } });

    test('facts, asking again, the database check and the copied report', async ({ page }) => {
      await browser(page);
      await restoreLibrary(page, BOOKS);
      await page.goto('/settings');
      await page.getByRole('link', { name: /^Diagnostics/ }).click();

      await expect(value(page, 'Books')).toHaveText('2');
      await expect(value(page, 'Deleted books')).toHaveText('1');
      await expect(value(page, 'Books with a cover')).toHaveText('1');
      await expect(value(page, 'Cover pictures missing')).toHaveText('0');
      await expect(value(page, 'Reading goals')).toHaveText('1');
      await expect(value(page, 'Browser')).toContainText('Mozilla');
      await expect(value(page, 'Opened as')).toHaveText('Browser tab');
      await expect(value(page, 'Use without internet')).toHaveText('Ready', { timeout: 30_000 });
      await expect(value(page, 'Space used')).toHaveText(/^[\d.]+ (B|KB|MB|GB)$/);
      await noHorizontalScroll(page);

      const ask = button(page, 'Ask the browser to keep my data');
      await tabTo(page, ask);
      await expect(ask).toHaveCSS('outline-style', 'solid');
      await page.keyboard.press('Enter');
      await expect(ask).toHaveAttribute('aria-disabled', 'true');
      await expect(ask).toBeFocused();
      await expect(root(page).getByRole('status')).toContainText('agreed not to delete');

      const check = button(page, 'Check the database');
      await tabTo(page, check);
      await page.keyboard.press('Enter');
      await expect(root(page).getByRole('note')).toHaveText('OK. No problems were found.');
      await expect(root(page).getByRole('status')).toHaveText('OK. No problems were found.');
      await expect(check).toBeFocused();

      const copy = button(page, 'Copy report');
      await tabTo(page, copy);
      await page.keyboard.press('Enter');
      await expect(root(page).getByRole('status')).toHaveText('Report copied.');
      const report = await copied(page);
      for (const line of [
        'Books: 2',
        'Deleted books: 1',
        'Covers expected: 1',
        'Covers missing: 0',
        'Reading goals: 1',
        'Browser promised to keep data: yes',
        'Database check: OK',
      ])
        expect(report.split('\n')).toContain(line);
      expect(report).not.toMatch(SECRETS);
      await expect(root(page)).not.toContainText(SECRETS);
      await noHorizontalScroll(page);
    });

    test('a clipboard that refuses: the report can be selected', async ({ page }) => {
      await browser(page, { refuse: true });
      await page.goto('/settings/diagnostics');
      await expect(value(page, 'Books')).toHaveText('0');
      await button(page, 'Copy report').click();
      const field = root(page).getByRole('textbox', { name: 'Report text' });
      await expect(field).toBeFocused();
      await expect(field).toHaveValue(/^Report: Bookshelf diagnostics\n/);
      await expect(field).not.toBeEditable();
      expect(
        await field.evaluate((el: HTMLTextAreaElement) => el.selectionEnd - el.selectionStart),
      ).toBe((await field.inputValue()).length);
      await noHorizontalScroll(page);
    });
  });
}
