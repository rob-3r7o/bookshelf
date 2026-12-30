// Covers between two browsers, from the account page to the site's real server code
// (plans/sync/covers-screens.md). Its rules are in tests/logic/sync/covers; here is what a reader does
// and sees, with pictures that are made here and really decoded. Syncing by hand, as in sync.spec.ts.
import type { BrowserContext } from '@playwright/test';
import { expect, type Locator, type Page } from '../fixtures';
import { device, openAccount, test, type Site } from '../helpers/devices';
import { chooseCover } from '../helpers/cover';
import { layoutProblems } from '../helpers/layout';
import type { BookSpec } from '../helpers/library';

test.describe.configure({ timeout: 120_000 });

const WAITS = 'Syncing is waiting for you';
const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const spec = (n: number, title: string, picture?: Buffer): BookSpec => ({
  id: n,
  title,
  status: 0,
  extra: { uuid: uuid(n) },
  ...(picture && { picture }),
});

/** A cover of 200 x 300 pixels: one colour, and a word on it. Made by the browser itself. */
async function picture(context: BrowserContext, hue: number, word: string): Promise<Buffer> {
  const page = await context.newPage();
  const data = await page.evaluate(
    ([hue, word]) => {
      const canvas = document.createElement('canvas');
      canvas.width = 200;
      canvas.height = 300;
      const draw = canvas.getContext('2d')!;
      draw.fillStyle = `hsl(${hue}, 60%, 45%)`;
      draw.fillRect(0, 0, 200, 300);
      draw.fillStyle = 'white';
      draw.font = 'bold 44px sans-serif';
      draw.textAlign = 'center';
      draw.fillText(word, 100, 160);
      return canvas.toDataURL('image/jpeg', 0.9).split(',')[1]!;
    },
    [hue, word] as const,
  );
  await page.close();
  return Buffer.from(data, 'base64');
}

const part = (page: Page) => page.getByTestId('syncing');
const covers = (page: Page) => page.getByTestId('covers');
const button = (page: Page, name: string | RegExp) => part(page).getByRole('button', { name });
const result = (page: Page) => part(page).getByTestId('sync-result');
const counts = (page: Page) => covers(page).getByTestId('covers-counts');
const ask = (page: Page) => page.getByRole('dialog', { name: 'Sync covers too?' });
const compare = (page: Page) => page.getByRole('dialog', { name: 'Compare the covers' });
const counted = (here: number, online: number) => `Covers here: ${here}. Online: ${online}.`;
const DONE = /^(Done\.|Everything is up to date\.)/;

async function start(page: Page) {
  await button(page, 'Start syncing').click();
  await part(page).getByRole('switch').uncheck();
  await expect(result(page)).toHaveText(DONE);
}
async function sync(page: Page) {
  if (!page.url().endsWith('/settings/account')) await openAccount(page);
  await button(page, 'Sync now').click();
  await expect(result(page)).toHaveText(DONE);
}
async function switchOn(page: Page) {
  await button(page, 'Sync covers too…').click();
  const yes = ask(page).getByRole('button', { name: 'Sync covers' });
  await expect(yes).not.toHaveAttribute('aria-disabled');
  await yes.click();
  await expect(ask(page)).toHaveCount(0);
  await expect(counts(page)).toBeVisible();
}

/** Of each book: its title and which picture it has (the start of the digest), or none. */
const coversOf = (page: Page) =>
  page.evaluate(async () => {
    const { db, library } = window.__bookshelf!;
    const [meta] = await db.select("SELECT value FROM web_meta WHERE key = 'covers_generation'");
    const generation = typeof meta?.value === 'string' ? meta.value : 'g0';
    const rows = await db.select(
      'SELECT b.title, b.blur_hash, c.file FROM booksTable b ' +
        'LEFT JOIN web_covers c ON c.book_id = b.id WHERE b.deleted = 0 ORDER BY b.title',
    );
    return Promise.all(
      rows.map(async ({ title, file, blur_hash }) => {
        const bytes =
          typeof file === 'string' ? await library.covers.readFile(generation, file) : null;
        const digest = bytes
          ? Array.from(
              new Uint8Array(await crypto.subtle.digest('SHA-256', bytes as BufferSource)),
              (b) => b.toString(16).padStart(2, '0'),
            )
              .join('')
              .slice(0, 12)
          : null;
        return { title: String(title), digest, hashed: typeof blur_hash === 'string' };
      }),
    );
  });
