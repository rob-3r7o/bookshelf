// P11-2: "Search online for the cover", with the app's own search logic and every outside host made
// up (cover-sources-mock.ts). What is asked of whom and when, keyboard and focus, choosing and its
// races, pasting and dropping a picture, offline and failures, and small screens, large text and
// right-to-left.
import { strFromU8, unzipSync } from 'fflate';
import { expect, test, type Page } from '../fixtures';
import { chooseCover } from '../helpers/cover';
import { useLanguage } from '../helpers/language';
import { layoutProblems } from '../helpers/layout';
import { sampleCover } from '../helpers/library';
import { mockCoverSources, putCookies, SHOP_HOSTS, SOURCE_HOSTS } from './cover-sources-mock';

const ISBN = '9780441172719';
const ITEM = 'Search online for the cover';
const AGREE = "I'm okay with that";
const FOR_GOOD = "I'm okay with that and don't show this again";

// WebKit's service worker would bypass `page.route`: block it (the mocks must see every request).
test.use({ serviceWorkers: 'block' });

async function openForm(page: Page, { isbn = ISBN, title = 'Dune', author = 'Herbert' } = {}) {
  await page.goto('/book/new');
  await page.waitForFunction(() => window.__bookshelf !== undefined);
  await expect(page.getByTestId('book-form')).toBeVisible();
  await page.locator('[data-testid="field-title"] textarea:not([aria-hidden])').fill(title);
  await page.locator('[data-testid="field-author"] textarea:not([aria-hidden])').fill(author);
  if (isbn !== '') await page.getByTestId('field-isbn').locator('input').fill(isbn);
}

const dialog = (page: Page) => page.getByTestId('cover-search').getByRole('dialog');
const cards = (page: Page) => page.getByTestId('cover-hit');
const apple = (page: Page, n: number) =>
  page.locator('[data-testid="cover-hit"][data-source="apple"]').filter({ hasText: `Dune ${n}` });
const field = (page: Page) => page.getByRole('searchbox', { name: 'Title, author or ISBN' });
const status = (page: Page) => page.getByTestId('cover-search-status');

async function open(page: Page, button: 'cover-add' | 'cover-change' = 'cover-add') {
  await page.getByTestId(button).click();
  await page.getByTestId('cover-option-search').click();
  await expect(dialog(page)).toBeVisible();
}
async function openAndAgree(page: Page) {
  await open(page);
  const notice = page.getByTestId('cover-search-notice');
  const agree = notice.getByRole('button', { name: AGREE, exact: true });
  if (await notice.isVisible()) await agree.click();
}

/** At how many places the list was in 30 frames. */
const scrollPlaces = (page: Page) =>
  page.evaluate(async () => {
    let area = document.querySelector('[data-testid="cover-search-web"]')!.parentElement!;
    while (!/auto|scroll/.test(getComputedStyle(area).overflowY)) area = area.parentElement!;
    const places = new Set<number>();
    for (let i = 0; i < 30; i++) {
      await new Promise(requestAnimationFrame);
      places.add(area.scrollTop);
    }
    return places.size;
  });

async function noSidewaysScroll(page: Page) {
  const overflow = await page.evaluate(() => {
    const paper = document.querySelector<HTMLElement>(
      '[data-testid="cover-search"] [role="dialog"]',
    )!;
    const width = document.documentElement.clientWidth;
    const outside: string[] = [];
    for (const el of paper.querySelectorAll<HTMLElement>('*')) {
      // The ripple and the moving bar are clipped by their parent; a hidden text for screen
      // readers is one pixel.
      if (el.closest('.MuiTouchRipple-root, .MuiLinearProgress-root')) continue;
      const box = el.getBoundingClientRect();
      if (box.width > 1 && (box.right > width + 1 || box.left < -1)) outside.push(el.tagName);
    }
    return {
      page: document.documentElement.scrollWidth - width,
      // Its content, which is the part that scrolls.
      content: Math.max(
        ...[paper, ...paper.querySelectorAll<HTMLElement>(':scope > div')].map(
          (el) => el.scrollWidth - el.clientWidth,
        ),
      ),
      outside: outside.slice(0, 5),
    };
  });
  expect(overflow).toEqual({ page: 0, content: 0, outside: [] });
}

