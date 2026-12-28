// A book form that is open when the phone closes the app is offered at the next start
// (plans/phase-11.md decision 8). The browser is really closed and opened again on its storage.
import { expect, type Page } from '../fixtures';
import { chooseCover } from '../helpers/cover';
import { layoutProblems } from '../helpers/layout';
import { restoreLibrary, sampleCover, type BookSpec } from '../helpers/library';
import { changeStoredForm, storedForm, test } from '../helpers/restarting-app';

const BOOKS: BookSpec[] = [
  { id: 1, title: 'Paper Harbour', status: 0, cover: 1 },
  { id: 2, title: 'The Slow Kettle', status: 0, tags: ['tea'] },
];
const COVER = { name: 'cover.jpg', mimeType: 'image/jpeg', buffer: sampleCover(2) };

const TEXT = "You didn't finish entering a book";
/** Part of the page when it was known in time, else a message above it: both are right. */
const banner = (page: Page) =>
  page.getByTestId('unfinished-book').or(page.locator('.MuiSnackbar-root', { hasText: TEXT }));
const button = (page: Page, name: string) =>
  banner(page).getByRole('button', { name, exact: true });
const field = (page: Page, name: string) =>
  page.getByTestId(`field-${name}`).locator('input, textarea').first();
const tagField = (page: Page) => page.getByTestId('tags-input').locator('input');
const save = (page: Page) => page.getByTestId('save-button').click();
const ready = (page: Page) => expect(page.getByTestId('book-count')).toBeAttached();
const form = (page: Page) => expect(page.getByTestId('book-form')).toBeVisible();
/** Without the last-minute writes of a page that is closed: the snapshot has this text already. */
const stored = (page: Page, text: string) =>
  expect.poll(async () => JSON.stringify(await storedForm(page))).toContain(text);
const nothingStored = (page: Page) => expect.poll(() => storedForm(page)).toBeNull();
const titles = (page: Page) =>
  page.evaluate(async () =>
    (await window.__bookshelf!.db.select('SELECT title FROM booksTable ORDER BY id')).map((b) =>
      String(b.title),
    ),
  );
const bookOf = (page: Page, title: string) =>
  page.evaluate(
    async (name) =>
      (await window.__bookshelf!.db.select('SELECT * FROM booksTable WHERE title = ?', [name]))[0],
    title,
  );

