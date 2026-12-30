// Swiping between the lists of the books page: real touches in Chromium, made-up pointer events of a
// finger in the others (Playwright can only tap there).
import type { CDPSession } from '@playwright/test';
import { expect, test, type Page } from '../fixtures';
import { restoreLibrary } from '../helpers/library';
import { startSelecting } from '../helpers/select';

test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

const LIBRARY = [
  ...Array.from({ length: 30 }, (_, i) => ({ id: i + 1, title: `Read ${i + 1}`, status: 0 })),
  { id: 41, title: 'Now', status: 1 },
  { id: 42, title: 'Later', status: 2 },
];

const tab = (page: Page, name: string) => page.getByRole('tab', { name, exact: true });
const isOn = (page: Page, name: string) =>
  expect(tab(page, name)).toHaveAttribute('aria-selected', 'true');
const still = (page: Page) =>
  expect
    .poll(() =>
      page
        .getByRole('tabpanel')
        .locator(':scope > div')
        .evaluate((list) => {
          const { left } = list.getBoundingClientRect();
          return list.getAnimations().length + Math.abs(left);
        }),
    )
    .toBe(0);

type Point = readonly [x: number, y: number];
const sessions = new WeakMap<Page, CDPSession>();
async function swipe(
  page: Page,
  [x, y]: Point,
  [toX, toY]: Point,
  { pause = 16, hold = 0, lift = true } = {},
) {
  const points = Array.from({ length: 9 }, (_, i) => [
    x + ((toX - x) * i) / 8,
    y + ((toY - y) * i) / 8,
  ]);
  if (page.context().browser()?.browserType().name() === 'chromium') {
    const session = sessions.get(page) ?? (await page.context().newCDPSession(page));
    sessions.set(page, session);
    for (const [i, at] of points.entries()) {
      const touchPoints = [{ x: at[0]!, y: at[1]! }];
      const type = i === 0 ? 'touchStart' : 'touchMove';
      await session.send('Input.dispatchTouchEvent', { type, touchPoints });
      await page.waitForTimeout(pause);
    }
    await page.waitForTimeout(hold);
    if (lift) await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    return;
  }
  await page.evaluate(
    async ({ points, pause, hold, lift }) => {
      const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
      const target = document.elementFromPoint(points[0]![0]!, points[0]![1]!)!;
      const tell = (type: string, at: number[]) =>
        target.dispatchEvent(
          new PointerEvent(type, {
            ...{ bubbles: true, cancelable: true, pointerType: 'touch', isPrimary: true },
            ...{ pointerId: 7, clientX: at[0], clientY: at[1] },
          }),
        );
      for (const [i, at] of points.entries()) {
        tell(i === 0 ? 'pointerdown' : 'pointermove', at);
        await wait(pause);
      }
      await wait(hold);
      if (lift) tell('pointerup', points.at(-1)!);
    },
    { points, pause, hold, lift },
  );
}
const onward = (page: Page) => swipe(page, [320, 400], [100, 410]);
const backward = (page: Page) => swipe(page, [100, 400], [320, 390]);

test.beforeEach(async ({ page }) => {
  await restoreLibrary(page, LIBRARY);
  await page.goto('/');
  await expect(page.getByTestId('book-card').first()).toBeVisible();
});

test('goes on and back one list at a time, and stops at both ends', async ({ page }) => {
  await backward(page);
  await still(page);
  await isOn(page, 'Finished');
  for (const [name, title] of [
    ['In progress', 'Now'],
    ['For later', 'Later'],
    ['Unfinished', null],
    ['Unfinished', null],
  ] as const) {
    await onward(page);
    await isOn(page, name);
    if (title) await expect(page.getByTestId('book-card')).toHaveText(new RegExp(title));
    await still(page);
  }
  await expect(page).toHaveURL(/list=/);
  await backward(page); // Also in an empty list.
  await isOn(page, 'For later');
  await page.reload();
  await isOn(page, 'For later');
});

