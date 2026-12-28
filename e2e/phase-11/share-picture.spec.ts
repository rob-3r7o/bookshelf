// A picture shared from another app becomes a book's cover (plans/phase-11.md decision 9), on the
// production build with its real service worker. What Android itself does with the manifest is played by
// helpers/share.ts, the host by helpers/pages-host.ts.
import { createHash } from 'node:crypto';
import { expect, type Page } from '../fixtures';
import { layoutProblems } from '../helpers/layout';
import { sampleCover } from '../helpers/library';
import { pagesHost, type PagesHost } from '../helpers/pages-host';
import { storedForm, storedForms, test } from '../helpers/restarting-app';
import { share, sharedPictures, underWorker } from '../helpers/share';
import { SHARED_TEXTS } from '../../tests/helpers/shared-texts';

const PROD = process.env.E2E_PROD_URL!;
test.use({ baseURL: PROD });

const PICTURE = { type: 'image/jpeg', bytes: sampleCover(2) };
const field = (page: Page, name: string) =>
  page.getByTestId(`field-${name}`).locator('input, textarea').first();
const choice = (page: Page) => page.getByTestId('share-cover-choice');
const problem = (page: Page) => page.getByTestId('share-cover-problem');
const row = (page: Page, name: string) => page.getByTestId(`share-cover-${name}`);

async function start(page: Page, path = '/') {
  await page.goto(path);
  await underWorker(page);
}
/** The picture is in the crop editor: all of it is used. */
async function useWhole(page: Page) {
  const apply = page.getByTestId('crop-apply');
  await expect(apply).toHaveAttribute('aria-disabled', 'false');
  await apply.click();
  await expect(page.getByTestId('crop-dialog')).toHaveCount(0);
  await expect(page.getByTestId('cover-image')).toBeVisible();
}
async function addBook(page: Page, title: string) {
  await page.goto('/book/new');
  await field(page, 'title').fill(title);
  await field(page, 'author').fill('Mina Dorval');
  await page.getByTestId('save-button').click();
  await expect(page).toHaveURL(/\/book\/\d+$/);
}
const saved = async (page: Page) => {
  await page.getByTestId('save-button').click();
  await expect(page).toHaveURL(/\/book\/\d+$/);
};
/** The book's own page shows a cover, also after a reload. */
async function hasCover(page: Page, title: string) {
  await page.reload();
  await expect(page.getByRole('heading', { name: title }).first()).toBeVisible();
  await expect(page.locator('main img[src^="blob:"]').first()).toBeVisible();
}
const storedText = (page: Page, text: string) =>
  expect.poll(async () => JSON.stringify(await storedForm(page))).toContain(text);
/** The other window was just closed; WebKit can take a moment to give the library free. */
const takeLibrary = (page: Page) =>
  expect(async () => {
    const button = page.getByRole('button', { name: 'Try again' });
    if (await button.isVisible()) await button.click();
    await expect(choice(page)).toBeVisible({ timeout: 1000 });
  }).toPass({ timeout: 15_000 });
/** The host has a new worker: it is fetched, and answers for the page from now on. */
const takesOver = (page: Page) =>
  page.evaluate(async () => {
    const taken = new Promise((resolve) =>
      navigator.serviceWorker.addEventListener('controllerchange', resolve, { once: true }),
    );
    await (await navigator.serviceWorker.ready).update();
    await taken;
  });
/** The browser's own question before a page with unsaved changes is left. */
const letLeave = (page: Page) => page.on('dialog', (dialog) => void dialog.accept());

test('the handler comes with the worker, under a name with the hash of its content', async ({
  request,
}) => {
  const worker = await (await request.get('/sw.js')).text();
  const [, name] = /importScripts\("(assets\/share-target-[^"]+)"\)/.exec(worker)!;
  const handler = await request.get(`/${name}`);
  expect(handler.headers()['content-type']).toContain('javascript');
  const hash = createHash('sha256').update(await handler.body());
  expect(name).toContain(hash.digest('hex').slice(0, 12));
  // The browser keeps it with the worker: it is not stored twice.
  expect(worker.split(name!)).toHaveLength(2);
});

