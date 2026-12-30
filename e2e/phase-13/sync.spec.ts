// Syncing between two browsers, from the account page to the site's real server code
// (plans/sync/screens.md). Its rules are in tests/logic/sync; here is what a reader does and sees when
// syncing by hand: the switch is off, so that nothing comes in between. automatic.spec.ts has the rest.
import { expect, type Locator, type Page } from '../fixtures';
import { device, openAccount, test } from '../helpers/devices';
import { useLanguage } from '../helpers/language';
import { layoutProblems } from '../helpers/layout';
import { restoreLibrary, type BookSpec } from '../helpers/library';

test.describe.configure({ timeout: 90_000 });

const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const spec = (n: number, title: string, extra: Record<string, unknown> = {}): BookSpec => ({
  id: n,
  title,
  status: 0,
  extra: { uuid: uuid(n), ...extra },
});

const part = (page: Page) => page.getByTestId('syncing');
const button = (page: Page, name: string) => part(page).getByRole('button', { name });
const result = (page: Page) => part(page).getByTestId('sync-result');
const question = (page: Page) => part(page).getByTestId('sync-question');
const preview = (page: Page) =>
  page.getByRole('dialog', { name: 'Bring the two libraries together' });

const DONE = /^(Done\.|Everything is up to date\.)/;
/** One press, which has to count; `uncheck` looks at once, too early for a slow machine. */
async function byHand(page: Page) {
  const auto = part(page).getByRole('switch');
  await expect(auto).toBeChecked();
  await auto.click();
  await expect(auto).not.toBeChecked();
}
async function start(page: Page) {
  await button(page, 'Start syncing').click();
  await byHand(page);
  await expect(result(page)).toHaveText(DONE);
}
async function sync(page: Page) {
  if (!page.url().endsWith('/settings/account')) await openAccount(page);
  await button(page, 'Sync now').click();
  await expect(result(page)).toHaveText(DONE);
}
/** What was brought together already, on both. */
async function bringTogether(page: Page) {
  await button(page, 'Start syncing').click();
  await byHand(page);
  await button(page, 'Compare the two libraries').click();
  await preview(page).getByRole('button', { name: 'Bring together' }).click();
  await expect(part(page).getByTestId('merge-report')).toBeVisible();
}

/** The titles on the shelves, and in brackets those in the trash. */
const titles = (page: Page) =>
  page.evaluate(async () => {
    const rows = await window.__bookshelf!.db.select(
      'SELECT title, deleted FROM booksTable ORDER BY title',
    );
    return rows.map((row) => (row.deleted ? `(${String(row.title)})` : String(row.title)));
  });

async function tabTo(page: Page, target: Locator) {
  for (let i = 0; i < 25; i++) {
    if (await target.evaluate((el) => el === document.activeElement)) break;
    await page.keyboard.press('Tab');
  }
  await expect(target).toBeFocused();
}