test('a short or taken back one changes nothing, and presses no book', async ({ page }) => {
  await swipe(page, [300, 400], [250, 400], { pause: 40, hold: 200 });
  await still(page);
  await isOn(page, 'Finished');
  await expect(page).not.toHaveURL(/\/book\//);
  // From the edge it is the phone's own "back".
  await swipe(page, [385, 400], [100, 400]);
  await isOn(page, 'Finished');
  // A press is still a press, once Chrome does not take it for the end of a quick movement any more.
  await page.waitForTimeout(700);
  await page.getByTestId('book-card').first().tap();
  await expect(page).toHaveURL(/\/book\/\d+$/);
});

test('the list follows the finger, and the page does not get wider', async ({ page }) => {
  await swipe(page, [320, 400], [260, 400], { lift: false });
  const { left, over } = await page
    .getByRole('tabpanel')
    .locator(':scope > div')
    .evaluate((list) => ({
      left: Math.round(list.getBoundingClientRect().left),
      over: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    }));
  expect(left).toBe(-60);
  expect(over).toBe(0);
});

test('up and down is scrolling; a list is found again where it was left', async ({
  page,
  browserName,
}) => {
  if (browserName === 'chromium') {
    await swipe(page, [200, 700], [230, 250]);
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(200);
  } else {
    await swipe(page, [200, 700], [230, 250]);
    await page.evaluate(() => window.scrollTo(0, 500));
  }
  await isOn(page, 'Finished');
  await page.waitForTimeout(700); // Until it has run out.
  const before = await page.evaluate(() => window.scrollY);
  await onward(page);
  await isOn(page, 'In progress');
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0);
  await still(page);
  await backward(page);
  await isOn(page, 'Finished');
  await expect
    .poll(() => page.evaluate((at) => Math.abs(window.scrollY - at), before))
    .toBeLessThan(5);
});

test('a long list of uneven books is found again far down, also after a tab was pressed', async ({
  page,
}) => {
  await restoreLibrary(page, [
    ...Array.from({ length: 120 }, (_, i) => ({
      ...{ id: i + 1, title: `Read ${i + 1} ${'and so on '.repeat((i * 7) % 23)}`, status: 0 },
      ...(i % 3 === 0 && { subtitle: 'A subtitle', publisher: 'A publisher' }),
    })),
    { id: 141, title: 'Now', status: 1 },
  ]);
  await page.goto('/');
  await expect(page.getByTestId('book-card').first()).toBeVisible();
  // Every row is measured on the way down, as when a reader scrolls.
  for (let end = -1; ;) {
    const at = await page.evaluate(() => {
      window.scrollBy(0, 600);
      return window.scrollY;
    });
    await page.waitForTimeout(40);
    if (at === end) break;
    end = at;
  }
  const inMiddle = () =>
    page.evaluate(() => {
      const link = document.elementFromPoint(195, 400)?.closest('[data-testid="book-card"]');
      return link?.getAttribute('data-book-id') ?? null;
    });
  for (const how of ['swipe', 'tab'] as const) {
    const [before, top] = [await inMiddle(), await page.evaluate(() => window.scrollY)];
    expect(top).toBeGreaterThan(8000);
    if (how === 'swipe') await onward(page);
    // As a shortcut does it, for which the page stays where it is.
    else await tab(page, 'In progress').evaluate((button) => (button as HTMLElement).click());
    await isOn(page, 'In progress');
    await still(page);
    await backward(page);
    await isOn(page, 'Finished');
    await still(page);
    await expect.poll(inMiddle).toBe(before);
    await expect
      .poll(() => page.evaluate((at) => Math.abs(window.scrollY - at), top))
      .toBeLessThan(5);
  }
});

test('changed by something else in the middle of a swipe, the next list is in its place', async ({
  page,
}) => {
  await swipe(page, [320, 400], [260, 400], { lift: false });
  await tab(page, 'For later').evaluate((button) => (button as HTMLElement).click());
  await isOn(page, 'For later');
  await still(page);
});

test('what is selected stays selected', async ({ page }) => {
  await startSelecting(page);
  await page.getByTestId('book-card').first().tap();
  await expect(page.getByTestId('selection-count')).toContainText('1');
  await onward(page);
  await isOn(page, 'In progress');
  await expect(page.getByTestId('selection-count')).toContainText('1');
});

test('a mouse does not swipe', async ({ page }) => {
  await page.mouse.move(320, 832 - 30);
  await page.mouse.down();
  await page.mouse.move(80, 832 - 30, { steps: 8 });
  await page.mouse.up();
  await isOn(page, 'Finished');
});

test('in a right-to-left language the other way round', async ({ page }) => {
  await page.evaluate(() =>
    localStorage.setItem('bookshelf:pref:v1:Locale', JSON.stringify({ locale: 'ar-SA' })),
  );
  await page.goto('/');
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
  await expect(page.getByTestId('book-card').first()).toBeVisible();
  await backward(page);
  await expect(page.getByRole('tab').nth(1)).toHaveAttribute('aria-selected', 'true');
  await still(page);
  await onward(page);
  await expect(page.getByRole('tab').nth(0)).toHaveAttribute('aria-selected', 'true');
});
