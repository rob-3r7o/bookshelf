// Books from earlier online copies (plans/sync/older-copies.md), between two browsers and the site's
// real server code. The rules are in tests/logic/sync/older-copies.test.ts; here is what a reader does.
import { expect, type Locator, type Page } from '../fixtures';
import { device, openAccount, test } from '../helpers/devices';
import { useLanguage } from '../helpers/language';
import { layoutProblems } from '../helpers/layout';
import type { BookSpec } from '../helpers/library';

test.describe.configure({ timeout: 90_000 });

const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const spec = (n: number, title: string, extra: Record<string, unknown> = {}): BookSpec => ({
  id: n,
  title,
  status: 0,
  extra: { uuid: uuid(n), ...extra },
});

const part = (page: Page) => page.getByTestId('syncing');
const opener = (page: Page) =>
  part(page).getByRole('button', { name: 'Books from earlier copies' });
const dialog = (page: Page) => page.getByRole('dialog', { name: 'Books from earlier copies' });
const copies = (page: Page) => dialog(page).getByRole('button', { name: /^\u2066?Copy of / });
/** In a page from right to left, English texts and what is put into them have marks of their direction. */
const DONE = /^\u2066?(Done\.|Everything is up to date\.)/;

async function start(page: Page) {
  await part(page).getByRole('button', { name: 'Start syncing' }).click();
  await part(page).getByRole('switch').uncheck();
  await expect(part(page).getByTestId('sync-result')).toHaveText(DONE);
}
async function sync(page: Page) {
  await part(page).getByRole('button', { name: 'Sync now' }).click();
  await expect(part(page).getByTestId('sync-result')).toHaveText(DONE);
}
const deleteForGood = (page: Page, ...ids: number[]) =>
  page.evaluate(
    (uuids) =>
      window.__bookshelf!.db.batch(
        uuids.map((one) => ({ sql: 'DELETE FROM booksTable WHERE uuid = ?', bind: [one] })),
      ),
    ids.map(uuid),
  );
const books = (page: Page) =>
  page.evaluate(async () => {
    const rows = await window.__bookshelf!.db.select(
      'SELECT title, notes, uuid FROM booksTable WHERE deleted = 0 ORDER BY title',
    );
    return rows.map(({ title, notes, uuid: id }) => ({ title, notes, uuid: id }));
  });
async function tabTo(page: Page, target: Locator) {
  for (let i = 0; i < 40; i++) {
    if (await target.evaluate((el) => el === document.activeElement)) break;
    await page.keyboard.press('Tab');
  }
  await expect(target).toBeFocused();
}

test('a book that was deleted for good comes back, and stays on both devices', async ({
  site,
  context,
  other,
}) => {
  const phone = await device(site, context, [
    spec(1, 'Alpha'),
    spec(2, 'Beta', { notes: 'lent to Bob' }),
    spec(3, 'Gamma'),
  ]);
  await expect(opener(phone)).toHaveCount(0);
  await start(phone);
  const laptop = await device(site, other, []);
  await start(laptop);
  await deleteForGood(phone, 2, 3);
  await sync(phone);
  // Here too, and nobody knows of it yet.
  await deleteForGood(laptop, 2);

  // By keyboard.
  await opener(phone).focus();
  await phone.keyboard.press('Enter');
  await expect(copies(phone)).toHaveCount(1);
  await tabTo(phone, copies(phone).first());
  await phone.keyboard.press('Enter');
  await expect(dialog(phone)).toContainText('Books in it that are not here: 2');
  await expect(dialog(phone).getByRole('checkbox', { checked: true })).toHaveCount(0);
  await tabTo(phone, dialog(phone).getByRole('checkbox', { name: /^Beta/ }));
  await phone.keyboard.press('Space');
  const add = dialog(phone).getByRole('button', { name: 'Add to my library: 1' });
  await tabTo(phone, add);
  await phone.keyboard.press('Enter');
  const added = dialog(phone).getByRole('heading', { name: 'Books added: 1' });
  await expect(added).toBeFocused();
  // It is not offered a second time.
  await dialog(phone).getByRole('button', { name: 'Other copies' }).click();
  await copies(phone).last().click();
  await expect(dialog(phone)).toContainText('Books in it that are not here: 1');
  await expect(dialog(phone).getByRole('checkbox', { name: /^Beta/ })).toHaveCount(0);
  await phone.keyboard.press('Escape');
  await expect(dialog(phone)).toHaveCount(0);
  await expect(opener(phone)).toBeFocused();

  for (const page of [phone, laptop, phone, laptop]) await sync(page);
  const [alpha, beta, ...more] = await books(phone);
  expect(more).toEqual([]);
  expect(alpha).toMatchObject({ title: 'Alpha', uuid: uuid(1) });
  expect(beta).toMatchObject({ title: 'Beta', notes: 'lent to Bob' });
  expect(beta!.uuid).not.toBe(uuid(2));
  expect(await books(laptop)).toEqual([alpha, beta]);
  site.requests.length = 0;
  for (const page of [phone, laptop]) await sync(page);
  expect(site.requests).toEqual(['GET head', 'GET head']);
});