test.describe('the browser is closed with an open form', () => {
  test('a new book: text typed and not added yet, a cover; continued and saved', async ({
    app,
  }) => {
    await app.page.goto('/book/new');
    await field(app.page, 'title').fill('Nine Small Doors');
    await field(app.page, 'author').fill('Mina Dorval');
    await field(app.page, 'year').fill('-');
    await field(app.page, 'pages').fill('007');
    await chooseCover(app.page, COVER);
    await expect(app.page.getByTestId('cover-image')).toBeVisible();
    await tagField(app.page).fill('doors');
    await stored(app.page, '"tag":"doors"');

    let page = await app.restart();
    await expect(banner(page)).toContainText(TEXT);
    await expect(banner(page)).toContainText('Nine Small Doors');
    await button(page, 'Continue').click();
    await form(page);
    await expect(page).toHaveURL(/\/book\/new$/);
    await expect(field(page, 'title')).toHaveValue('Nine Small Doors');
    await expect(field(page, 'year')).toHaveValue('-');
    await expect(field(page, 'pages')).toHaveValue('007');
    await expect(tagField(page)).toHaveValue('doors');
    await expect(page.getByTestId('cover-image')).toBeVisible();
    await expect(banner(page)).toHaveCount(0);

    // Closed once more, with what was added since.
    await field(page, 'notes').fill('second try');
    await stored(page, 'second try');
    page = await app.restart();
    await button(page, 'Continue').click();
    await expect(field(page, 'notes')).toHaveValue('second try');
    await save(page);
    await expect(page).toHaveURL(/\/book\/\d+$/);
    await nothingStored(page);
    const id = Number(/\d+$/.exec(page.url())![0]);
    expect(await page.evaluate((n) => window.__bookshelf!.readCoverBase64(n), id)).not.toBeNull();

    page = await app.restart();
    await ready(page);
    await expect(banner(page)).toHaveCount(0);
    expect(await titles(page)).toEqual(['Nine Small Doors']);
    expect(await bookOf(page, 'Nine Small Doors')).toMatchObject({ tags: 'doors', pages: 7 });
  });

  test('an edit with only a tag typed', async ({ app }) => {
    await restoreLibrary(app.page, BOOKS);
    await app.page.goto('/book/2/edit');
    await tagField(app.page).fill('winter');
    await stored(app.page, 'winter');
    const page = await app.restart();
    await button(page, 'Continue').click();
    await expect(page).toHaveURL(/\/book\/2\/edit$/);
    await expect(tagField(page)).toHaveValue('winter');
    await save(page);
    await expect(page).not.toHaveURL(/edit/);
    expect((await bookOf(page, 'The Slow Kettle'))!.tags).toBe('tea|||||winter');
    await nothingStored(page);
  });

  test('a copy of a book, with the cover it came with', async ({ app }) => {
    await restoreLibrary(app.page, BOOKS);
    await app.page.goto('/book/1/duplicate');
    await field(app.page, 'notes').fill('signed');
    await stored(app.page, 'signed');
    const page = await app.restart();
    await button(page, 'Continue').click();
    await expect(page).toHaveURL(/\/book\/1\/duplicate$/);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Duplicate book');
    await expect(page.getByTestId('cover-image')).toBeVisible();
    await save(page);
    await expect(page).toHaveURL(/\/book\/3$/);
    expect(await titles(page)).toEqual(['Paper Harbour', 'The Slow Kettle', 'Paper Harbour copy']);
    const [first, copy] = await page.evaluate(() =>
      Promise.all([1, 3].map((id) => window.__bookshelf!.readCoverBase64(id))),
    );
    expect(copy).toBe(first);
  });

  test('a book changed meanwhile asks as always; one that was deleted becomes a new one', async ({
    app,
  }) => {
    await restoreLibrary(app.page, BOOKS);
    await app.page.goto('/book/1/edit');
    await field(app.page, 'notes').fill('mine');
    await stored(app.page, 'mine');
    let page = await app.restart();
    await expect(banner(page)).toBeVisible();
    const write = (page: Page, sql: string) =>
      page.evaluate(async (text) => {
        const { db, library } = window.__bookshelf!;
        await db.exec(text);
        library.events.emit({ kind: 'books' });
      }, sql);
    await write(page, "UPDATE booksTable SET publisher = 'Elsewhere' WHERE id = 1");
    await button(page, 'Continue').click();
    await expect(field(page, 'notes')).toHaveValue('mine');
    await save(page);
    const conflict = page.getByTestId('conflict-dialog');
    await expect(conflict).toBeVisible();
    await conflict.getByRole('button', { name: 'Reload book' }).click();
    await expect(field(page, 'publisher')).toHaveValue('Elsewhere');
    await expect(field(page, 'notes')).toHaveValue('');
    await nothingStored(page);

    await field(page, 'notes').fill('mine again');
    await stored(page, 'mine again');
    page = await app.restart();
    await expect(banner(page)).toBeVisible();
    await write(page, 'DELETE FROM booksTable WHERE id = 1');
    await button(page, 'Continue').click();
    await expect(page.getByText('This book has been deleted.')).toBeVisible();
    await expect(page).toHaveURL(/\/book\/new$/);
    await save(page);
    await expect(page).toHaveURL(/\/book\/3$/);
    expect(await bookOf(page, 'Paper Harbour')).toMatchObject({ id: 3, notes: 'mine again' });
  });

  test('on the form itself: offered there, before its fields, also over something typed', async ({
    app,
  }) => {
    await app.page.goto('/book/new');
    await field(app.page, 'title').fill('First');
    await stored(app.page, 'First');
    const page = await app.restart('/book/new');
    await form(page);
    await expect(banner(page)).toContainText('First');
    await expect(field(page, 'title')).toHaveValue('');
    await field(page, 'title').fill('Second');
    await stored(page, 'Second');
    await button(page, 'Continue').click();
    const question = page.getByRole('dialog', { name: 'Discard changes?' });
    await question.getByRole('button', { name: 'Keep editing' }).click();
    await expect(field(page, 'title')).toHaveValue('Second');
    await button(page, 'Continue').click();
    await question.getByRole('button', { name: 'Discard' }).click();
    await expect(field(page, 'title')).toHaveValue('First');
    await expect(banner(page)).toHaveCount(0);
    await stored(page, 'First');
    // It still asks before it is left, and then it is gone for good.
    await page.getByTestId('cancel-button').click();
    await question.getByRole('button', { name: 'Discard' }).click();
    await ready(page);
    await nothingStored(page);
    await page.goBack().catch(() => undefined);
    await expect(banner(page)).toHaveCount(0);
  });
});