const digests = async (page: Page) => (await coversOf(page)).map(({ digest }) => digest);

/** From the book's own form, as a reader does it. */
async function choose(page: Page, id: number, buffer: Buffer) {
  await page.goto(`/book/${id}/edit`);
  await expect(page.getByTestId('cover-image')).toBeVisible();
  await chooseCover(page, { name: 'mine.jpg', mimeType: 'image/jpeg', buffer });
  await page.getByTestId('save-button').click();
  await expect(page).toHaveURL(new RegExp(`/book/${id}$`));
}
const idOf = (page: Page, title: string) =>
  page.evaluate(async (name) => {
    const [row] = await window.__bookshelf!.db.select('SELECT id FROM booksTable WHERE title = ?', [
      name,
    ]);
    return Number(row!.id);
  }, title);

/** Both pictures on screen have been decoded. */
async function decoded(images: Locator) {
  await expect
    .poll(() =>
      images.evaluateAll((all) =>
        all.every((img) => (img as HTMLImageElement).naturalWidth === 200),
      ),
    )
    .toBe(true);
}

/** Two devices with the same books: the first with pictures, the second as they come by syncing. */
async function two(site: Site, context: BrowserContext, other: BrowserContext, titles: string[]) {
  const pictures = await Promise.all(
    titles.map((title, i) => picture(context, i * 90, title.slice(0, 5))),
  );
  const phone = await device(
    site,
    context,
    titles.map((title, i) => spec(i + 1, title, pictures[i])),
  );
  await start(phone);
  const laptop = await device(site, other, []);
  await start(laptop);
  return [phone, laptop] as const;
}

test('switched on, they go to the other device; another cover chosen there comes back', async ({
  site,
  context,
  other,
}) => {
  const [phone, laptop] = await two(site, context, other, ['Alpha', 'Beta', 'Gamma']);
  await expect(covers(phone)).toContainText('Covers are not synced.');
  expect(site.requests.filter((r) => r.includes('covers'))).toEqual([]);

  // The question, by keyboard: it says what is sent, and "Not now" sends nothing.
  await button(phone, 'Sync covers too…').focus();
  await phone.keyboard.press('Enter');
  await expect(ask(phone)).toContainText('your own photos too');
  await expect(ask(phone)).toContainText(/To be sent: about 1 MB/);
  await phone.keyboard.press('Escape');
  await expect(ask(phone)).toHaveCount(0);
  await expect(button(phone, 'Sync covers too…')).toBeFocused();
  expect(site.requests.filter((r) => r.includes('covers'))).toEqual([]);

  await switchOn(phone);
  await expect(counts(phone)).toHaveText(counted(3, 3));
  await expect(covers(phone)).toContainText(/Room used online: 1 of 60 MB/);
  expect(site.requests).toContain('PUT covers');

  await expect(part(laptop).getByTestId('sync-no-covers')).toContainText(
    'Books without a cover on this device: 3.',
  );
  await switchOn(laptop);
  await expect(counts(laptop)).toHaveText(counted(3, 3));
  expect(await coversOf(laptop)).toEqual(await coversOf(phone));
  await expect(part(laptop).getByTestId('sync-no-covers')).toHaveCount(0);

  // Another one, chosen in the form, goes online, and comes to the first device.
  const before = await digests(phone);
  await choose(laptop, await idOf(laptop, 'Beta'), await picture(other, 200, 'New'));
  await sync(laptop);
  await expect.poll(() => site.requests.filter((r) => r === 'PUT covers').length).toBe(2);
  await expect(counts(laptop)).toHaveText(counted(3, 3));
  await sync(phone);
  await expect.poll(async () => (await digests(phone))[1]).not.toBe(before[1]);
  expect(await digests(phone)).toEqual(await digests(laptop));

  // Nothing more to do: no request about covers.
  site.requests.length = 0;
  await sync(phone);
  await sync(laptop);
  expect(site.requests).toEqual(['GET head', 'GET head']);
});