/** From the book's own page, as a reader does it. */
async function onBook(page: Page, title: string, action: 'Delete book' | 'Restore book') {
  const id = await page.evaluate(async (name) => {
    const rows = await window.__bookshelf!.db.select('SELECT id FROM booksTable WHERE title = ?', [
      name,
    ]);
    return Number(rows[0]!.id);
  }, title);
  await page.goto(`/book/${id}`);
  await page.getByRole('button', { name: 'More actions' }).click();
  await page.getByRole('menuitem', { name: action }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Yes' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await page.waitForFunction(() => window.__bookshelf !== undefined);
}

test('two devices with books of their own come together, and stay the same', async ({
  site,
  context,
  other,
}) => {
  const phone = await device(site, context, [
    spec(1, 'Alpha'),
    spec(2, 'Beta', { notes: 'on the phone' }),
  ]);
  expect(site.requests).toEqual([]);
  await start(phone);
  await expect(part(phone).getByTestId('last-synced')).toHaveText(/^Last synced: /);

  const laptop = await device(site, other, [
    spec(12, 'Beta', { author: 'Author 2' }),
    spec(3, 'Gamma'),
  ]);
  await button(laptop, 'Start syncing').click();
  await expect(question(laptop)).toContainText('Both this library and the one online have books');
  await byHand(laptop);
  // By keyboard from here.
  await button(laptop, 'Compare the two libraries').focus();
  await laptop.keyboard.press('Enter');
  await expect(preview(laptop)).toContainText('New books: 1');
  await expect(preview(laptop)).not.toContainText(/backup/i);
  await expect(preview(laptop).getByRole('radio', { name: /^Same book as: Beta/ })).toBeChecked();
  expect(await titles(laptop)).toEqual(['Beta', 'Gamma']);
  await laptop.keyboard.press('Escape');
  await expect(preview(laptop)).toHaveCount(0);
  await expect(button(laptop, 'Compare the two libraries')).toBeFocused();
  await laptop.keyboard.press('Enter');
  await preview(laptop).getByRole('button', { name: 'Bring together' }).focus();
  await laptop.keyboard.press('Enter');
  await expect(part(laptop).getByTestId('merge-report')).toContainText('New books: 1');
  await sync(phone);
  for (const page of [phone, laptop])
    expect(await titles(page)).toEqual(['Alpha', 'Beta', 'Gamma']);
  // Covers do not come along: how many are missing, and where to look for them.
  const covers = part(laptop).getByTestId('sync-no-covers');
  await expect(covers).toContainText('Books without a cover on this device: 3.');
  await expect(covers.getByRole('link', { name: 'Download missing covers' })).toHaveAttribute(
    'href',
    '/settings/missing-covers',
  );

  await onBook(phone, 'Alpha', 'Delete book');
  await sync(phone);
  await sync(laptop);
  expect(await titles(laptop)).toEqual(['(Alpha)', 'Beta', 'Gamma']);
  await onBook(laptop, 'Alpha', 'Restore book');
  await sync(laptop);
  await sync(phone);
  expect(await titles(phone)).toEqual(['Alpha', 'Beta', 'Gamma']);

  await button(laptop, 'Stop syncing on this device').click();
  await expect(result(laptop)).toContainText('This device does not sync any more');
  const sent = site.requests.length;
  await laptop.reload();
  await expect(button(laptop, 'Start syncing')).toBeVisible();
  expect(site.requests).toHaveLength(sent);
  expect(await titles(laptop)).toEqual(['Alpha', 'Beta', 'Gamma']);
});

test.describe('after a restore', () => {
  const BOOKS = [spec(1, 'Alpha'), spec(2, 'Beta')];
  const BACKUP = [spec(1, 'Alpha'), spec(7, 'Old')];

  for (const [answer, here, there] of [
    ['Both together', ['Alpha', 'Beta', 'Old'], ['Alpha', 'Beta', 'Old']],
    ['The library online', ['Alpha', 'Beta'], ['Alpha', 'Beta']],
    ['This library, on all devices', ['Alpha', 'Old'], ['Alpha', 'Old']],
  ] as const)
    test(`what counts: ${answer}`, async ({ site, context, other }) => {
      const phone = await device(site, context, BOOKS);
      await start(phone);
      const laptop = await device(site, other, BOOKS);
      await bringTogether(laptop);

      await restoreLibrary(phone, BACKUP);
      await openAccount(phone);
      await expect(part(phone)).toContainText('The library here was replaced by a backup.');
      await button(phone, 'Sync now').click();
      await expect(question(phone).getByRole('radio', { name: /^Both together/ })).toBeChecked();
      await question(phone)
        .getByRole('radio', { name: new RegExp(`^${answer}`) })
        .check();
      await button(phone, 'Continue').click();
      if (answer === 'Both together') {
        await button(phone, 'Compare the two libraries').click();
        await preview(phone).getByRole('button', { name: 'Bring together' }).click();
        await expect(part(phone).getByTestId('merge-report')).toBeVisible();
      } else {
        if (answer !== 'The library online')
          await phone
            .getByRole('dialog', { name: 'Replace the library online?' })
            .getByRole('button', { name: 'Replace' })
            .click();
        await expect(result(phone)).toHaveText(DONE);
      }
      expect(await titles(phone)).toEqual(here);
      if (answer === 'This library, on all devices') {
        // Its safety copy, from the coming together, would be lost.
        await button(laptop, 'Sync now').click();
        await expect(question(laptop)).toContainText(
          'The library online was replaced on another device',
        );
        expect(await titles(laptop)).toEqual(['Alpha', 'Beta']);
        await button(laptop, 'Continue').click();
        await expect(result(laptop)).toHaveText(DONE);
      } else await sync(laptop);
      expect(await titles(laptop)).toEqual(there);
    });

  test('the other device has something that was not sent: it is asked, and keeps it', async ({
    site,
    context,
    other,
  }) => {
    const phone = await device(site, context, BOOKS);
    await start(phone);
    const laptop = await device(site, other, BOOKS);
    await bringTogether(laptop);
    await laptop.evaluate(() =>
      window.__bookshelf!.db.batch([
        { sql: "UPDATE booksTable SET notes = 'from the train' WHERE title = 'Alpha'" },
      ]),
    );

    await restoreLibrary(phone, BACKUP);
    await openAccount(phone);
    await button(phone, 'Sync now').click();
    await question(phone)
      .getByRole('radio', { name: /^This library/ })
      .check();
    await button(phone, 'Continue').click();
    await phone.getByRole('dialog').getByRole('button', { name: 'Replace' }).click();
    await expect(result(phone)).toHaveText(DONE);

    await button(laptop, 'Sync now').click();
    await expect(question(laptop)).toContainText('changes that were not sent');
    await button(laptop, 'Continue').click();
    await expect(result(laptop)).toHaveText(DONE);
    await sync(phone);
    for (const page of [phone, laptop]) {
      expect(await titles(page)).toEqual(['Alpha', 'Old']);
      const notes = await page.evaluate(() =>
        window.__bookshelf!.db.select("SELECT notes FROM booksTable WHERE title = 'Alpha'"),
      );
      expect(notes).toEqual([{ notes: 'from the train' }]);
    }
  });
});

for (const [name, viewport, font] of [
  ['small phone, text at 200 %', { width: 320, height: 640 }, '32px'],
  ['desktop', { width: 1440, height: 900 }, '16px'],
] as const)
  test(`restored with nothing online yet: goes there only when it is agreed (${name})`, async ({
    site,
    context,
  }, info) => {
    const page = await device(site, context, []);
    await page.setViewportSize(viewport);
    await start(page);
    await restoreLibrary(page, [spec(7, 'Old')]);
    await openAccount(page);
    await page.evaluate((size) => (document.documentElement.style.fontSize = size), font);
    await expect(part(page)).toContainText('The library here was replaced by a backup.');
    await button(page, 'Sync now').click();
    await expect(question(page)).toContainText('nothing is online yet. Shall it go online?');
    expect(await layoutProblems(page)).toEqual([]);
    await page.screenshot({ path: info.outputPath('question.png'), fullPage: true });
    await tabTo(page, button(page, 'Not now'));
    await page.keyboard.press('Enter');
    await expect(question(page)).toHaveCount(0);
    expect(site.requests).not.toContain('PUT copy');
    await button(page, 'Sync now').click();
    await tabTo(page, button(page, 'Put it online'));
    await page.keyboard.press('Enter');
    await expect(result(page)).toHaveText(DONE);
    expect(site.requests.filter((request) => request === 'PUT copy')).toHaveLength(1);
    expect(await titles(page)).toEqual(['Old']);
  });

test('replaced elsewhere, nothing unsent, but a safety copy: asked by keyboard, small phone, large text, Italian', async ({
  site,
  context,
  other,
}, info) => {
  const BOOKS = [spec(1, 'Alpha'), spec(2, 'Beta')];
  const laptop = await device(site, context, BOOKS);
  await start(laptop);
  const phone = await device(site, other, BOOKS);
  // Which leaves a safety copy here, and nothing to send.
  await bringTogether(phone);

  await restoreLibrary(laptop, [spec(1, 'Alpha'), spec(7, 'Old')]);
  await openAccount(laptop);
  await button(laptop, 'Sync now').click();
  await question(laptop)
    .getByRole('radio', { name: /^This library/ })
    .check();
  await button(laptop, 'Continue').click();
  await laptop.getByRole('dialog').getByRole('button', { name: 'Replace' }).click();
  await expect(result(laptop)).toHaveText(DONE);

  await phone.evaluate(() =>
    localStorage.setItem('bookshelf:pref:v1:Locale', JSON.stringify({ locale: 'it-IT' })),
  );
  await phone.setViewportSize({ width: 320, height: 640 });
  await openAccount(phone);
  await expect(phone.locator('html')).toHaveAttribute('lang', 'it-IT');
  await phone.evaluate(() => (document.documentElement.style.fontSize = '32px'));
  const fits = async (step: string) => {
    expect(await layoutProblems(phone), step).toEqual([]);
    await phone.screenshot({ path: info.outputPath(`${step}.png`), fullPage: true });
  };
  const heading = part(phone).getByRole('heading', { name: 'Sincronizzazione' });
  const now = button(phone, 'Sincronizza ora');
  const ask = async () => {
    await tabTo(phone, now);
    await phone.keyboard.press('Enter');
    await expect(question(phone)).toContainText(
      'I libri online sono stati sostituiti da un altro dispositivo',
    );
    await expect(phone.getByRole('status').first()).toHaveText(
      'I libri online sono stati sostituiti da un altro dispositivo',
    );
    await expect(now).toBeFocused();
  };

  await ask();
  await expect(question(phone)).toContainText('Qui non ci sono modifiche da inviare.');
  // The copy that would be lost, with its date.
  await expect(question(phone)).toContainText(/copia di sicurezza con data .*2026/);
  await expect(question(phone).getByRole('radio')).toHaveCount(0);
  await fits('question');
  await tabTo(phone, button(phone, 'Non ora'));
  await phone.keyboard.press('Enter');
  await expect(question(phone)).toHaveCount(0);
  await expect(heading).toBeFocused();
  expect(await titles(phone)).toEqual(['Alpha', 'Beta']);

  await ask();
  await phone.keyboard.press('Tab');
  await expect(button(phone, 'Continua')).toBeFocused();
  await phone.keyboard.press('Enter');
  await expect(result(phone)).toHaveText(/^Fatto\./);
  await expect(heading).toBeFocused();
  await fits('done');
  expect(await titles(phone)).toEqual(['Alpha', 'Old']);
});

test('offline, and an answer that is lost: nothing is lost or doubled', async ({
  site,
  context,
  other,
}) => {
  const phone = await device(site, context, [spec(1, 'Alpha')]);
  site.wire = () => 'lost';
  await button(phone, 'Start syncing').click();
  await expect(result(phone)).toContainText('The server cannot be reached right now');
  await expect(part(phone).getByTestId('last-synced')).toHaveText('Not synced yet');
  await byHand(phone);

  let lost = 0;
  site.wire = (_, method) => (method === 'PUT' && lost++ === 0 ? 'unanswered' : 'ok');
  await button(phone, 'Sync now').click();
  await expect(result(phone)).toContainText('The server cannot be reached right now');
  expect(lost).toBe(1);
  await sync(phone);

  const laptop = await device(site, other, []);
  await start(laptop);
  expect(await titles(laptop)).toEqual(['Alpha']);
});

test('many books that would leave are shown first; "Not now" leaves them', async ({
  site,
  context,
  other,
}) => {
  const many = Array.from({ length: 24 }, (_, i) =>
    spec(i + 1, `Book ${String(i + 1).padStart(2, '0')}`),
  );
  const phone = await device(site, context, many);
  await start(phone);
  const laptop = await device(site, other, []);
  await start(laptop);
  await phone.evaluate(() =>
    window.__bookshelf!.db.batch([{ sql: 'UPDATE booksTable SET deleted = 1 WHERE id > 1' }]),
  );
  await sync(phone);

  await button(laptop, 'Sync now').click();
  await expect(question(laptop)).toContainText('Books that would leave your shelves here: 23');
  await expect(question(laptop).getByRole('listitem')).toHaveCount(20);
  await button(laptop, 'Not now').click();
  await expect(question(laptop)).toHaveCount(0);
  expect((await titles(laptop)).filter((title) => title.startsWith('('))).toEqual([]);

  await button(laptop, 'Sync now').click();
  await button(laptop, 'Show more (3)').click();
  await expect(question(laptop).getByRole('listitem')).toHaveCount(23);
  await button(laptop, 'Remove them here too').click();
  await expect(result(laptop)).toHaveText(DONE);
  expect((await titles(laptop)).filter((title) => title.startsWith('('))).toHaveLength(23);
});

test('a second tab cannot sync the same library; the first goes on', async ({ site, context }) => {
  const page = await device(site, context, [spec(1, 'Alpha')]);
  const second = await context.newPage();
  await second.goto('/settings/account');
  await expect(second.getByTestId('db-in-use')).toBeVisible();
  await start(page);
});

test('everything was deleted online: what is here goes there only after the preview', async ({
  site,
  context,
  other,
}) => {
  const phone = await device(site, context, [spec(1, 'Alpha')]);
  await start(phone);
  await phone.evaluate(() =>
    window.__bookshelf!.db.batch([{ sql: 'DELETE FROM booksTable', bind: [] }]),
  );
  await sync(phone);

  const laptop = await device(site, other, [spec(1, 'Alpha'), spec(2, 'Beta')]);
  const saves = () => site.requests.filter((request) => request.startsWith('PUT')).length;
  const before = saves();
  await button(laptop, 'Start syncing').click();
  await expect(question(laptop)).toContainText('The library online has no books');
  await button(laptop, 'Compare the two libraries').click();
  await expect(preview(laptop)).toContainText('has nothing that is not here already');
  await expect(preview(laptop)).toContainText('which go to the trash here: 1');
  await expect(preview(laptop)).toContainText('What is only in this library goes online too.');
  expect(saves()).toBe(before);
  await preview(laptop).getByRole('button', { name: 'Bring together' }).click();
  await expect(part(laptop).getByTestId('merge-report')).toBeVisible();
  expect(saves()).toBe(before + 1);
  await sync(phone);
  for (const page of [phone, laptop]) expect(await titles(page)).toEqual(['(Alpha)', 'Beta']);
});

test('another account: nothing goes on by itself', async ({ site, context }) => {
  const page = await device(site, context, [spec(1, 'Alpha')]);
  await start(page);
  const bob = await site.serve(context, 'bob');
  await page.evaluate(
    (accountId) =>
      localStorage.setItem('bookshelf:account:v1', JSON.stringify({ accountId, email: null })),
    bob,
  );
  const sent = site.requests.length;
  await openAccount(page);
  await expect(part(page)).toContainText('synced with another account');
  await expect(button(page, 'Sync now')).toHaveCount(0);
  expect(site.requests).toHaveLength(sent);
  await button(page, 'Stop, and start with this account').click();
  await expect(result(page)).toHaveText(DONE);
});

test('deleting the account stops syncing here and on the other device; the books stay', async ({
  site,
  context,
  other,
}) => {
  const phone = await device(site, context, [spec(1, 'Alpha')]);
  await start(phone);
  const laptop = await device(site, other, []);
  await start(laptop);
  await phone.getByRole('button', { name: 'Delete account' }).click();
  await phone.getByRole('dialog').getByRole('button', { name: 'Delete account' }).click();
  await expect(phone.getByRole('note')).toContainText('Your account has been deleted');
  await expect(phone.getByText('Syncing rests until you sign in')).toHaveCount(0);

  await button(laptop, 'Sync now').click();
  await expect(result(laptop)).toContainText('You are no longer signed in');
  for (const page of [phone, laptop]) expect(await titles(page)).toEqual(['Alpha']);
});

for (const [name, viewport, scheme, font, language] of [
  ['small phone, dark', { width: 320, height: 640 }, 'dark', '16px'],
  ['phone, text at 200 %', { width: 390, height: 844 }, 'light', '32px'],
  ['desktop', { width: 1440, height: 900 }, 'light', '16px'],
  ['right to left', { width: 390, height: 844 }, 'light', '16px', 'ar-SA'],
] as const satisfies readonly (readonly [
  string,
  { width: number; height: number },
  'dark' | 'light',
  string,
  string?,
])[])
  test(`fits: ${name}`, async ({ site, context, other }, info) => {
    const phone = await device(site, context, [
      spec(1, 'Alpha'),
      spec(2, 'A rather long title of a book that is not short at all', { notes: 'phone' }),
    ]);
    await start(phone);
    if (language) await useLanguage(other, language);
    const page = await device(site, other, [
      spec(3, 'A rather long title of a book that is not short at all', { author: 'Author 2' }),
      spec(4, 'Gamma'),
    ]);
    await page.setViewportSize(viewport);
    await page.emulateMedia({ colorScheme: scheme });
    // Opened at this size: for a moment after a change the side navigation of before is still there.
    await openAccount(page);
    const larger = async () => {
      await page.evaluate((size) => (document.documentElement.style.fontSize = size), font);
      await page.evaluate(() => document.fonts.ready.then(() => undefined));
    };
    await larger();
    const look = async (step: string) => {
      expect(await layoutProblems(page), step).toEqual([]);
      await page.screenshot({ path: info.outputPath(`${step}.png`), fullPage: true });
    };
    await look('off');
    await button(page, 'Start syncing').click();
    await expect(question(page)).toBeVisible();
    await look('question');
    await button(page, 'Compare the two libraries').click();
    await expect(page.locator('.MuiDialog-container')).toHaveCSS('opacity', '1');
    await expect(preview(page).getByRole('radio').first()).toBeVisible();
    await look('preview');
    await preview(page).getByRole('button', { name: 'Bring together' }).click();
    await expect(part(page).getByTestId('merge-report')).toBeVisible();
    await expect(preview(page)).toHaveCount(0);
    await look('done');
    await restoreLibrary(page, [spec(9, 'Old')]);
    await openAccount(page);
    await larger();
    await button(page, 'Sync now').click();
    await expect(question(page)).toBeVisible();
    await look('restored');
  });