test('a second one beside the first: both are offered, the newest first, none is lost', async ({
  app,
}) => {
  await restoreLibrary(app.page, BOOKS);
  await app.page.goto('/book/new');
  await field(app.page, 'title').fill('First');
  await chooseCover(app.page, COVER);
  await stored(app.page, '"kind":"set"');
  let page = await app.restart('/book/2/edit');
  await expect(banner(page)).toContainText('First');
  await field(page, 'notes').fill('of the second');
  await stored(page, 'of the second');

  page = await app.restart();
  await expect(banner(page)).toContainText('The Slow Kettle');
  await button(page, 'Continue').click();
  await expect(field(page, 'notes')).toHaveValue('of the second');
  await expect(page.getByTestId('unfinished-book')).toContainText('First');
  await field(page, 'notes').fill('of the second, and more');
  await stored(page, 'and more');
  page = await app.restart();
  await button(page, 'Continue').click();
  await expect(field(page, 'notes')).toHaveValue('of the second, and more');
  await save(page);
  await expect(page).not.toHaveURL(/edit/);

  page = await app.restart();
  await expect(banner(page)).toContainText('First');
  await button(page, 'Continue').click();
  await expect(field(page, 'title')).toHaveValue('First');
  await expect(page.getByTestId('cover-image')).toBeVisible();
  await page.getByTestId('cancel-button').click();
  await page.getByRole('dialog').getByRole('button', { name: 'Discard' }).click();
  await nothingStored(page);
});

test.describe('what ends an unfinished book', () => {
  test('Discard in the form, and Discard in the banner with Undo', async ({ app }) => {
    await app.page.goto('/');
    await ready(app.page);
    await app.page.evaluate(() => history.pushState(null, '', '/'));
    await app.page.goto('/book/new');
    await field(app.page, 'title').fill('Not kept');
    await stored(app.page, 'Not kept');
    await app.page.getByTestId('cancel-button').click();
    await app.page.getByRole('dialog').getByRole('button', { name: 'Discard' }).click();
    await nothingStored(app.page);

    await app.page.goto('/book/new');
    await field(app.page, 'title').fill('Kept');
    await chooseCover(app.page, COVER);
    await stored(app.page, '"kind":"set"');
    let page = await app.restart();
    await button(page, 'Discard').click();
    await expect(banner(page)).toHaveCount(0);
    await expect(page.getByRole('tab', { selected: true })).toBeFocused();
    await expect(page.getByText('Unsaved book discarded')).toBeVisible();
    await nothingStored(page);
    await page.getByRole('button', { name: 'Undo' }).click();
    await expect(banner(page)).toContainText('Kept');
    await stored(page, 'Kept');
    page = await app.restart();
    await button(page, 'Continue').click();
    await expect(page.getByTestId('cover-image')).toBeVisible();
    page = await app.restart();
    await button(page, 'Discard').click();
    await nothingStored(page);
    page = await app.restart();
    await ready(page);
    await expect(banner(page)).toHaveCount(0);
  });

  test('a restore of a backup', async ({ app }) => {
    await restoreLibrary(app.page, BOOKS);
    await app.page.goto('/book/1/edit');
    await field(app.page, 'notes').fill('mine');
    await stored(app.page, 'mine');
    const page = await app.restart();
    await expect(banner(page)).toBeVisible();
    await restoreLibrary(page, BOOKS);
    await expect(banner(page)).toHaveCount(0);
    await nothingStored(page);
  });

  test('an update of the app that does not know it, or a day', async ({ app }) => {
    await app.page.goto('/book/new');
    await field(app.page, 'title').fill('Old format');
    await stored(app.page, 'Old format');
    // Something it does not know does no harm; another format does.
    await changeStoredForm(app.page, { later: 'field' });
    let page = await app.restart();
    await expect(banner(page)).toBeVisible();
    await changeStoredForm(page, { format: 0, book: 'as it was before' });
    page = await app.restart();
    await ready(page);
    await expect(banner(page)).toHaveCount(0);
    await nothingStored(page);

    await page.goto('/book/new');
    await field(page, 'title').fill('Yesterday');
    await stored(page, 'Yesterday');
    await changeStoredForm(page, { savedAt: Date.now() - 24 * 60 * 60 * 1000 });
    page = await app.restart();
    await ready(page);
    await expect(banner(page)).toHaveCount(0);
    await nothingStored(page);
  });
});