test('both chose another cover: compared side by side, and answered for each', async ({
  site,
  context,
  other,
}, info) => {
  const [phone, laptop] = await two(site, context, other, ['Alpha', 'Beta', 'Gamma']);
  await switchOn(phone);
  await expect(counts(phone)).toHaveText(counted(3, 3));
  await switchOn(laptop);
  await expect(counts(laptop)).toHaveText(counted(3, 3));

  for (const [title, hue] of [
    ['Alpha', 120],
    ['Beta', 160],
    ['Gamma', 220],
  ] as const) {
    await choose(phone, await idOf(phone, title), await picture(context, hue, 'phone'));
    await choose(laptop, await idOf(laptop, title), await picture(other, hue + 30, 'lapt'));
  }
  await sync(laptop);
  await expect(counts(laptop)).toHaveText(counted(3, 3));
  await sync(phone);
  const question = covers(phone).getByTestId('covers-question');
  await expect(question).toContainText('Books with another cover here than online: 3');
  // Both sides are as they were.
  const mine = await digests(phone);
  const theirs = await digests(laptop);
  expect(mine).not.toEqual(theirs);

  await question.getByRole('button', { name: 'Compare' }).click();
  const images = compare(phone).getByRole('img');
  await expect(images).toHaveCount(6);
  await decoded(images);
  await expect(compare(phone).getByRole('img', { name: 'Cover here: Alpha' })).toBeVisible();
  await expect(compare(phone).getByRole('img', { name: 'Cover online: Alpha' })).toBeVisible();
  await expect(compare(phone).getByRole('radio', { checked: true })).toHaveCount(0);
  await phone.screenshot({ path: info.outputPath('compare.png') });
  await compare(phone)
    .getByRole('radiogroup', { name: 'Alpha' })
    .getByLabel('Use the one online')
    .check();
  await compare(phone)
    .getByRole('radiogroup', { name: 'Beta' })
    .getByLabel('Use the one here')
    .check();
  await compare(phone)
    .getByRole('radiogroup', { name: 'Gamma' })
    .getByLabel('Leave it as it is')
    .check();
  await compare(phone).getByRole('button', { name: 'Save my choices: 3' }).click();
  await expect(compare(phone)).toHaveCount(0);
  await expect(covers(phone)).toContainText(
    'Books whose covers differ and are left as they are: 1',
  );
  await expect(question).toHaveCount(0);
  await expect.poll(async () => (await digests(phone))[0]).toBe(theirs[0]);
  // Online are all three, one of them another one than here.
  await expect(counts(phone)).toHaveText(counted(3, 3));
  await sync(laptop);
  await expect.poll(async () => (await digests(laptop))[1]).toBe(mine[1]);
  expect((await digests(laptop))[2]).toBe(theirs[2]);
  expect((await digests(phone))[2]).toBe(mine[2]);

  // What was left can be answered anew, all at once.
  await covers(phone).getByRole('button', { name: 'Compare' }).click();
  await decoded(compare(phone).getByRole('img'));
  await compare(phone).getByRole('button', { name: 'Select those online for all' }).click();
  await compare(phone).getByRole('button', { name: 'Save my choices: 1' }).click();
  await expect(compare(phone)).toHaveCount(0);
  await expect.poll(async () => (await digests(phone))[2]).toBe(theirs[2]);
  await expect(counts(phone)).toHaveText(counted(3, 3));
});