/** Every card's picture has been asked for and has come. */
async function thumbnailsIn(page: Page) {
  for (const picture of await cards(page).locator('img').all()) {
    await picture.scrollIntoViewIfNeeded();
    await expect
      .poll(() => picture.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth))
      .toBeGreaterThan(0);
  }
  await page.waitForTimeout(300);
}

/** Holds every decoding of a picture by the page until `window.__decode()`. */
const holdDecoding = (page: Page) =>
  page.evaluate(() => {
    const real = window.createImageBitmap.bind(window);
    const held = window as { __decode?: () => void; __decoding?: number };
    const gate = new Promise<void>((resolve) => (held.__decode = resolve));
    held.__decoding = 0;
    window.createImageBitmap = (async (...args: Parameters<typeof real>) => {
      held.__decoding!++;
      await gate;
      return real(...args);
    }) as typeof createImageBitmap;
  });
const decoding = (page: Page) =>
  page.evaluate(() => (window as { __decoding?: number }).__decoding);
const decode = (page: Page) =>
  page.evaluate(() => (window as { __decode?: () => void }).__decode!());

/** The colour in the middle of the stored cover of a book. */
const storedColour = (page: Page, id: number) =>
  page.evaluate(async (book) => {
    const base64 = await window.__bookshelf!.readCoverBase64(book);
    const bytes = Uint8Array.from(atob(base64!), (c) => c.charCodeAt(0));
    const picture = await createImageBitmap(new Blob([bytes], { type: 'image/jpeg' }));
    const canvas = new OffscreenCanvas(1, 1);
    const context = canvas.getContext('2d')!;
    context.drawImage(picture, picture.width / 2, picture.height / 2, 1, 1, 0, 0, 1, 1);
    const [r, g, b] = context.getImageData(0, 0, 1, 1).data;
    return r! > g! && r! > b! ? 'red' : g! > r! && g! > b! ? 'green' : 'other';
  }, id);

/** A JPEG of one colour, made by the browser. */
const solid = async (page: Page, colour: string) =>
  Buffer.from(
    await page.evaluate(async (fill) => {
      const canvas = new OffscreenCanvas(300, 450);
      const context = canvas.getContext('2d')!;
      context.fillStyle = fill;
      context.fillRect(0, 0, 300, 450);
      const blob = await canvas.convertToBlob({ type: 'image/jpeg' });
      return btoa(String.fromCharCode(...new Uint8Array(await blob.arrayBuffer())));
    }, colour),
    'base64',
  );

/** "Paste cover" finds what `window.__clipboard` gives: a picture, or a refusal. */
const fakeClipboard = (page: Page) =>
  page.addInitScript(() => {
    const items = async () => {
      if ((window as { __refuse?: boolean }).__refuse) {
        throw new DOMException('denied', 'NotAllowedError');
      }
      const canvas = new OffscreenCanvas(300, 450);
      const context = canvas.getContext('2d')!;
      context.fillStyle = '#2060c0';
      context.fillRect(0, 0, 300, 450);
      const blob = await canvas.convertToBlob({ type: 'image/png' });
      return [{ types: ['image/png'], getType: () => Promise.resolve(blob) }];
    };
    Object.defineProperty(navigator.clipboard, 'read', { configurable: true, value: items });
  });