test('a write cut off in the middle leaves the last whole snapshot', async ({ app }) => {
  await app.page.goto('/book/new');
  await field(app.page, 'title').fill('Whole');
  await stored(app.page, 'Whole');
  await app.page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        const opening = indexedDB.open('bookshelf-temp');
        opening.onsuccess = () => {
          const store = opening.result.transaction('forms', 'readwrite').objectStore('forms');
          store.clear();
          store.put({ format: 1, torn: true }, 'form');
          // Never finished: one request after the other keeps the transaction open.
          const goOn = () => (store.get('form').onsuccess = goOn);
          store.get('form').onsuccess = () => {
            resolve();
            goOn();
          };
        };
      }),
  );
  const page = await app.restart();
  await expect(banner(page)).toContainText('Whole');
});

test('closed between the saving of a book and the removal of its snapshot', async ({ app }) => {
  await app.page.goto('/book/new');
  await field(app.page, 'title').fill('Saved');
  await field(app.page, 'author').fill('Mina Dorval');
  await stored(app.page, 'Mina Dorval');
  const snapshot = (await storedForm(app.page))!;
  await save(app.page);
  await expect(app.page).toHaveURL(/\/book\/1$/);
  await nothingStored(app.page);
  await changeStoredForm(app.page, snapshot);
  const page = await app.restart();
  await ready(page);
  await expect(banner(page)).toHaveCount(0);
  await nothingStored(page);
});

test('saved, although the last snapshots could not be written', async ({ app }) => {
  await restoreLibrary(app.page, BOOKS);
  await app.page.goto('/book/2/edit');
  await field(app.page, 'notes').fill('first');
  await stored(app.page, 'first');
  await app.page.evaluate(() => {
    IDBDatabase.prototype.transaction = () => {
      throw new DOMException('Full', 'QuotaExceededError');
    };
  });
  await field(app.page, 'notes').fill('second');
  await save(app.page);
  await expect(app.page).not.toHaveURL(/edit/);
  const page = await app.restart();
  await ready(page);
  await nothingStored(page);
  await expect(banner(page)).toHaveCount(0);
  expect((await bookOf(page, 'The Slow Kettle'))!.notes).toBe('second');
});

test('a page that crashes is no different', async ({ app, browserName }) => {
  test.skip(browserName !== 'chromium', 'only Chromium has an address that crashes the page');
  await app.page.goto('/book/new');
  await field(app.page, 'title').fill('Crashed');
  await stored(app.page, 'Crashed');
  const crashed = app.page.waitForEvent('crash');
  await app.page.goto('chrome://crash').catch(() => undefined);
  await crashed;
  const page = await app.context.newPage();
  await page.goto('/');
  await expect(banner(page)).toContainText('Crashed');
});

test('closed while the reader is at a search engine for the cover', async ({ app }) => {
  await app.page.goto('/book/new');
  await field(app.page, 'title').fill('Nine Small Doors');
  await app.page.getByTestId('cover-add').click();
  await app.page.getByTestId('cover-option-search').click();
  const notice = app.page.getByTestId('cover-search-notice');
  await expect(notice).toBeVisible();
  // No shop and no search engine is really asked.
  await app.context.setOffline(true);
  await notice.getByRole('button', { name: "I'm okay with that", exact: true }).click();
  await Promise.all([
    app.page.waitForEvent('popup'),
    app.page.getByTestId('cover-search-link').click(),
  ]);
  await stored(app.page, 'Nine Small Doors');

  const page = await app.restart();
  await expect(banner(page)).toContainText('Nine Small Doors');
  await button(page, 'Continue').click();
  await expect(field(page, 'title')).toHaveValue('Nine Small Doors');
});

test('two windows: the second gets the form when the first is closed', async ({ app }) => {
  await app.page.goto('/book/new');
  await field(app.page, 'title').fill('In the first');
  await stored(app.page, 'In the first');
  const second = await app.context.newPage();
  await second.goto('/');
  await expect(second.getByTestId('db-in-use')).toBeVisible();
  await expect(banner(second)).toHaveCount(0);
  await field(app.page, 'author').fill('Still open');
  await stored(app.page, 'Still open');
  await app.page.close();
  await second.getByRole('button', { name: 'Try again' }).click();
  await button(second, 'Continue').click();
  await expect(field(second, 'title')).toHaveValue('In the first');
  await expect(field(second, 'author')).toHaveValue('Still open');
});

