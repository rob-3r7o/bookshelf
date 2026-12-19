// P3-8: the scanner dialog without a camera (plans/phase-3.md contract 9): runs in every browser,
// WebKit included, which has no fake camera. Getting no camera (NotFoundError) is stubbed, so the
// manual ISBN field is foregrounded; what the camera does is in scanner-camera.spec.ts.
import { expect, test, type Page } from '../fixtures';

const VIEWPORTS = [
  { name: 'phone 360x740', width: 360, height: 740 },
  { name: 'phone 390x844', width: 390, height: 844 },
  { name: 'desktop 1440x900', width: 1440, height: 900 },
] as const;

const ISBN = '9780306406157';

const noCamera = (page: Page) =>
  page.addInitScript(() => {
    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: {
        getUserMedia: () => Promise.reject(new DOMException('no camera', 'NotFoundError')),
      },
    });
  });

/** The router's own record of the current history entry. */
const entry = (page: Page) =>
  page.evaluate(() => {
    const state = history.state as { idx?: number; usr?: { bookshelfDialog?: boolean } } | null;
    return { idx: state?.idx ?? 0, marked: state?.usr?.bookshelfDialog === true };
  });

const dialog = (page: Page) => page.getByRole('dialog', { name: 'Scan a barcode' });
const openButton = (page: Page) => page.getByRole('button', { name: 'Open scanner' });
const manualField = (page: Page) => page.getByTestId('manual-isbn');

for (const vp of VIEWPORTS) {
  test.describe(vp.name, () => {
    test.use({ viewport: { width: vp.width, height: vp.height } });

    test('no camera: the instruction and the ISBN field are in front, keyboard only', async ({
      page,
    }) => {
      await noCamera(page);
      await page.goto('/#/dev/scanner');
      await expect(page.getByTestId('scanner-problem')).toHaveAttribute(
        'data-problem',
        'no-camera',
      );
      await expect(page.getByTestId('scanner-problem')).toContainText('Type the ISBN below');
      await expect(manualField(page)).toBeFocused();

      // Not a layout that scrolls sideways, and the field is on screen.
      const overflow = await page.evaluate(() => {
        const paper = document.querySelector('[role="dialog"]') as HTMLElement;
        return {
          page: document.documentElement.scrollWidth - document.documentElement.clientWidth,
          dialog: paper.scrollWidth - paper.clientWidth,
        };
      });
      expect(overflow).toEqual({ page: 0, dialog: 0 });
      await expect(manualField(page)).toBeInViewport();

      // An invalid ISBN is refused, then a valid one (with hyphens) is delivered with Enter.
      await page.keyboard.type('123');
      await page.keyboard.press('Enter');
      await expect(page.getByText('Enter a valid 13-digit ISBN')).toBeVisible();
      await manualField(page).fill('978-0-306-40615-7');
      await page.keyboard.press('Enter');
      await expect(page.getByTestId('scanned-isbn')).toHaveText(ISBN);
    });

    test('Esc closes it and focus goes back to the button; Enter opens it again', async ({
      page,
    }) => {
      await noCamera(page);
      await page.goto('/#/dev/scanner');
      await expect(dialog(page)).toBeVisible();
      // Opened by the page itself: nothing to return to but the fallback, the "Open scanner" button.
      await page.keyboard.press('Escape');
      await expect(dialog(page)).toBeHidden();
      await expect(page.getByTestId('scanner-closed')).toBeVisible();
      await expect(openButton(page)).toBeFocused();

      await page.keyboard.press('Enter');
      await expect(dialog(page)).toBeVisible();
      await page.keyboard.press('Escape');
      await expect(dialog(page)).toBeHidden();
      await expect(openButton(page)).toBeFocused();
    });
  });
}

test.describe('history', () => {
  test.beforeEach(async ({ page }) => {
    await noCamera(page);
    await page.goto('/?open=0#/dev/scanner');
    await expect(openButton(page)).toBeVisible();
  });

  test('opening adds one marker entry; browser Back closes the dialog and stays on the page', async ({
    page,
  }) => {
    const before = await entry(page);
    expect(before.marked).toBe(false);
    await openButton(page).click();
    await expect(dialog(page)).toBeVisible();
    expect(await entry(page)).toEqual({ idx: before.idx + 1, marked: true });

    await page.goBack();
    await expect(dialog(page)).toBeHidden();
    await expect(page.getByTestId('scanner-closed')).toBeVisible();
    expect(await entry(page)).toEqual(before);
    expect(page.url()).toContain('#/dev/scanner');
    // The trigger had focus when the dialog opened, and gets it back.
    await expect(openButton(page)).toBeFocused();
  });

  test('closing by Esc or by the button takes the marker entry away', async ({ page }) => {
    const before = await entry(page);
    for (const close of ['Escape', 'button'] as const) {
      await openButton(page).click();
      await expect(dialog(page)).toBeVisible();
      if (close === 'Escape') await page.keyboard.press('Escape');
      else await page.getByRole('button', { name: 'Close scanner' }).click();
      await expect(dialog(page)).toBeHidden();
      await expect.poll(() => entry(page)).toEqual(before);
    }
  });

  test('a reload on the marker entry comes back closed and steps over the marker', async ({
    page,
  }) => {
    const before = await entry(page);
    await openButton(page).click();
    await expect(dialog(page)).toBeVisible();
    await page.reload();
    await expect(openButton(page)).toBeVisible();
    await expect(dialog(page)).toBeHidden();
    await expect.poll(() => entry(page)).toEqual(before);
  });

  test('Forward onto the marker entry with the dialog closed steps back over it', async ({
    page,
  }) => {
    const before = await entry(page);
    await openButton(page).click();
    await expect(dialog(page)).toBeVisible();
    await page.goBack();
    await expect(dialog(page)).toBeHidden();
    await page.goForward();
    await expect.poll(() => entry(page)).toEqual(before);
    await expect(dialog(page)).toBeHidden();
  });

  test('typing an ISBN keeps focus handling intact after a Back', async ({ page }) => {
    await openButton(page).click();
    await expect(manualField(page)).toBeFocused();
    await page.goBack();
    await expect(dialog(page)).toBeHidden();
    await openButton(page).click();
    await expect(manualField(page)).toBeFocused();
    await page.keyboard.type(ISBN);
    await page.keyboard.press('Enter');
    await expect(page.getByTestId('scanned-isbn')).toHaveText(ISBN);
  });
});