for (const vp of [
  { name: 'phone 360x740', width: 360, height: 740 },
  { name: 'desktop 1440x900', width: 1440, height: 900 },
] as const) {
  test.describe(vp.name, () => {
    test.use({ viewport: { width: vp.width, height: vp.height } });

    test('keyboard only: the notice, the search, the grid, a choice that is saved', async ({
      page,
      context,
      browserName,
    }) => {
      await putCookies(context);
      const mock = await mockCoverSources(page);
      await openForm(page);

      await page.getByTestId('cover-add').focus();
      await page.keyboard.press('Enter');
      await expect(
        page.getByRole('menuitem', { name: 'Load cover from your device' }),
      ).toBeFocused();
      await page.keyboard.press('ArrowDown');
      await page.keyboard.press('ArrowDown');
      await expect(page.getByRole('menuitem', { name: ITEM })).toBeFocused();
      await page.keyboard.press('Enter');

      const box = (await dialog(page).boundingBox())!;
      if (vp.width < 600) expect(box).toMatchObject({ x: 0, y: 0, width: vp.width });
      else expect(box.width).toBeLessThanOrEqual(900);

      // Nothing is asked of anyone before the agreement.
      await expect(page.getByTestId('cover-search-notice')).toBeFocused();
      await noSidewaysScroll(page);
      await page.waitForTimeout(400);
      expect(mock.asked).toEqual([]);
      await page.keyboard.press('Tab');
      await page.keyboard.press('Tab');
      await expect(dialog(page).getByRole('button', { name: AGREE, exact: true })).toBeFocused();
      // What a screen reader is told, in order.
      await status(page).evaluate((node) => {
        const said: string[] = [];
        (window as { __said?: string[] }).__said = said;
        new MutationObserver(() => said.push(node.textContent ?? '')).observe(node, {
          subtree: true,
          childList: true,
          characterData: true,
        });
      });
      await page.keyboard.press('Enter');

      // The shops by ISBN first, then Apple and Open Library in turn. Casa del Libro has none.
      await expect(status(page)).toHaveText('Covers found: 10');
      await expect(field(page)).toHaveValue('Dune Herbert');
      const sources = await cards(page).evaluateAll((all) =>
        all.map((c) => c.getAttribute('data-source')),
      );
      // The two shops in the order they answered in.
      expect(sources.slice(0, 2).sort()).toEqual(['amazon', 'penguin']);
      expect(sources.slice(2)).toEqual([
        'apple',
        'openlibrary',
        'apple',
        'openlibrary',
        'apple',
        'openlibrary',
        'apple',
        'openlibrary',
      ]);
      await expect(cards(page).first()).toBeFocused();
      await expect(page.getByTestId('cover-search-silent')).toHaveCount(0);
      // The number of covers is told once for the search, not as each source answers.
      expect(await page.evaluate(() => (window as { __said?: string[] }).__said)).toEqual([
        'Searching for covers',
        'Covers found: 10',
      ]);

      // Nobody gets a cookie or the address of the page.
      for (const request of mock.asked) {
        expect(SOURCE_HOSTS).toContain(request.host);
        expect(request.referer, request.url).toBeUndefined();
        expect(request.cookie, request.url).toBeUndefined();
      }
      // The cookies are real ones: a request that asks for them takes them (Firefox keeps those of
      // other sites apart).
      if (browserName === 'chromium') {
        await page.evaluate(() =>
          fetch('https://itunes.apple.com/control', { credentials: 'include' }).catch(() => null),
        );
        await expect.poll(() => mock.asked.at(-1)?.cookie).toBe('reader=me');
      }

      // Typing asks nothing, of no host; Enter does. The thumbnails below the fold are fetched
      // when they come near: each is brought into view first.
      await thumbnailsIn(page);
      const before = mock.asked.length;
      await field(page).focus();
      await page.keyboard.press('End');
      await page.keyboard.type(' Messiah', { delay: 30 });
      await page.waitForTimeout(500);
      expect(mock.asked.slice(before)).toEqual([]);
      await page.keyboard.press('Enter');
      await expect
        .poll(() => mock.asked.slice(before).map((r) => r.host))
        .toEqual(expect.arrayContaining(['itunes.apple.com', 'openlibrary.org']));
      expect(mock.asked.slice(before).filter((r) => SHOP_HOSTS.includes(r.host as never))).toEqual(
        [],
      );
      expect(
        mock.asked.find((r, i) => i >= before && r.host === 'itunes.apple.com')!.url,
      ).toContain('term=Dune+Herbert+Messiah');
      await expect(cards(page).first()).toBeFocused();

      // Through the grid, and the third cover (Apple's first) is chosen.
      await page.keyboard.press('Tab');
      await page.keyboard.press('Tab');
      await expect(cards(page).nth(2)).toBeFocused();
      await page.keyboard.press('Enter');
      await expect(page.getByTestId('cover-search')).toHaveCount(0);
      await expect(page.getByTestId('cover-image')).toBeVisible();
      await expect(page.getByTestId('crop-dialog')).toHaveCount(0); // not cropped
      await expect(page.getByTestId('cover-change')).toBeFocused();

      await page.getByTestId('save-button').click();
      await expect(page).toHaveURL(/\/book\/\d+$/);
      await page.reload();
      await page.waitForFunction(() => window.__bookshelf !== undefined);
      await expect(page.locator('main img[src^="blob:"]').first()).toBeVisible();
      // And in a backup.
      const backup = await page.evaluate(() => window.__bookshelf!.exportBase64());
      const files = unzipSync(Buffer.from(backup, 'base64'));
      expect(Object.keys(files)).toContain('1.jpg');
      // The agreement is of this device only, not of a backup.
      for (const [name, bytes] of Object.entries(files))
        if (!name.endsWith('.jpg')) expect(strFromU8(bytes)).not.toContain('noticeSeen');
    });

    test('Escape gives the focus back; "don\'t show again" is remembered', async ({ page }) => {
      const mock = await mockCoverSources(page);
      await openForm(page);
      await page.getByTestId('cover-add').click();
      await page.getByTestId('cover-option-search').click();
      await page.getByRole('button', { name: 'Take me back' }).click();
      await expect(page.getByTestId('cover-search')).toHaveCount(0);
      await expect(page.getByTestId('cover-add')).toBeFocused();
      expect(mock.asked).toEqual([]);

      await open(page);
      await page.getByRole('button', { name: FOR_GOOD }).click();
      await expect(cards(page).first()).toBeVisible();
      await page.keyboard.press('Escape');
      await expect(page.getByTestId('cover-search')).toHaveCount(0);
      await expect(page.getByTestId('cover-add')).toBeFocused();

      await openForm(page);
      await open(page);
      await expect(page.getByTestId('cover-search-notice')).toHaveCount(0);
      await expect(cards(page).first()).toBeVisible();
    });
  });
}