test('without storage the form works as before', async ({ app }) => {
  await app.page.addInitScript(() => {
    IDBFactory.prototype.open = () => {
      throw new DOMException('Refused', 'SecurityError');
    };
  });
  await app.page.goto('/book/new');
  await field(app.page, 'title').fill('No storage');
  await field(app.page, 'author').fill('Nobody');
  await app.page.waitForTimeout(1500); // a write was tried
  await expect(app.page.getByRole('alert')).toHaveCount(0);
  await save(app.page);
  await expect(app.page).toHaveURL(/\/book\/1$/);
});

test('a prefill that nobody touched is not offered', async ({ app }) => {
  await app.page.goto('/book/new?title=Dune&author=Frank%20Herbert');
  await expect(field(app.page, 'title')).toHaveValue('Dune');
  await app.page.waitForTimeout(1500);
  expect(await storedForm(app.page)).toBeNull();
  await field(app.page, 'notes').fill('a gift');
  await stored(app.page, 'a gift');
  const page = await app.restart();
  await button(page, 'Continue').click();
  await expect(field(page, 'title')).toHaveValue('Dune');
  await expect(field(page, 'notes')).toHaveValue('a gift');
});

for (const vp of [
  { name: 'phone', width: 360, height: 740 },
  { name: 'desktop', width: 1440, height: 900 },
]) {
  test.describe(vp.name, () => {
    test.use({ viewport: { width: vp.width, height: vp.height } });
    test('the banner is there from the start or not at all, and fits', async ({ app }) => {
      await restoreLibrary(app.page, BOOKS);
      await app.page.goto('/book/new');
      await field(app.page, 'title').fill('A Title that Goes On ' + 'and On '.repeat(12));
      await stored(app.page, 'Goes On');
      const page = await app.restart();
      const inPage = page.getByTestId('unfinished-book');
      await ready(page);
      await expect(banner(page)).toBeVisible();
      await expect.poll(() => layoutProblems(page)).toEqual([]);

      // By now it is known, so every page has the banner when it is drawn.
      await page.getByRole('link', { name: 'Discover' }).first().click();
      await expect(page).toHaveURL(/discover/);
      await expect(inPage).toBeVisible();
      await expect.poll(() => layoutProblems(page)).toEqual([]);
      await page.goBack();
      await ready(page);
      await expect(inPage).toBeVisible();
      await expect(banner(page)).toHaveCount(1); // the message has gone with its page
      await expect.poll(() => layoutProblems(page)).toEqual([]);
      await page.goForward();
      await page.evaluate(() => {
        history.pushState({ idx: 9 }, '', '/book/new');
        dispatchEvent(new PopStateEvent('popstate', { state: { idx: 9 } }));
      });
      await form(page);
      await expect(inPage).toBeVisible();
      await expect.poll(() => layoutProblems(page)).toEqual([]);
    });

    test('Home does not wait for the storage, and a late offer moves nothing', async ({ app }) => {
      await restoreLibrary(app.page, BOOKS);
      await app.page.goto('/book/new');
      await field(app.page, 'title').fill('Late');
      await stored(app.page, 'Late');
      const page = await app.restart('/statistics');
      await page.addInitScript(() => {
        const open = IDBFactory.prototype.open;
        const held = new Promise<void>((resolve) => Object.assign(window, { answer: resolve }));
        // An open request that says nothing until it is let go.
        IDBFactory.prototype.open = function (...args) {
          const request = open.apply(this, args);
          const success = Object.getOwnPropertyDescriptor(IDBRequest.prototype, 'onsuccess')!;
          Object.defineProperty(request, 'onsuccess', {
            set(this: IDBRequest, tell: (event: Event) => void) {
              success.set!.call(this, (event: Event) => void held.then(() => tell(event)));
            },
          });
          return request;
        };
      });
      await page.goto('/');
      await ready(page);
      const card = page.getByText('Paper Harbour').first();
      await expect(card).toBeVisible();
      await page.waitForTimeout(2500);
      await expect(banner(page)).toHaveCount(0);
      const place = await card.boundingBox();
      await page.evaluate(() => (window as unknown as { answer: () => void }).answer());
      await expect(banner(page)).toContainText('Late');
      expect(await card.boundingBox()).toEqual(place);
      await expect(page.getByTestId('unfinished-book')).toHaveCount(0);
      await expect.poll(() => layoutProblems(page)).toEqual([]);
      await button(page, 'Continue').click();
      await expect(field(page, 'title')).toHaveValue('Late');
    });
  });
}