/** Joins two libraries with books of the same names: by the first and last buttons, in any language. */
async function join(page: Page) {
  await part(page).getByRole('button').first().click();
  await page.getByTestId('sync-question').getByRole('button').first().click();
  await page.getByRole('dialog').getByRole('button').last().click();
  await expect(part(page).getByTestId('merge-report')).toBeVisible();
  await expect(page.getByRole('dialog')).toHaveCount(0);
}

test('twelve that differ: ten on a page, and choosing all answers nothing before saving', async ({
  site,
  context,
  other,
}) => {
  const titles = Array.from({ length: 12 }, (_, i) => `Book ${String(i + 1).padStart(2, '0')}`);
  const books = async (of: BrowserContext, hue: number) => {
    const pictures: Buffer[] = [];
    for (const [i] of titles.entries()) pictures.push(await picture(of, hue + i * 12, `${i + 1}`));
    return titles.map((title, i) => spec(i + 1, title, pictures[i]));
  };
  const phone = await device(site, context, await books(context, 0));
  await start(phone);
  await switchOn(phone);
  await expect(counts(phone)).toHaveText(counted(12, 12));
  const laptop = await device(site, other, await books(other, 180));
  await openAccount(laptop);
  await join(laptop);
  await part(laptop).getByRole('switch').uncheck();
  await switchOn(laptop);
  const question = covers(laptop).getByTestId('covers-question');
  await expect(question).toContainText('Books with another cover here than online: 12');
  await expect(counts(laptop)).toHaveText(counted(12, 12));
  const mine = await digests(laptop);
  const theirs = await digests(phone);

  await question.getByRole('button', { name: 'Compare' }).click();
  const dialog = compare(laptop);
  const items = dialog.getByRole('listitem');
  await expect(items).toHaveCount(10);
  await expect(dialog).toContainText('1 to 10 of 12');
  await expect(dialog.getByRole('img')).toHaveCount(20);
  await decoded(dialog.getByRole('img'));
  await dialog.getByRole('button', { name: 'Next books' }).click();
  await expect(items).toHaveCount(2);
  await expect(dialog).toContainText('11 to 12 of 12');
  await expect(items.first()).toBeFocused();
  await expect(items.first().getByRole('img').first()).toBeInViewport();
  await expect(dialog.getByRole('img')).toHaveCount(4);
  await decoded(dialog.getByRole('img'));

  // All of them chosen, and nothing is answered: closing leaves everything as it was.
  await dialog.getByRole('button', { name: 'Select those online for all' }).click();
  await expect(dialog.getByRole('button', { name: 'Save my choices: 12' })).toBeVisible();
  await expect(dialog.getByRole('radio', { checked: true })).toHaveCount(2);
  await dialog.getByRole('button', { name: 'Close' }).click();
  await expect(dialog).toHaveCount(0);
  await expect(question).toContainText('online: 12');
  expect(await digests(laptop)).toEqual(mine);

  // Again, with one on the first page left to this device.
  await question.getByRole('button', { name: 'Compare' }).click();
  await dialog.getByRole('button', { name: 'Select those online for all' }).click();
  // The two on the second page were not opened in this dialog.
  const save12 = dialog.getByRole('button', { name: 'Save my choices: 12' });
  await expect(save12).toHaveAccessibleDescription('Of these, 2 books you have not looked at.');
  await decoded(dialog.getByRole('img'));
  await items.first().getByLabel('Use the one here').check();
  await dialog.getByRole('button', { name: 'Next books' }).click();
  await expect(dialog.getByRole('listitem', { name: /Book 11.*, 11 of 12/ })).toBeFocused();
  await expect(dialog.getByRole('radio', { checked: true })).toHaveCount(2);
  await decoded(dialog.getByRole('img'));
  await expect(save12).toHaveAccessibleDescription('');
  await dialog.getByRole('button', { name: 'Previous books' }).click();
  await expect(items.first().getByLabel('Use the one here')).toBeChecked();
  await decoded(dialog.getByRole('img'));
  await dialog.getByRole('button', { name: 'Save my choices: 12' }).click();
  await expect(dialog).toHaveCount(0);
  await expect.poll(() => digests(laptop)).toEqual([mine[0], ...theirs.slice(1)]);
  await expect(question).toHaveCount(0);
  await sync(phone);
  await expect.poll(async () => (await digests(phone))[0]).toBe(mine[0]);
});

