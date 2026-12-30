// Syncing by itself (plans/sync/automatic.md), between two browsers and the site's real server code.
// When it runs is in tests/logic/sync/auto-sync.test.ts; here is what a reader sees of it, or does not.
import type { BrowserContext } from '@playwright/test';
import { expect, type Locator, type Page } from '../fixtures';
import { device, openAccount, test } from '../helpers/devices';
import { layoutProblems } from '../helpers/layout';
import { restoreLibrary, type BookSpec } from '../helpers/library';

test.describe.configure({ timeout: 90_000 });

const WAITS = 'Syncing is waiting for you';
const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const reading = (n: number, title: string): BookSpec => ({
  id: n,
  title,
  status: 1,
  pages: 300,
  extra: { uuid: uuid(n) },
});

const part = (page: Page) => page.getByTestId('syncing');
const button = (page: Page, name: string) => part(page).getByRole('button', { name });
const auto = (page: Page) => part(page).getByRole('switch', { name: 'Sync automatically' });
const question = (page: Page) => part(page).getByTestId('sync-question');
const line = (page: Page) => page.getByTestId('progress-line');
const dialog = (page: Page) => page.getByRole('dialog', { name: 'Reading progress' });

/** The page keeps its own time from here on, which the tests can make pass. */
const ownTime = (...contexts: BrowserContext[]) =>
  Promise.all(contexts.map((context) => context.clock.install()));
/** It is not in the middle of an attempt: each is written down when it begins and when it ends. */
const quiet = (page: Page) =>
  expect
    .poll(() =>
      page.evaluate(
        (key) =>
          (JSON.parse(localStorage.getItem(key) ?? 'null') as { open?: number } | null)?.open,
        'bookshelf:autosync:v1',
      ),
    )
    .toBeUndefined();
/** Not while something is under way: the jump would end its time limit too, and it is sent again. */
async function minutes(page: Page, count: number) {
  await quiet(page);
  await page.clock.fastForward(count * 60_000);
}

async function start(page: Page) {
  await button(page, 'Start syncing').click();
  await expect(part(page).getByTestId('sync-result')).toHaveText(/^(Done\.|Everything is up to)/);
}

/** The reader looks at something else, and comes back. */
async function setVisible(page: Page, visible: boolean) {
  if (!visible) await quiet(page);
  await page.evaluate(
    (state) => {
      Object.defineProperty(document, 'visibilityState', { configurable: true, value: state });
      document.dispatchEvent(new Event('visibilitychange'));
    },
    visible ? 'visible' : 'hidden',
  );
}

async function openBook(page: Page) {
  await page.goto('/book/1');
  await expect(page.getByTestId('update-progress')).toBeVisible();
}
async function note(page: Page, at: string) {
  await page.getByTestId('update-progress').click();
  await dialog(page).getByLabel('Current page').fill(at);
  await dialog(page).getByRole('button', { name: 'Save' }).click();
  await expect(dialog(page)).toHaveCount(0);
}
async function tabTo(page: Page, target: Locator) {
  for (let i = 0; i < 40; i++) {
    if (await target.evaluate((el) => el === document.activeElement)) break;
    await page.keyboard.press('Tab');
  }
  await expect(target).toBeFocused();
}

test('what is noted on one device is on the other when it is seen again, but not under a dialog', async ({
  site,
  context,
  other,
}) => {
  await ownTime(context, other);
  const phone = await device(site, context, [reading(1, 'Alpha')]);
  await start(phone);
  await expect(auto(phone)).toBeChecked();
  const laptop = await device(site, other, []);
  await start(laptop);
  const count = (what: string) => site.requests.filter((request) => request === what).length;
  /** Time goes by until this device has sent. */
  const sent = async (page: Page, before: number) => {
    await expect(async () => {
      await minutes(page, 6);
      await quiet(page);
      expect(count('PUT copy')).toBe(before + 1);
    }).toPass();
  };

  // An hour each time: the more a device has asked, the longer it waits.
  // It looks for the first time when it may, and then has no reason to until the app is opened.
  let heads = count('GET head');
  await minutes(laptop, 60);
  await expect.poll(() => count('GET head')).toBe(heads + 1);
  await minutes(laptop, 60);
  await openBook(laptop);
  await expect.poll(() => count('GET head')).toBe(heads + 2);
  await setVisible(laptop, false);

  await openBook(phone);
  let puts = count('PUT copy');
  await note(phone, '120');
  await sent(phone, puts);
  await expect(line(laptop)).toHaveCount(0);
  await minutes(laptop, 60);
  await setVisible(laptop, true);
  await expect(line(laptop)).toHaveText('Page 120 of 300 · 40%');

  // Under an open dialog nothing changes, and what was typed stays.
  await setVisible(laptop, false);
  puts = count('PUT copy');
  await note(phone, '150');
  await sent(phone, puts);
  await minutes(laptop, 60);
  await laptop.getByTestId('update-progress').click();
  await dialog(laptop).getByLabel('Current page').fill('130');
  heads = count('GET head');
  await setVisible(laptop, true);
  await minutes(laptop, 30);
  await expect(dialog(laptop).getByLabel('Current page')).toHaveValue('130');
  expect(count('GET head')).toBe(heads);
  await expect(line(laptop)).toHaveText('Page 120 of 300 · 40%');
  await laptop.keyboard.press('Escape');
  await expect(line(laptop)).toHaveText('Page 150 of 300 · 50%');
});