test('a cover chosen and then given up leaves the stored book as it was', async ({ page }) => {
  await mockCoverSources(page);
  await openForm(page);
  await page.getByTestId('save-button').click();
  await expect(page).toHaveURL(/\/book\/\d+$/);
  await page.goto('/book/1/edit');
  await openAndAgree(page);
  await cards(page).first().click();
  await expect(page.getByTestId('cover-image')).toBeVisible();
  await page.getByRole('button', { name: 'Back', exact: true }).click();
  await page.getByRole('button', { name: 'Discard' }).click();
  await expect(page).not.toHaveURL(/edit/);
  expect(await page.evaluate(() => window.__bookshelf!.readCoverBase64(1))).toBeNull();
});

test('A then B: B stays when A arrives last, and is the one saved', async ({ page }) => {
  const mock = await mockCoverSources(page);
  await openForm(page);
  const red = await solid(page, '#c01010');
  const green = await solid(page, '#10a010');
  mock.picture = (n) => (n === 1 ? red : n === 2 ? green : sampleCover(3));
  const release = mock.hold(/book1\.jpg\/600x900/);

  await openAndAgree(page);
  await apple(page, 1).click();
  await expect(page.getByTestId('cover-downloading')).toBeVisible();
  await openAndAgree(page);
  await apple(page, 2).click();
  await expect(page.getByTestId('cover-image')).toBeVisible();
  await expect(page.getByTestId('cover-downloading')).toHaveCount(0);
  release();
  await page.waitForTimeout(500);
  await page.getByTestId('save-button').click();
  await expect(page).toHaveURL(/\/book\/\d+$/);
  expect(await storedColour(page, 1)).toBe('green');
});

test('closing while the sources are still answering leaves the form as it was', async ({
  page,
}) => {
  const mock = await mockCoverSources(page);
  const release = mock.hold(/media-amazon|itunes|search\.json/);
  await openForm(page);
  await openAndAgree(page);
  await expect(status(page)).toHaveText('Searching for covers');
  await expect.poll(() => mock.asked.length).toBeGreaterThanOrEqual(3);
  await page.getByTestId('cover-search-close').click();
  await expect(page.getByTestId('cover-search')).toHaveCount(0);
  release();
  await page.waitForTimeout(400);
  await expect(page.getByTestId('cover-add')).toBeVisible();
  await expect(page.getByTestId('cover-downloading')).toHaveCount(0);
  await expect(page.getByTestId('cover-add')).toBeFocused();
});

test('results do not take the focus from who already writes the next search', async ({ page }) => {
  const mock = await mockCoverSources(page);
  await openForm(page);
  await openAndAgree(page);
  await expect(cards(page).first()).toBeFocused();
  const release = mock.hold(/media-amazon|itunes|search\.json/);
  await field(page).fill('Emma');
  await field(page).press('Enter');
  await expect(status(page)).toHaveText('Searching for covers');
  await field(page).pressSequentially(' Au');
  release();
  await expect(status(page)).toHaveText(/^Covers found/);
  await expect(field(page)).toBeFocused();
  await field(page).pressSequentially('sten');
  await expect(field(page)).toHaveValue('Emma Austen');
});