test('deleted online: switched off everywhere, and sent again only after a new yes', async ({
  site,
  context,
  other,
}) => {
  const [phone, laptop] = await two(site, context, other, ['Alpha', 'Beta']);
  await switchOn(phone);
  await expect(counts(phone)).toHaveText(counted(2, 2));
  await switchOn(laptop);
  await expect(counts(laptop)).toHaveText(counted(2, 2));

  await button(phone, 'Stop syncing covers').click();
  await expect(covers(phone)).toContainText('The covers online stay there.');
  await button(phone, 'Delete the covers online…').click();
  const dialog = phone.getByRole('dialog', { name: 'Delete the covers online?' });
  await expect(dialog).toContainText('Every device keeps its own');
  await dialog.getByRole('button', { name: 'Delete' }).click();
  await expect(covers(phone)).toContainText('The covers online were deleted.');
  await expect(phone.getByRole('status').first()).toHaveText('The covers online were deleted.');
  await expect(covers(phone).getByRole('heading', { name: 'Covers' })).toBeFocused();

  await sync(laptop);
  await expect(covers(laptop)).toContainText('The covers online were deleted.');
  expect(await digests(laptop)).toEqual(await digests(phone));
  expect((await digests(laptop)).every(Boolean)).toBe(true);

  await button(laptop, 'Sync covers too…').click();
  await expect(ask(laptop)).toContainText('were deleted on one of your devices');
  await ask(laptop).getByRole('button', { name: 'Sync covers' }).click();
  await expect(counts(laptop)).toHaveText(counted(2, 2));
});

test('an answer that is lost on deleting: said, and tried again', async ({ site, context }) => {
  const picture1 = await picture(context, 30, 'One');
  const phone = await device(site, context, [spec(1, 'Alpha', picture1)]);
  await start(phone);
  await switchOn(phone);
  await expect(counts(phone)).toHaveText(counted(1, 1));
  site.wire = (path) => (path.endsWith('covers/clear') ? 'unanswered' : 'ok');
  await button(phone, 'Delete the covers online…').click();
  await phone.getByRole('dialog').getByRole('button', { name: 'Delete' }).click();
  await expect(covers(phone)).toContainText('could not be confirmed');
  await phone.reload();
  await expect(covers(phone)).toContainText('could not be confirmed');
  site.wire = () => 'ok';
  await button(phone, 'Try again').click();
  await expect(covers(phone)).toContainText('The covers online were deleted.');
});

/** Noise, so large that only a few go into one answer (3 MB). */
async function heavy(context: BrowserContext, seed: number): Promise<Buffer> {
  const page = await context.newPage();
  const data = await page.evaluate((seed) => {
    const canvas = document.createElement('canvas');
    canvas.width = 600;
    canvas.height = 900;
    const draw = canvas.getContext('2d')!;
    const image = draw.createImageData(600, 900);
    let state = seed;
    for (let i = 0; i < image.data.length; i++) {
      state = (state * 48271) % 2147483647;
      image.data[i] = i % 4 === 3 ? 255 : state & 255;
    }
    draw.putImageData(image, 0, 0);
    return canvas.toDataURL('image/jpeg', 0.85).split(',')[1]!;
  }, seed);
  await page.close();
  return Buffer.from(data, 'base64');
}

/** The first `through` answers go; the next one is kept back for good. Resolves when it is asked. */
function holdAfter(site: Site, method: string, end: string, through: number) {
  let asked = () => undefined as void;
  const held = new Promise<void>((resolve) => (asked = resolve));
  let count = 0;
  site.hold = (path, how) => {
    if (how !== method || !path.endsWith(end) || count++ < through) return undefined;
    asked();
    return new Promise<void>(() => undefined);
  };
  return held;
}