test('switched off by keyboard: nothing is asked any more; on again, it goes on', async ({
  site,
  context,
}) => {
  await ownTime(context);
  const page = await device(site, context, [reading(1, 'Alpha')]);
  await start(page);
  await tabTo(page, auto(page));
  await page.keyboard.press('Space');
  await expect(auto(page)).not.toBeChecked();
  const before = site.requests.length;
  await openBook(page);
  await note(page, '120');
  for (let i = 0; i < 4; i++) await minutes(page, 30);
  await openAccount(page);
  await minutes(page, 30);
  await expect(auto(page)).not.toBeChecked();
  expect(site.requests).toHaveLength(before);

  await auto(page).check();
  await expect(async () => {
    await minutes(page, 1);
    expect(site.requests.slice(before)).toEqual(['GET head', 'PUT copy']);
  }).toPass();
});

test('what syncs by itself cannot be loaded: said, and tried again when the app is online', async ({
  site,
  context,
}, info) => {
  await ownTime(context);
  const page = await device(site, context, [reading(1, 'Alpha')]);
  await start(page);
  const files = /\/assets\/auto-syncing-[^/]*\.js/;
  let asked = 0;
  await context.route(files, (route) => {
    asked++;
    return route.abort();
  });
  await openAccount(page);
  await expect(part(page)).not.toContainText('could not be loaded');
  await expect(async () => {
    await page.clock.fastForward(4000);
    expect(asked).toBeGreaterThan(0);
  }).toPass();
  await expect(part(page)).toContainText('Automatic syncing could not be loaded');
  await expect(button(page, 'Reload the page')).toBeVisible();
  await page.setViewportSize({ width: 320, height: 640 });
  await page.evaluate(() => (document.documentElement.style.fontSize = '32px'));
  expect(await layoutProblems(page)).toEqual([]);
  await page.screenshot({ path: info.outputPath('missing.png'), fullPage: true });

  await context.unroute(files);
  await page.evaluate(() => window.dispatchEvent(new Event('online')));
  await expect(part(page)).not.toContainText('could not be loaded');
  const before = site.requests.length;
  await expect(async () => {
    await minutes(page, 6);
    expect(site.requests.slice(before)).toContain('GET head');
  }).toPass();
});

for (const [name, viewport, font] of [
  ['small phone, text at 200 %, by keyboard', { width: 320, height: 640 }, '32px'],
  ['desktop', { width: 1440, height: 900 }, '16px'],
] as const)
  test(`the reader is needed: a dot and a message lead to the question (${name})`, async ({
    site,
    context,
  }, info) => {
    await ownTime(context);
    const page = await device(site, context, [reading(1, 'Alpha')]);
    await page.setViewportSize(viewport);
    await start(page);
    await restoreLibrary(page, [reading(7, 'Old')]);
    await page.goto('/');
    const larger = () =>
      page.evaluate((size) => (document.documentElement.style.fontSize = size), font);
    await larger();
    const look = async (step: string) => {
      expect(await layoutProblems(page), step).toEqual([]);
      await page.screenshot({ path: info.outputPath(`${step}.png`) });
    };
    const isPhone = viewport.width < 600;
    const place = isPhone
      ? page.getByRole('button', { name: `More actions. ${WAITS}` })
      : page.getByRole('link', { name: `Settings. ${WAITS}` });
    await expect(place).toHaveCount(0);
    const open = page.getByRole('button', { name: 'Open', exact: true });
    await expect(async () => {
      await page.clock.fastForward(4000);
      await expect(open).toBeVisible({ timeout: 500 });
    }).toPass();
    await expect(place).toBeVisible();
    await look('message');
    if (isPhone) {
      await open.focus();
      await page.keyboard.press('Enter');
    } else await open.click();
    // Asked at once, as it was found.
    await expect(question(page)).toContainText('replaced by a backup');
    await look('question');

    // Opened anew it is not known what exactly: said, with the way to it, and not asked by itself.
    const before = site.requests.length;
    await page.goto('/settings');
    await larger();
    const account = page.getByRole('link', { name: /^Account/ });
    await expect(account).toContainText(WAITS);
    await look('settings');
    await account.click();
    await expect(part(page)).toContainText('The library here was replaced by a backup.');
    await minutes(page, 30);
    expect(site.requests).toHaveLength(before);
    await look('account');
    await button(page, 'Sync now').click();
    await question(page)
      .getByRole('radio', { name: /^The library online/ })
      .check();
    await button(page, 'Continue').click();
    await expect(part(page).getByTestId('sync-result')).toHaveText(/^Done\./);
    await page.goto('/');
    await expect(page.getByRole('button', { name: 'More actions', exact: true })).toBeVisible();
    await expect(page.getByRole('link', { name: new RegExp(WAITS) })).toHaveCount(0);
  });