test('covers by words come 8 at first; "Search the web" is near', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  const mock = await mockCoverSources(page);
  mock.count = 24;
  await openForm(page);
  await openAndAgree(page);
  await expect(status(page)).toHaveText('Covers found: 50');
  await expect(cards(page)).toHaveCount(10);
  // From the top of the results to the web search: a few screens, not a dozen.
  const screens = await page.evaluate(() => {
    const web = document.querySelector<HTMLElement>('[data-testid="cover-search-web"]')!;
    const scroller = web.parentElement!;
    const top = web.getBoundingClientRect().top - scroller.getBoundingClientRect().top;
    return (top + scroller.scrollTop) / scroller.clientHeight;
  });
  expect(screens).toBeLessThan(4);
  const more = page.getByRole('button', { name: 'Show more covers' });
  await more.focus();
  await page.keyboard.press('Enter');
  await expect(cards(page)).toHaveCount(50);
  await expect(cards(page).nth(10)).toBeFocused();
  await field(page).press('Enter');
  await expect(status(page)).toHaveText('Covers found: 50');
  await expect(cards(page)).toHaveCount(10);
});

test('a shop that answers late goes after the cards shown, which do not move', async ({ page }) => {
  const mock = await mockCoverSources(page);
  const release = mock.hold(/media-amazon/);
  await openForm(page);
  await openAndAgree(page);
  // The covers by words wait for the shops, but not for long.
  const first = apple(page, 1);
  await expect(first).toBeVisible();
  const places = () =>
    cards(page).evaluateAll((all) =>
      all.map((card) => {
        const box = card.getBoundingClientRect();
        return `${card.getAttribute('data-source')} ${Math.round(box.x)} ${Math.round(box.y)}`;
      }),
    );
  await expect(cards(page)).toHaveCount(9);
  const before = await places();
  release();
  await expect(cards(page)).toHaveCount(10);
  const after = await places();
  expect(after.slice(0, 9)).toEqual(before);
  expect(after[9]).toContain('amazon');
});