/**
 * Firefox ends a request that is under way when the page is left, and the old page still counts that as
 * a failure: then the next try is a minute later, and only "Get all covers now" does not wait.
 */
async function goOn(page: Page) {
  const waits = await page.evaluate(() => {
    const kept = JSON.parse(localStorage.getItem('bookshelf:covers:v1') ?? '{}') as {
      of?: { next?: number };
    };
    return (kept.of?.next ?? 0) > Date.now();
  });
  if (waits) await button(page, /^Get all covers now/).click();
}

test('reloaded in the middle of getting them: it goes on where it was', async ({
  site,
  context,
  other,
}) => {
  const pictures: Buffer[] = [];
  for (let n = 1; n <= 8; n++) pictures.push(await heavy(context, n));
  const bytes = pictures.reduce((sum, p) => sum + p.length, 0);
  expect(bytes).toBeGreaterThan(3_000_000);
  expect(Math.max(...pictures.map((p) => p.length))).toBeLessThan(1_000_000);
  const phone = await device(
    site,
    context,
    pictures.map((p, i) => spec(i + 1, `Book ${i + 1}`, p)),
  );
  await start(phone);
  await switchOn(phone);
  await expect(counts(phone)).toHaveText(counted(8, 8));

  const laptop = await device(site, other, []);
  await start(laptop);
  const second = holdAfter(site, 'POST', 'covers/fetch', 1);
  await switchOn(laptop);
  await second;
  await expect.poll(async () => (await digests(laptop)).filter(Boolean).length).toBeGreaterThan(0);
  const got = (await digests(laptop)).filter(Boolean).length;
  expect(got).toBeLessThan(8);
  site.hold = () => undefined;
  await laptop.reload();
  site.requests.length = 0;
  await sync(laptop);
  await goOn(laptop);
  await expect(counts(laptop)).toHaveText(counted(8, 8));
  expect(await coversOf(laptop)).toEqual(await coversOf(phone));
  expect(site.requests).not.toContain('PUT covers');
});

test('reloaded in the middle of sending them: nothing is lost or sent twice', async ({
  site,
  context,
}) => {
  const pictures: Buffer[] = [];
  for (let n = 1; n <= 8; n++) pictures.push(await heavy(context, n + 20));
  const phone = await device(
    site,
    context,
    pictures.map((p, i) => spec(i + 1, `Book ${i + 1}`, p)),
  );
  await start(phone);
  // It has arrived, and the app never hears of it.
  const first = holdAfter(site, 'PUT', 'api/sync/covers', 0);
  await switchOn(phone);
  await first;
  site.hold = () => undefined;
  await phone.reload();
  site.requests.length = 0;
  await sync(phone);
  await goOn(phone);
  await expect(counts(phone)).toHaveText(counted(8, 8));
  // What arrived is found in the list: only the rest goes.
  const puts = site.requests.filter((request) => request === 'PUT covers').length;
  expect(puts).toBeGreaterThan(0);
  expect(puts).toBeLessThan(Math.ceil(pictures.reduce((s, p) => s + p.length, 0) / 2_000_000));
});

test('offline: said, and begun when there is a connection again', async ({
  site,
  context,
  other,
}) => {
  const [phone, laptop] = await two(site, context, other, ['Alpha', 'Beta']);
  await switchOn(phone);
  await expect(counts(phone)).toHaveText(counted(2, 2));
  // Something is there to get, but the way is closed: "Get all covers now" waits for it.
  site.wire = (path) => (path.endsWith('covers/fetch') ? 'lost' : 'ok');
  await switchOn(laptop);
  await expect(covers(laptop).getByTestId('covers-left')).toContainText('Still to move: 2');
  await other.setOffline(true);
  site.wire = () => 'ok';
  await button(laptop, /^Get all covers now/).click();
  await expect(covers(laptop)).toContainText('You are offline.');
  await other.setOffline(false);
  await expect(counts(laptop)).toHaveText(counted(2, 2));
  await expect(laptop.getByRole('status').first()).toHaveText('All covers are synced.');
  expect(await coversOf(laptop)).toEqual(await coversOf(phone));
});