test('offline: for a book without a cover, for a new book; the host never hears of it', async ({
  app,
}) => {
  const host = await pagesHost();
  try {
    const { page } = app;
    await start(page, host.url);
    await page.goto(`${host.url}/book/new`);
    await field(page, 'title').fill('The Slow Kettle');
    await field(page, 'author').fill('Mina Dorval');
    await saved(page);
    await host.close();

    await share(page, { files: [PICTURE], words: { title: 'A page', url: 'https://a.example' } });
    await expect(page).toHaveURL(/\/add\/share-cover\?token=/);
    await expect(page).toHaveTitle(/^Shared picture/);
    await expect
      .poll(() =>
        page.getByTestId('shared-picture').evaluate((img: HTMLImageElement) => img.naturalWidth),
      )
      .toBeGreaterThan(0);
    await row(page, 'book').filter({ hasText: 'The Slow Kettle' }).click();
    await useWhole(page);
    await expect.poll(() => sharedPictures(page)).toEqual([]);
    await page.getByTestId('save-button').click();
    await expect(page).not.toHaveURL(/edit/);
    await page.goto(`${host.url}/book/1`);
    await hasCover(page, 'The Slow Kettle');

    await share(page, { files: [PICTURE] });
    await expect(row(page, 'new')).toBeVisible();
    await expect(row(page, 'book')).toHaveCount(0); // it has its cover by now
    await row(page, 'new').click();
    await useWhole(page);
    await field(page, 'title').fill('Nine Small Doors');
    await field(page, 'author').fill('Mina Dorval');
    await saved(page);
    await hasCover(page, 'Nine Small Doors');
    expect(host.asked.filter((asked) => asked.startsWith('POST'))).toEqual([]);
  } finally {
    await host.close();
  }
});

test('words lead to the same search by GET and by POST', async ({ app: { page } }) => {
  test.slow();
  await page.route(/openlibrary\.org/, (route) => route.fulfill({ status: 404 }));
  await start(page);
  const input = page.getByTestId('ol-search-input');
  const search = async () => {
    await expect(page).toHaveURL(/\/add\/search/);
    await expect(input).toBeVisible();
    return { q: await input.inputValue(), address: new URL(page.url()).search };
  };
  for (const [name, words, { q }] of [
    ...SHARED_TEXTS,
    ['nothing but a link', { url: 'https://books.example/1' }, { q: '' }] as const,
  ]) {
    await page.goto(`/add/share?${new URLSearchParams(words).toString()}`);
    const byGet = await search();
    expect(byGet.q, name).toBe(q);
    await share(page, { words, files: [{ type: 'application/pdf', bytes: Buffer.from('%PDF') }] });
    expect(await search(), name).toEqual(byGet);
  }
  expect(await sharedPictures(page)).toEqual([]);
});

test('two shares, one after the other; Back leads to the first', async ({ app: { page } }) => {
  await start(page);
  await share(page, { files: [PICTURE] });
  await expect(choice(page)).toBeVisible();
  const first = page.url();
  await share(page, { files: [{ type: 'image/jpeg', bytes: sampleCover(3) }] });
  await expect(choice(page)).toBeVisible();
  expect(page.url()).not.toBe(first);
  expect(await sharedPictures(page)).toHaveLength(2);
  await row(page, 'cancel').click();
  await expect.poll(() => sharedPictures(page)).toHaveLength(1);
  await page.goto(first);
  await row(page, 'new').click();
  await useWhole(page);
  await expect.poll(() => sharedPictures(page)).toEqual([]);
});

test('a token that is unknown or an hour old: a plain message and no picture', async ({ app }) => {
  let { page } = app;
  await start(page);
  await share(page, { files: [PICTURE] });
  await expect(choice(page)).toBeVisible();
  const address = page.url();
  await page.goto('/add/share-cover?token=5b0c7d3e-0000-4000-8000-000000000000');
  await expect(problem(page)).toContainText('not here any more');
  expect(await sharedPictures(page)).toHaveLength(1);

  await sharedPictures(page, { receivedAt: Date.now() - 60 * 60 * 1000 });
  await page.goto(address);
  await expect(problem(page)).toContainText('not here any more');
  await expect(page.getByTestId('shared-picture')).toHaveCount(0);
  await expect.poll(() => sharedPictures(page)).toEqual([]);

  // Never looked at again: gone at the next start, wherever that is.
  await share(page, { files: [PICTURE] });
  await expect(choice(page)).toBeVisible();
  await sharedPictures(page, { receivedAt: Date.now() - 60 * 60 * 1000 });
  page = await app.restart('/statistics');
  await expect.poll(() => sharedPictures(page)).toEqual([]);
});

test('the browser was closed meanwhile: the worker starts anew, and the picture is still there', async ({
  app,
  browserName,
}) => {
  await start(app.page);
  const page = await app.restart('/');
  await underWorker(page);
  if (browserName === 'chromium') {
    // As the browser does by itself when a worker has nothing to do.
    const cdp = await app.context.newCDPSession(page);
    await cdp.send('ServiceWorker.enable');
    await cdp.send('ServiceWorker.stopAllWorkers');
  }
  await share(page, { files: [PICTURE] });
  await expect(choice(page)).toBeVisible();
  const { pathname, search } = new URL(page.url());
  const again = await app.restart(pathname + search);
  await row(again, 'new').click();
  await useWhole(again);
});