test("closing while a shop's picture is decoded, and a choice decoded after it closed", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await mockCoverSources(page);
  await openForm(page);
  await open(page);
  await holdDecoding(page);
  await page.getByRole('button', { name: AGREE, exact: true }).click();
  await expect.poll(() => decoding(page)).toBeGreaterThan(0);
  await page.getByTestId('cover-search-close').click();
  await expect(page.getByTestId('cover-search')).toHaveCount(0);
  await decode(page);
  await page.waitForTimeout(400);
  await expect(page.getByTestId('cover-add')).toBeVisible();
  await expect(page.getByTestId('cover-downloading')).toHaveCount(0);

  // Chosen, so the dialog is closed while the cover is decoded: it lands all the same.
  await openAndAgree(page);
  await expect(status(page)).toHaveText('Covers found: 10');
  await holdDecoding(page);
  await apple(page, 1).click();
  await expect(page.getByTestId('cover-search')).toHaveCount(0);
  await expect.poll(() => decoding(page)).toBeGreaterThan(0);
  await expect(page.getByTestId('cover-downloading')).toBeVisible();
  await decode(page);
  await expect(page.getByTestId('cover-image')).toBeVisible();
  await expect(page.getByTestId('cover-downloading')).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('Save while a pasted cover is prepared waits for it', async ({ page }) => {
  await fakeClipboard(page);
  await mockCoverSources(page);
  await openForm(page);
  await openAndAgree(page);
  await page.getByTestId('cover-search-paste').click();
  const apply = page.getByTestId('crop-apply');
  await expect(apply).toHaveAttribute('aria-disabled', 'false');
  await holdDecoding(page);
  await apply.click();
  await expect(page.getByTestId('crop-dialog')).toHaveCount(0);
  await expect.poll(() => decoding(page)).toBeGreaterThan(0);
  await page.getByTestId('save-button').click();
  await page.waitForTimeout(400);
  await expect(page).toHaveURL(/\/book\/new/);
  await decode(page);
  await expect(page).toHaveURL(/\/book\/\d+$/);
  expect(await page.evaluate(() => window.__bookshelf!.readCoverBase64(1))).not.toBeNull();
});

test('some sources failing are named; all failing give an error with Retry', async ({ page }) => {
  const mock = await mockCoverSources(page);
  mock.failing.add('itunes.apple.com');
  await openForm(page);
  await openAndAgree(page);
  await expect(page.getByTestId('cover-search-silent')).toHaveText('No answer from: Apple Books.');
  await expect(page.getByTestId('cover-search-error')).toHaveCount(0);
  await page.keyboard.press('Escape');

  for (const host of SOURCE_HOSTS) mock.failing.add(host);
  await openAndAgree(page);
  const error = page.getByTestId('cover-search-error');
  await expect(error).toBeVisible();
  await expect(error).toBeFocused();
  await expect(cards(page)).toHaveCount(0);
  await expect(page.getByTestId('cover-search-web')).toBeVisible();
  const before = mock.asked.length;
  await page.waitForTimeout(600);
  expect(mock.asked.length).toBe(before); // no repeats by itself
  mock.failing.clear();
  await error.getByRole('button', { name: 'Try again' }).click();
  await expect(cards(page).first()).toBeVisible();
  await expect(error).toHaveCount(0);
});

test('a pasted picture is cropped and asks nothing of anyone; a refusal says what to do', async ({
  page,
}) => {
  await fakeClipboard(page);
  const mock = await mockCoverSources(page);
  await openForm(page);
  await openAndAgree(page);
  await expect(status(page)).toHaveText('Covers found: 10');
  // The thumbnails in view have been asked for before the count is taken.
  await page.waitForLoadState('networkidle');

  await page.evaluate(() => ((window as { __refuse?: boolean }).__refuse = true));
  await page.getByTestId('cover-search-paste').click();
  await expect(page.getByTestId('cover-search-paste-problem')).toContainText(
    'The browser did not let Bookshelf see what you copied.',
  );
  await page.evaluate(() => ((window as { __refuse?: boolean }).__refuse = false));
  const before = mock.asked.length;
  await page.getByTestId('cover-search-paste').click();
  await expect(page.getByTestId('cover-search')).toHaveCount(0);
  const apply = page.getByTestId('crop-apply');
  await expect(apply).toHaveAttribute('aria-disabled', 'false');
  await apply.click();
  await expect(page.getByTestId('cover-image')).toBeVisible();
  expect(mock.asked.length).toBe(before);
});

test('a file dropped on the dialog is cropped, once', async ({ page }) => {
  await mockCoverSources(page);
  await openForm(page);
  await openAndAgree(page);
  await expect(cards(page).first()).toBeVisible();
  const transfer = await page.evaluateHandle(async () => {
    const canvas = new OffscreenCanvas(300, 450);
    canvas.getContext('2d')!.fillRect(0, 0, 100, 100);
    const data = new DataTransfer();
    data.items.add(new File([await canvas.convertToBlob()], 'cover.png', { type: 'image/png' }));
    return data;
  });
  await page.getByTestId('cover-search-web').dispatchEvent('drop', { dataTransfer: transfer });
  await expect(page.getByTestId('cover-search')).toHaveCount(0);
  await expect(page.getByTestId('crop-dialog')).toHaveCount(1);
});

test('offline: the dialog says so, paste still works, and it searches once back', async ({
  page,
  context,
}) => {
  await fakeClipboard(page);
  const mock = await mockCoverSources(page);
  await openForm(page);
  // The crop editor's code is loaded once: without a service worker it is not kept offline here.
  await chooseCover(page, { name: 'c.jpg', mimeType: 'image/jpeg', buffer: sampleCover(1) });
  await page.getByTestId('cover-remove').click();
  await open(page);
  await context.setOffline(true);
  await page.getByRole('button', { name: AGREE, exact: true }).click();
  await expect(page.getByTestId('cover-search-offline')).toBeVisible();
  await expect(page.getByTestId('cover-search-offline')).toBeFocused();
  expect(mock.asked).toEqual([]);

  await context.setOffline(false);
  await expect(cards(page).first()).toBeVisible();
  await expect(page.getByTestId('cover-search-offline')).toHaveCount(0);

  await context.setOffline(true);
  await expect(page.getByTestId('cover-search-offline')).toBeVisible();
  await page.getByTestId('cover-search-paste').click();
  await expect(page.getByTestId('crop-apply')).toHaveAttribute('aria-disabled', 'false');
  await page.getByTestId('crop-apply').click();
  await expect(page.getByTestId('cover-image')).toBeVisible();
});

test('"Search the web" opens the chosen engine in a new tab, with the words of the field', async ({
  page,
  context,
}) => {
  await mockCoverSources(page);
  let referer: string | undefined = 'not asked';
  await context.route('https://www.bing.com/**', async (route) => {
    referer = (await route.request().allHeaders())['referer'];
    await route.fulfill({ contentType: 'text/html', body: '<title>engine</title>' });
  });
  await openForm(page);
  await openAndAgree(page);
  // As a reader would: not before the window is drawn (WebKit then drops the text now and then).
  await expect(cards(page).first()).toBeVisible();
  await field(page).fill('Emma');
  await expect(field(page)).toHaveValue('Emma');
  await page.getByRole('combobox', { name: 'Search engine' }).selectOption('bing');
  const [tab] = await Promise.all([
    page.waitForEvent('popup'),
    page.getByTestId('cover-search-link').click(),
  ]);
  await expect(tab).toHaveURL('https://www.bing.com/images/search?q=Emma+book+cover');
  expect(await tab.evaluate(() => window.opener === null)).toBe(true);
  expect(referer).toBeUndefined();
  await tab.close();
  await expect(dialog(page)).toBeVisible();
});

test.describe('360 px', () => {
  test.use({ viewport: { width: 360, height: 740 } });

  for (const language of ['en-US', 'de-DE', 'ar-SA']) {
    test(`nothing is cut off or scrolls sideways, also with doubled text (${language})`, async ({
      page,
    }) => {
      await useLanguage(page, language);
      await fakeClipboard(page);
      const mock = await mockCoverSources(page);
      mock.failing.add('itunes.apple.com');
      await openForm(page);
      await page.getByTestId('cover-add').click();
      await page.getByTestId('cover-option-search').click();
      const notice = page.getByTestId('cover-search-notice');
      await expect(notice).toBeVisible();
      const larger = () => page.evaluate(() => (document.documentElement.style.fontSize = '32px'));
      // Every button is large enough to hit.
      const smallButtons = () =>
        dialog(page)
          .locator('button, a, select')
          .evaluateAll((all) =>
            all
              .map((el) => el.getBoundingClientRect())
              .filter((box) => box.width > 0 && (box.width < 44 || box.height < 44))
              .map((box) => `${box.width}x${box.height}`),
          );
      expect(await smallButtons()).toEqual([]);
      for (const step of [async () => {}, larger]) {
        await step();
        await noSidewaysScroll(page);
        expect(await layoutProblems(page)).toEqual([]);
      }
      await page.evaluate(() => (document.documentElement.style.fontSize = ''));
      // "Agree once" is the second of the three buttons, in every language.
      await notice.getByRole('button').nth(1).click();
      await expect(page.getByTestId('cover-search-silent')).toBeVisible();
      // The select itself is inside a field that is higher than it.
      expect((await smallButtons()).filter((size) => !/x(2|3)\d/.test(size))).toEqual([]);
      // A long title is cut to two lines on purpose. With Arabic's fallback font, Firefox takes
      // the tall letters of a field's label for a second line: their width is looked at below.
      const problems = async () =>
        (await layoutProblems(page)).filter(
          (p) =>
            !p.includes('Open Library') &&
            !(language === 'ar-SA' && p.startsWith('cut off: label')),
        );
      const cutLabels = () =>
        dialog(page)
          .locator('label')
          .evaluateAll((all) => all.filter((l) => l.scrollWidth > l.clientWidth).length);
      for (const step of [async () => {}, larger]) {
        await step();
        await noSidewaysScroll(page);
        expect(await problems()).toEqual([]);
        expect(await cutLabels()).toBe(0);
        // The list stands still: WebKit once moved it by a pixel in every frame.
        expect(await scrollPlaces(page)).toBe(1);
        await page.getByTestId('cover-search-web').scrollIntoViewIfNeeded();
        await noSidewaysScroll(page);
      }
      if (language === 'ar-SA') {
        await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
        const first = (await cards(page).nth(0).boundingBox())!;
        const second = (await cards(page).nth(1).boundingBox())!;
        expect(first.x).toBeGreaterThan(second.x);
      }
    });
  }
});