test('a second tab does not open the library, and the first goes on with its covers', async ({
  site,
  context,
}) => {
  const phone = await device(site, context, [spec(1, 'Alpha', await picture(context, 10, 'A'))]);
  await start(phone);
  const second = await context.newPage();
  await second.goto('/settings/account');
  await expect(second.getByTestId('db-in-use')).toBeVisible();
  await switchOn(phone);
  await expect(counts(phone)).toHaveText(counted(1, 1));
  await second.close();
});

test('the question is told by the dot in the menu', async ({ site, context, other }) => {
  const [phone, laptop] = await two(site, context, other, ['Alpha']);
  await switchOn(phone);
  await expect(counts(phone)).toHaveText(counted(1, 1));
  await switchOn(laptop);
  await expect(counts(laptop)).toHaveText(counted(1, 1));
  await choose(phone, 1, await picture(context, 100, 'phone'));
  await choose(laptop, await idOf(laptop, 'Alpha'), await picture(other, 200, 'lapt'));
  await sync(laptop);
  await expect(counts(laptop)).toHaveText(counted(1, 1));

  await openAccount(phone);
  await part(phone).getByRole('switch').check();
  await expect(covers(phone).getByTestId('covers-question')).toBeVisible();
  await phone.getByRole('button', { name: 'Back' }).click();
  await expect(phone.getByRole('link', { name: /^Account/ })).toContainText(WAITS);
});

test('fits: the pages of the comparison on a small phone, text at 200 %', async ({
  site,
  context,
  other,
}, info) => {
  const titles = Array.from({ length: 12 }, (_, i) => `Book ${i + 1}`);
  const books = async (of: BrowserContext, hue: number) => {
    const pictures: Buffer[] = [];
    for (const [i] of titles.entries()) pictures.push(await picture(of, hue + i * 25, `${i + 1}`));
    return titles.map((title, i) => spec(i + 1, title, pictures[i]));
  };
  const phone = await device(site, context, await books(context, 0));
  await start(phone);
  await switchOn(phone);
  await expect(counts(phone)).toHaveText(counted(12, 12));
  const laptop = await device(site, other, await books(other, 180));
  await laptop.setViewportSize({ width: 320, height: 640 });
  await openAccount(laptop);
  await join(laptop);
  await part(laptop).getByRole('switch').uncheck();
  await switchOn(laptop);
  await expect(covers(laptop).getByTestId('covers-question')).toContainText('online: 12');
  await laptop.evaluate(() => (document.documentElement.style.fontSize = '32px'));
  await covers(laptop).getByRole('button', { name: 'Compare' }).click();
  const dialog = compare(laptop);
  const look = async (step: string) => {
    await expect(laptop.locator('.MuiDialog-container')).toHaveCSS('opacity', '1');
    expect(await layoutProblems(laptop), step).toEqual([]);
    await laptop.screenshot({ path: info.outputPath(`${step}.png`) });
  };
  await dialog.getByRole('button', { name: 'Select those online for all' }).click();
  await expect(dialog).toContainText('Of these, 2 books you have not looked at.');
  const next = dialog.getByRole('button', { name: 'Next books' });
  await next.scrollIntoViewIfNeeded();
  await expect(next).toBeInViewport({ ratio: 1 });
  await look('page-buttons');
  await next.click();
  await expect(dialog.getByRole('listitem')).toHaveCount(2);
  await look('page-2');
  const previous = dialog.getByRole('button', { name: 'Previous books' });
  await previous.scrollIntoViewIfNeeded();
  await expect(previous).toBeInViewport({ ratio: 1 });
  await look('page-2-buttons');
});