test.describe('a picture that cannot be kept', () => {
  test('more than 15 MB', async ({ app: { page } }) => {
    await start(page);
    await share(page, { size: 15 * 1024 * 1024 + 1 });
    await expect(problem(page)).toContainText('15 MB');
    expect(await sharedPictures(page)).toEqual([]);
    await page.getByRole('link', { name: 'Back to your books' }).click();
    await expect(page).toHaveURL(`${PROD}/`);
  });

  test('the storage refuses it', async ({ app: { page } }) => {
    await start(page);
    // A layout that this worker does not know, as after an update.
    await page.evaluate(
      () =>
        new Promise<void>((resolve, reject) => {
          const opening = indexedDB.open('bookshelf-temp', 1000);
          opening.onerror = () => reject(new Error('Not opened'));
          opening.onsuccess = () => {
            opening.result.close();
            resolve();
          };
        }),
    );
    await share(page, { files: [PICTURE] });
    await expect(page).toHaveURL(/\/add\/share-cover\?error=storage$/);
    await expect(problem(page)).toContainText('could not keep this picture');
  });

  test('the storage is full', async ({ app: { page, context }, browserName }) => {
    test.skip(browserName !== 'chromium', 'only Chromium can be given a small storage');
    await start(page);
    const cdp = await context.newCDPSession(page);
    const quota = (quotaSize?: number) =>
      cdp.send('Storage.overrideQuotaForOrigin', { origin: PROD, quotaSize });
    // Room for the library, but not for the picture.
    const used = await page.evaluate(async () => (await navigator.storage.estimate()).usage!);
    await quota(used + 3 * 1024 * 1024);
    await share(page, { size: 12 * 1024 * 1024 });
    await expect(problem(page)).toContainText('could not keep this picture');
    await quota();
    await share(page, { files: [PICTURE] });
    await expect(choice(page)).toBeVisible();
  });
});

test.describe('an unfinished book', () => {
  test('in the window that the share replaces: offered first, with its text, and the picture', async ({
    app: { page },
  }) => {
    letLeave(page);
    await start(page);
    await addBook(page, 'The Slow Kettle');
    await page.goto('/book/new');
    await field(page, 'title').fill('Half a Title');
    await storedText(page, 'Half a Title');
    await share(page, { files: [PICTURE] });
    await expect(choice(page).getByRole('button').first()).toContainText('Half a Title');
    await row(page, 'unfinished').click();
    await useWhole(page);
    await expect(field(page, 'title')).toHaveValue('Half a Title');
    await field(page, 'author').fill('Mina Dorval');
    await saved(page);
    await hasCover(page, 'Half a Title');
  });

  test('and the other one that got the picture: both are there after a restart, with the picture', async ({
    app,
  }) => {
    letLeave(app.page);
    await start(app.page);
    await addBook(app.page, 'The Slow Kettle');
    await app.page.goto('/book/new');
    await field(app.page, 'title').fill('Half a Title');
    await storedText(app.page, 'Half a Title');
    await share(app.page, { files: [PICTURE] });
    await row(app.page, 'book').click();
    await useWhole(app.page);
    await field(app.page, 'notes').fill('a new edition');
    await storedText(app.page, 'a new edition');
    await expect.poll(() => sharedPictures(app.page)).toEqual([]);

    // The phone closes the app at the worst moment.
    let page = await app.restart();
    const offered = (text: string) =>
      page
        .getByTestId('unfinished-book')
        .or(page.locator('.MuiSnackbar-root', { hasText: "didn't finish" }))
        .filter({ hasText: text });
    await offered('The Slow Kettle').getByRole('button', { name: 'Continue' }).click();
    await expect(field(page, 'notes')).toHaveValue('a new edition');
    await expect(page.getByTestId('cover-image')).toBeVisible();
    await page.getByTestId('save-button').click();
    await expect(page).not.toHaveURL(/edit/);
    page = await app.restart('/book/1');
    await hasCover(page, 'The Slow Kettle');
    page = await app.restart();
    await offered('Half a Title').getByRole('button', { name: 'Continue' }).click();
    await expect(field(page, 'title')).toHaveValue('Half a Title');
  });

  test('that cannot be kept with the picture: it stays, and a reload asks again', async ({
    app: { page },
  }) => {
    letLeave(page);
    await start(page);
    await share(page, { files: [PICTURE] });
    await page.evaluate(() => {
      const put = IDBObjectStore.prototype.put;
      IDBObjectStore.prototype.put = function (...args) {
        if (this.name === 'forms') throw new DOMException('Full', 'QuotaExceededError');
        return put.apply(this, args);
      };
    });
    await row(page, 'new').click();
    await useWhole(page);
    await page.waitForTimeout(1500); // a write was tried
    expect(await sharedPictures(page)).toHaveLength(1);
    await page.reload();
    await useWhole(page);
    await expect.poll(() => sharedPictures(page)).toEqual([]);
    expect(JSON.stringify(await storedForm(page))).toContain('"kind":"set"');
  });
});