test('without a connection it says so, and goes on when there is one', async ({
  site,
  context,
}) => {
  const page = await device(site, context, [spec(1, 'Alpha'), spec(2, 'Beta')]);
  await start(page);
  await deleteForGood(page, 2);
  await sync(page);
  site.wire = () => 'lost';
  await opener(page).click();
  await expect(dialog(page).getByRole('note')).toContainText('cannot be reached right now');
  site.wire = () => 'ok';
  await dialog(page).getByRole('button', { name: 'Try again' }).click();
  await expect(copies(page)).toHaveCount(1);
  site.wire = () => 'lost';
  await copies(page).click();
  await expect(dialog(page).getByRole('note')).toContainText('cannot be reached right now');
  await expect(dialog(page).getByRole('note')).toBeFocused();
  site.wire = () => 'ok';
  await copies(page).click();
  await dialog(page).getByRole('checkbox', { name: 'Select all' }).check();
  await dialog(page).getByRole('button', { name: 'Add to my library: 1' }).click();
  await dialog(page).getByRole('link', { name: /^Beta/ }).click();
  await expect(page).toHaveURL(/\/book\/\d+$/);
  await expect(page.getByText('Beta', { exact: true }).first()).toBeVisible();
});

test('nothing could be added: that is in view and has the focus, also below a long list', async ({
  site,
  context,
}) => {
  const page = await device(
    site,
    context,
    Array.from({ length: 41 }, (_, i) => spec(i + 1, `Book ${i + 1}`)),
  );
  await page.setViewportSize({ width: 360, height: 640 });
  await start(page);
  await deleteForGood(page, ...Array.from({ length: 40 }, (_, i) => i + 2));
  await sync(page);
  await opener(page).click();
  await copies(page).click();
  await dialog(page).getByRole('checkbox', { name: 'Select all' }).check();
  // In the middle: with another length or end, the row would not be believed at all.
  await page.evaluate(async () => {
    const { db } = window.__bookshelf!;
    const [row] = await db.select('SELECT base FROM web_sync');
    const base = (row!.base as Uint8Array).slice().fill(255, 10, 60);
    await db.batch([{ sql: 'UPDATE web_sync SET base = ?', bind: [base] }]);
  });
  await dialog(page).getByRole('listitem').last().scrollIntoViewIfNeeded();
  const add = dialog(page).getByRole('button', { name: 'Add to my library: 40' });
  await add.focus();
  await page.keyboard.press('Enter');
  const note = dialog(page).getByRole('note');
  await expect(note).toContainText('not known whether these books still fit');
  await expect(note).toBeFocused();
  await expect(note).toBeInViewport({ ratio: 0.9 });
  await expect(add).toBeVisible();
  expect((await books(page)).map(({ title }) => title)).toEqual(['Book 1']);
});