for (const [name, viewport, scheme, font, language] of [
  ['phone, light, 360', { width: 360, height: 760 }, 'light', '16px', 'en'],
  ['desktop, dark', { width: 1440, height: 900 }, 'dark', '16px', 'en'],
  ['small phone, text at 200 %, Italian', { width: 320, height: 640 }, 'light', '32px', 'it'],
  ['German, small phone, large text', { width: 320, height: 640 }, 'light', '32px', 'de'],
  ['French, phone', { width: 390, height: 844 }, 'dark', '20px', 'fr'],
  ['Spanish, small phone, large text', { width: 320, height: 640 }, 'light', '32px', 'es'],
  ['right to left', { width: 390, height: 844 }, 'light', '16px', 'ar'],
] as const)
  test(`fits: ${name}`, async ({ site, context, other }, info) => {
    const phone = await device(site, context, [
      spec(1, 'Alpha', await picture(context, 10, 'One')),
    ]);
    await start(phone);
    await switchOn(phone);
    await expect(counts(phone)).toHaveText(counted(1, 1));

    const LOCALES = {
      en: 'en-US',
      it: 'it-IT',
      de: 'de-DE',
      fr: 'fr-FR',
      es: 'es-ES',
      ar: 'ar-SA',
    };
    const titles = ['Alpha', 'A rather long title of a book that is not short at all'];
    const pictures = await Promise.all(
      titles.map((t, i) => picture(other, 150 + i * 60, t.slice(0, 5))),
    );
    const laptop = await device(
      site,
      other,
      titles.map((title, i) => spec(i + 1, title, pictures[i])),
    );
    await laptop.evaluate(
      (locale) => localStorage.setItem('bookshelf:pref:v1:Locale', JSON.stringify({ locale })),
      LOCALES[language],
    );
    await laptop.setViewportSize(viewport);
    await laptop.emulateMedia({ colorScheme: scheme });
    await openAccount(laptop);
    const larger = async () => {
      await laptop.evaluate((size) => (document.documentElement.style.fontSize = size), font);
      await laptop.evaluate(() => document.fonts.ready.then(() => undefined));
    };
    await larger();
    const look = async (step: string) => {
      expect(await layoutProblems(laptop), step).toEqual([]);
      await laptop.screenshot({ path: info.outputPath(`${step}.png`), fullPage: true });
    };
    const box = laptop.getByTestId('syncing');
    const section = laptop.getByTestId('covers');
    // Join the two libraries: a button or two, in whatever language.
    await box.getByRole('button').first().click();
    await laptop.getByTestId('sync-question').getByRole('button').first().click();
    await laptop.getByRole('dialog').getByRole('button').last().click();
    await expect(box.getByTestId('merge-report')).toBeVisible();
    await expect(laptop.getByRole('dialog')).toHaveCount(0);
    await expect(section).toBeVisible();
    await look('off');
    await section.getByRole('button').first().click();
    const dialog = laptop.getByRole('dialog');
    await expect(dialog.getByRole('button').last()).not.toHaveAttribute('aria-disabled');
    await expect(laptop.locator('.MuiDialog-container')).toHaveCSS('opacity', '1');
    await look('ask');
    await dialog.getByRole('button').last().click();
    await expect(dialog).toHaveCount(0);
    // Alpha differs; the long one is only here.
    await expect(section.getByTestId('covers-question')).toBeVisible();
    await look('question');
    await section.getByTestId('covers-question').getByRole('button').click();
    await expect(laptop.locator('.MuiDialog-container')).toHaveCSS('opacity', '1');
    await expect(dialog.getByRole('img')).toHaveCount(2);
    await look('compare');
    await dialog.getByRole('button', { name: /./ }).last().scrollIntoViewIfNeeded();
    await laptop.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
    // Deleting is asked first.
    await section.getByRole('button').last().click();
    await expect(laptop.locator('.MuiDialog-container')).toHaveCSS('opacity', '1');
    await look('delete');
  });