test.describe('Bookshelf is open in another window', () => {
  test('which has a form with unsaved changes: it keeps them and gets the picture', async ({
    app: { page, context },
  }) => {
    await start(page, '/book/new');
    await field(page, 'title').fill('Typed before');
    const second = await context.newPage();
    await start(second);
    await expect(second.getByTestId('db-in-use')).toBeVisible();
    await share(second, { files: [PICTURE] });
    await expect(second.getByTestId('shared-elsewhere')).toContainText('other window');

    const question = page.getByRole('dialog', { name: 'Which book is this cover for?' });
    await expect(question).toBeVisible();
    await row(page, 'open-form').click();
    await useWhole(page);
    await expect(question).toHaveCount(0);
    await expect(field(page, 'title')).toHaveValue('Typed before');
    await field(page, 'author').fill('Mina Dorval');
    await saved(page);
    await hasCover(page, 'Typed before');
    await expect(second.getByTestId('shared-elsewhere')).toBeVisible();
  });

  test('and is closed before the book is chosen: the picture and the text survive', async ({
    app: { page, context },
  }) => {
    await start(page, '/book/new');
    await field(page, 'title').fill('Typed before');
    await storedText(page, 'Typed before');
    const second = await context.newPage();
    await start(second);
    await share(second, { files: [PICTURE] });
    await expect(second.getByTestId('shared-elsewhere')).toBeVisible();
    await expect(choice(page)).toBeVisible();
    await page.close();
    await takeLibrary(second);
    await row(second, 'unfinished').click();
    await useWhole(second);
    await expect(field(second, 'title')).toHaveValue('Typed before');
  });

  test('and does not answer: the same page as always, and the picture waits', async ({
    app: { page, context },
  }) => {
    await start(page);
    // It has the library, and nothing of it listens.
    const silent = await context.newPage();
    await silent.addInitScript(() => Reflect.deleteProperty(window, 'BroadcastChannel'));
    await page.close();
    await silent.goto('/');
    await expect(silent.getByRole('tab').first()).toBeVisible();
    const second = await context.newPage();
    await start(second);
    await share(second, { files: [PICTURE] });
    await expect(second.getByTestId('db-in-use')).toBeVisible();
    await expect(second).toHaveURL(/token=/);
    await silent.close();
    await takeLibrary(second);
  });
});

test.describe('manifest and worker of different versions', () => {
  let host: PagesHost;
  test.afterEach(() => host.close());
  const words = { title: 'A Garden', url: 'https://books.example/1' };

  test('both new: the picture arrives', async ({ app: { page } }) => {
    host = await pagesHost();
    await start(page, host.url);
    await share(page, { files: [PICTURE], words });
    await expect(choice(page)).toBeVisible();
  });

  for (const worker of ['new', 'old', 'none'] as const)
    test(`old manifest (GET), worker: ${worker}`, async ({ app: { page } }) => {
      host = await pagesHost(worker);
      await page.goto(host.url);
      if (worker !== 'none') await underWorker(page);
      await page.goto(`${host.url}/add/share?${new URLSearchParams(words).toString()}`);
      await expect(page.getByTestId('ol-search-input')).toHaveValue('A Garden');
    });

  for (const worker of ['old', 'none'] as const)
    test(`new manifest (POST), worker: ${worker}: the app opens and says what to do`, async ({
      app: { page },
    }) => {
      host = await pagesHost(worker);
      await page.goto(host.url);
      if (worker !== 'none') await underWorker(page);
      await share(page, { files: [PICTURE], words });
      await expect(problem(page)).toContainText('Please share it again');
      expect(host.asked).toContain('POST /add/share');
    });
});

test('an update of the app brings the new handler', async ({ app: { page } }) => {
  // The same origin serves the worker of before, then today's.
  const host = await pagesHost('old');
  try {
    await start(page, host.url);
    await share(page, { files: [PICTURE] });
    await expect(problem(page)).toBeVisible();
    host.setWorker('new');
    await takesOver(page);
    await share(page, { files: [PICTURE] });
    await expect(choice(page)).toBeVisible();
  } finally {
    await host.close();
  }
});