test('a copy far down the list cannot be opened: that is in view and has the focus', async ({
  site,
  context,
}) => {
  const page = await device(site, context, [spec(1, 'Alpha')]);
  await start(page);
  // More than these are not kept on one day: a small screen and large text make the list long.
  for (let n = 0; n < 2; n++) {
    await page.evaluate(
      (notes) =>
        window.__bookshelf!.db.batch([{ sql: 'UPDATE booksTable SET notes = ?', bind: [notes] }]),
      `note ${n}`,
    );
    await sync(page);
  }
  await page.setViewportSize({ width: 360, height: 500 });
  await page.evaluate(() => (document.documentElement.style.fontSize = '32px'));
  await opener(page).click();
  await expect(copies(page)).toHaveCount(2);
  site.wire = () => 'lost';
  await copies(page).last().focus();
  await expect(dialog(page).getByText(/^While you sync/)).not.toBeInViewport();
  await page.keyboard.press('Enter');
  const note = dialog(page).getByRole('note');
  await expect(note).toContainText('cannot be reached right now');
  await expect(note).toBeFocused();
  // Such large text fills the screen: where it begins.
  await expect(note.locator('svg').first()).toBeInViewport({ ratio: 0.9 });
  // Again: the copies are still there.
  site.wire = () => 'ok';
  await tabTo(page, copies(page).last());
  await page.keyboard.press('Enter');
  await expect(dialog(page)).toContainText('Books in it that are not here: 0');
  await expect(note).toHaveCount(0);
});

for (const [name, viewport, scheme, font, language] of [
  ['phone, dark', { width: 360, height: 640 }, 'dark', '16px'],
  ['phone, text at 200 %', { width: 390, height: 844 }, 'light', '32px'],
  ['desktop', { width: 1440, height: 900 }, 'light', '16px'],
  ['right to left', { width: 360, height: 740 }, 'light', '16px', 'ar-SA'],
] as const satisfies readonly (readonly [
  string,
  { width: number; height: number },
  'dark' | 'light',
  string,
  string?,
])[])
  test(`fits: ${name}`, async ({ site, context }, info) => {
    if (language) await useLanguage(context, language);
    const long = 'A rather long title of a book that is not short at all';
    const page = await device(site, context, [
      spec(1, long, { isbn: '9780306406157' }),
      spec(2, long, { author: 'Somebody with a long name', isbn: '9780306406157' }),
      ...Array.from({ length: 60 }, (_, i) => spec(i + 3, `Book ${i + 1}`)),
    ]);
    await page.setViewportSize(viewport);
    await page.emulateMedia({ colorScheme: scheme });
    await openAccount(page);
    await start(page);
    await deleteForGood(page, ...Array.from({ length: 61 }, (_, i) => i + 2));
    await sync(page);
    await page.evaluate((size) => (document.documentElement.style.fontSize = size), font);
    await page.evaluate(() => document.fonts.ready.then(() => undefined));
    const look = async (step: string) => {
      expect(await layoutProblems(page), step).toEqual([]);
      await page.screenshot({ path: info.outputPath(`${step}.png`) });
    };
    await look('page');
    await opener(page).click();
    await expect(page.locator('.MuiDialog-container')).toHaveCSS('opacity', '1');
    await expect(copies(page)).toHaveCount(1);
    await look('copies');
    await copies(page).click();
    await expect(dialog(page).getByRole('listitem')).toHaveCount(50);
    await look('books');
    await dialog(page)
      .getByRole('button', { name: /11\W*\)/ })
      .click();
    await expect(dialog(page).getByRole('listitem')).toHaveCount(61);
    await expect(dialog(page).getByRole('listitem').nth(50)).toBeFocused();
    await dialog(page).getByRole('checkbox').first().check();
    await dialog(page)
      .getByRole('button', { name: /Add to my library: \W*61/ })
      .click();
    await expect(dialog(page).getByRole('heading', { name: /Books added: \W*61/ })).toBeFocused();
    await look('added');
  });