test('the version of 2026-12-27 is still installed: a page it knows, and what it kept is read', async ({
  app: { page },
}) => {
  // Its worker and its cached app, really built: git archive 7b3cd87, npx vite build --outDir <folder>.
  const installed = process.env.E2E_OLD_BUILD;
  test.skip(!installed, 'needs a build of 7b3cd87, its folder in E2E_OLD_BUILD');
  const host = await pagesHost('old', installed);
  letLeave(page);
  try {
    await start(page, host.url);
    await page.goto(`${host.url}/book/new`);
    await field(page, 'title').fill('Typed in the old one');
    await storedText(page, 'Typed in the old one');

    host.deploy();
    await share(page, { files: [PICTURE], words: { title: 'A Garden' } });
    expect(host.asked).toContain('POST /add/share');
    await expect(page.getByTestId('ol-search-input')).toBeVisible();
    await expect(page.getByTestId('route-not-found')).toHaveCount(0);
    await page.goto(`${host.url}/add/share?title=A%20Garden`);
    await expect(page.getByTestId('ol-search-input')).toHaveValue('A Garden');
    // It is really that version: the page for shared pictures is unknown to it.
    await page.goto(`${host.url}/add/share-cover`);
    await expect(page.getByTestId('route-not-found')).toBeVisible();

    host.setWorker('new');
    await takesOver(page);
    await share(page, { files: [PICTURE] });
    await expect(row(page, 'unfinished')).toContainText('Typed in the old one');
    await row(page, 'unfinished').click();
    await useWhole(page);
    await expect(field(page, 'title')).toHaveValue('Typed in the old one');
    await expect.poll(() => sharedPictures(page)).toEqual([]);
    expect(await storedForms(page)).toHaveLength(1);
  } finally {
    await host.close();
  }
});

test('with the keyboard alone', async ({ app: { page } }) => {
  await start(page);
  await addBook(page, 'The Slow Kettle');
  await share(page, { files: [PICTURE] });
  await expect(choice(page)).toBeVisible();
  const search = page.getByTestId('share-cover-search');
  await search.focus();
  await page.keyboard.type('nothing like it');
  await expect(page.getByRole('status')).toHaveText('No books found.');
  await page.keyboard.press('Escape');
  await expect(search).toHaveValue('');
  await expect(search).toBeFocused();
  await page.keyboard.type('kettle');
  await expect(page.getByRole('status')).toHaveText('1 books');
  await page.keyboard.press('Tab'); // the button that clears the field
  await page.keyboard.press('Tab');
  await expect(row(page, 'book').last()).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('crop-apply')).toHaveAttribute('aria-disabled', 'false');
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('crop-dialog')).toHaveCount(0);
  await expect(page.getByTestId('cover-add')).toBeFocused();
  await expect(page).toHaveURL(/\/book\/1\/edit$/);
  await expect.poll(() => sharedPictures(page)).toEqual([]);
});

for (const vp of [
  { name: 'phone', width: 360, height: 740 },
  { name: 'desktop', width: 1440, height: 900 },
])
  test.describe(vp.name, () => {
    test.use({ viewport: { width: vp.width, height: vp.height } });
    test('fits, also with doubled text and from right to left', async ({ app }) => {
      const { page, context } = app;
      await start(page);
      await addBook(page, 'A Title that Goes On ' + 'and On '.repeat(12));
      await addBook(page, 'Donaudampfschifffahrtsgesellschaftskapitänsmütze');
      const second = await context.newPage();
      await start(second);
      await share(second, { files: [PICTURE] });
      await expect(choice(page)).toBeVisible();
      const all = async () => {
        await expect.poll(() => layoutProblems(page)).toEqual([]);
        await expect.poll(() => layoutProblems(second)).toEqual([]);
      };
      await all();
      for (const each of [page, second])
        await each.evaluate(() => (document.documentElement.style.fontSize = '200%'));
      await all();
      await page.close();
      await takeLibrary(second);
      await expect.poll(() => layoutProblems(second)).toEqual([]);
      const address = second.url();
      await second.evaluate(() =>
        localStorage.setItem('bookshelf:pref:v1:Locale', JSON.stringify({ locale: 'ar-SA' })),
      );
      await second.goto(address);
      await expect(choice(second)).toBeVisible();
      await expect(second.locator('html')).toHaveAttribute('dir', 'rtl');
      await expect.poll(() => layoutProblems(second)).toEqual([]);
    });
  });
