// P10-4 (plans/phase-10.md, contract 8): "Discover" in the three navigations, the choice of the page
// the app opens with, and the shortcut of the installed app. Synthetic data only.
import { paths } from '../../src/ui/app-shell/routes';
import { expect, test, type Page } from '../fixtures';
import { fontIsThere, useFont, WIDE_FONT } from '../helpers/font';
import { useLanguage } from '../helpers/language';
import { restoreLibrary } from '../helpers/library';

// Nothing of a test goes out: not the data of Discover, not covers or descriptions. (A service worker
// could carry a request past the route.)
test.use({ serviceWorkers: 'block' });
test.beforeEach(({ context }) =>
  context.route(/pages\.dev|openlibrary\.org|apple\.com|mzstatic\.com/, (route) => route.abort()),
);

const PREFS = 'bookshelf:pref:v1:Discover';
const BOOKS = [
  { id: 1, title: 'The Lantern Keeper', status: 0, finishYear: 2025 },
  { id: 2, title: 'Tides', status: 2 },
];

/** As after choosing Discover under "Open the app with"; a later choice stays. */
const startWithDiscover = (page: Page) =>
  page.context().addInitScript((key) => {
    try {
      if (localStorage.getItem(key) === null) {
        localStorage.setItem(key, JSON.stringify({ startPage: true, country: null, hidden: [] }));
      }
    } catch {
      // Pages without storage, e.g. about:blank.
    }
  }, PREFS);

/** Notes whether the books were ever drawn, or their section marked as the current one. */
const watchBooks = (page: Page) =>
  page.addInitScript(() => {
    const seen = new Set<string>();
    Object.assign(window, { __seen: seen });
    new MutationObserver(() => {
      if (document.querySelector('[data-testid="book-count"]')) seen.add('books drawn');
      if (document.querySelector('nav a[href="/"][aria-current="page"]')) seen.add('books marked');
    }).observe(document, { childList: true, subtree: true, attributes: true });
  });
const seen = (page: Page) =>
  page.evaluate(() => [...(window as unknown as { __seen: Set<string> }).__seen]);

const nav = (page: Page) => page.getByRole('navigation', { name: 'Main navigation' });
const navLink = (page: Page, name: string) => nav(page).getByRole('link', { name, exact: true });
const path = (page: Page) => new URL(page.url()).pathname + new URL(page.url()).search;
const onDiscover = async (page: Page) => {
  await expect(page).toHaveURL(/\/discover$/);
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
};
const onBooks = async (page: Page) => {
  await expect(page.getByTestId('book-count')).toBeVisible();
  expect(path(page)).toBe('/');
};
const focusOnNothing = (page: Page) =>
  page.evaluate(() => document.activeElement === document.body);

const LAYOUTS = [
  { name: 'phone', width: 390, height: 844, testId: 'nav-bottom' },
  { name: 'tablet', width: 800, height: 900, testId: 'nav-rail' },
  { name: 'desktop', width: 1440, height: 900, testId: 'nav-drawer' },
] as const;

for (const layout of LAYOUTS) {
  test.describe(layout.name, () => {
    test.use({ viewport: { width: layout.width, height: layout.height } });

    test('Discover stands between Books and Statistics and leads there by keyboard', async ({
      page,
    }) => {
      await page.goto('/');
      await onBooks(page);
      await expect(page.getByTestId(layout.testId)).toBeVisible();
      const rest = layout.name === 'phone' ? [] : ['Trash', 'Settings'];
      await expect(nav(page).getByRole('link')).toHaveText([
        'Books',
        'Discover',
        'Statistics',
        ...rest,
      ]);

      await navLink(page, 'Discover').focus();
      await page.keyboard.press('Enter');
      await onDiscover(page);
      await expect(navLink(page, 'Discover')).toHaveAttribute('aria-current', 'page');
      // The navigation stays, so the focus does too.
      await expect(navLink(page, 'Discover')).toBeFocused();

      // Back goes to Books.
      await page.goBack();
      await onBooks(page);
      await expect(navLink(page, 'Books')).toHaveAttribute('aria-current', 'page');
    });

    test('a page under Discover belongs to it', async ({ page }) => {
      await page.goto(paths.discoverAbout);
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      if (layout.name === 'phone') await expect(page.getByTestId('nav-bottom')).toHaveCount(0);
      else await expect(navLink(page, 'Discover')).toHaveAttribute('aria-current', 'page');
    });
  });
}

test.describe('the desktop menu with large text', () => {
  test.use({ viewport: { width: 1280, height: 720 } });

  // In one of the app's own wide fonts, so that the names are as long on every machine.
  for (const tag of ['de-DE', 'el', 'ru-RU']) {
    test(`${tag}: whole names, on a second line where one is too short`, async ({ page }) => {
      await useLanguage(page, tag);
      await useFont(page, WIDE_FONT);
      await page.goto(paths.discover);
      const names = page.getByTestId('nav-drawer').locator('.MuiListItemText-primary');
      await expect(names).toHaveCount(5);
      await fontIsThere(page, WIDE_FONT);
      const lines = () =>
        names.evaluateAll((all) =>
          all.map((name) =>
            Math.round(
              name.getBoundingClientRect().height / parseFloat(getComputedStyle(name).lineHeight),
            ),
          ),
        );
      // At the usual size nothing is different: one line each.
      await expect.poll(lines).toEqual([1, 1, 1, 1, 1]);
      await page.evaluate(() => (document.documentElement.style.fontSize = '32px'));
      await expect.poll(async () => Math.max(...(await lines()))).toBeGreaterThan(1);
      expect(
        await names.evaluateAll((all) =>
          all.filter((name) => name.scrollWidth > name.clientWidth).map((name) => name.textContent),
        ),
      ).toEqual([]);
    });
  }
});

/** The labels of the bottom bar, as they are drawn, from left to right. */
const bottomLabels = (page: Page) =>
  page.getByTestId('nav-bottom').evaluate((bar) =>
    [...bar.querySelectorAll('a')]
      .map((link) => {
        const range = document.createRange();
        range.selectNodeContents(link.querySelector('.MuiBottomNavigationAction-label')!);
        const box = range.getBoundingClientRect();
        return { href: link.getAttribute('href'), left: box.left, right: box.right, box };
      })
      .sort((a, b) => a.left - b.left)
      .map(({ href, left, right, box }) => ({ href, left, right, bottom: box.bottom })),
  );

/** The words of the bottom bar that are broken in the middle, or not all on the screen. */
const cutWords = (page: Page) =>
  page.getByTestId('nav-bottom').evaluate((bar) =>
    [...bar.querySelectorAll('.MuiBottomNavigationAction-label')].flatMap((label) => {
      const range = document.createRange();
      return [...label.textContent.matchAll(/\S+/g)].flatMap(({ 0: word, index }) => {
        range.setStart(label.firstChild!, index);
        range.setEnd(label.firstChild!, index + word.length);
        const lines = new Set([...range.getClientRects()].map((r) => Math.round(r.top))).size;
        const { left, right, bottom } = range.getBoundingClientRect();
        return lines === 1 && left >= 0 && right <= innerWidth && bottom <= innerHeight
          ? []
          : [word];
      });
    }),
  );

test.describe('the bottom bar at 320 px with large text', () => {
  test.use({ viewport: { width: 320, height: 640 } });

  // The five languages of Bookshelf's own texts, and Vietnamese, whose names take the most lines.
  for (const tag of ['en-US', 'it-IT', 'de-DE', 'fr-FR', 'es-ES', 'vi-VN']) {
    test(`${tag}, OpenDyslexic at 200% and 150%: whole words, all on the screen`, async ({
      page,
    }) => {
      await useLanguage(page, tag);
      await useFont(page, 'OpenDyslexic');
      await page.goto(paths.discover);
      await expect(page.locator('html')).toHaveAttribute('lang', tag);
      await expect(page.getByTestId('nav-bottom').locator('a')).toHaveCount(3);
      await fontIsThere(page, 'OpenDyslexic');
      await page.addStyleTag({ content: '* { transition: none !important; }' });
      for (const size of ['32px', '24px']) {
        await page.evaluate((s) => (document.documentElement.style.fontSize = s), size);
        await expect.poll(() => cutWords(page)).toEqual([]);
      }
    });
  }

  // Long words (de, el, ru), right to left (ar, he), and wide fonts.
  for (const [tag, font] of [
    ['de-DE', null],
    ['el', null],
    ['ru-RU', null],
    ['ar-SA', null],
    ['he', null],
    ['de-DE', WIDE_FONT],
    ['fr-FR', WIDE_FONT],
    ['de-DE', 'OpenDyslexic'],
    ['el', 'OpenDyslexic'],
  ] as const) {
    test(`${tag}, ${font ?? 'system font'}: three whole labels side by side`, async ({ page }) => {
      await useLanguage(page, tag);
      await useFont(page, font);
      await page.goto(paths.discover);
      await expect(page.locator('html')).toHaveAttribute('lang', tag);
      await expect(page.getByTestId('nav-bottom').locator('a')).toHaveCount(3);
      await fontIsThere(page, font);
      // MUI eases the size of the labels: measured while it does, they would still be small.
      await page.addStyleTag({ content: '* { transition: none !important; }' });
      await page.evaluate(() => (document.documentElement.style.fontSize = '32px'));
      const smallest = () =>
        page
          .getByTestId('nav-bottom')
          .evaluate((bar) =>
            Math.min(
              ...[...bar.querySelectorAll('.MuiBottomNavigationAction-label')].map((label) =>
                parseFloat(getComputedStyle(label).fontSize),
              ),
            ),
          );
      // Larger than at the usual size (12 and 14 px), though not twice: three words share 320 px.
      // OpenDyslexic is far wider than the other fonts, and its letters stop at 15.4 px.
      await expect.poll(smallest).toBeGreaterThan(font === 'OpenDyslexic' ? 14 : 16);

      await expect
        .poll(async () => {
          const labels = await bottomLabels(page);
          return labels.every(
            ({ left, right, bottom }, i) =>
              left >= 0 &&
              right <= 320 &&
              bottom <= 640 &&
              (i === 0 || left >= labels[i - 1]!.right),
          )
            ? []
            : labels;
        })
        .toEqual([]);
      // Right to left, the books are on the right.
      const order = (await bottomLabels(page)).map(({ href }) => href);
      const leftToRight = ['/', '/discover', '/statistics'];
      expect(order).toEqual(['ar-SA', 'he'].includes(tag) ? leftToRight.reverse() : leftToRight);
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
        ),
      ).toBeLessThanOrEqual(0);
    });
  }
});

test.describe('the page the app opens with', () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test('is Books unless Discover was chosen', async ({ page }) => {
    await page.goto('/');
    await onBooks(page);
  });

  test('is Discover: at once, with no books first and nothing to go back to', async ({ page }) => {
    await startWithDiscover(page);
    await watchBooks(page);
    // A page of the site that is not the app, to have something before it.
    await page.goto('/icon.svg');
    await page.goto('/');
    await onDiscover(page);
    await expect(navLink(page, 'Discover')).toHaveAttribute('aria-current', 'page');
    expect(await seen(page)).toEqual([]);
    // As on any page that is opened directly, the focus is left where the browser puts it.
    expect(await focusOnNothing(page)).toBe(true);
    await page.goBack();
    await expect(page).toHaveURL(/\/icon\.svg$/);
  });

  test('is Discover with books in the library, and in a new tab again', async ({
    page,
    context,
  }) => {
    await startWithDiscover(page);
    await restoreLibrary(page, BOOKS);
    await page.close();
    for (let tab = 0; tab < 2; tab++) {
      const next = await context.newPage();
      await watchBooks(next);
      await next.goto('/');
      await onDiscover(next);
      expect(await seen(next)).toEqual([]);
      await next.close();
    }
  });

  test('leaves Books alone once the app is open: a tap, Back and a reload', async ({ page }) => {
    await startWithDiscover(page);
    await page.goto('/');
    await onDiscover(page);
    await page.reload();
    await onDiscover(page);

    await navLink(page, 'Books').click();
    await onBooks(page);
    await navLink(page, 'Statistics').click();
    await expect(page).toHaveURL(/\/statistics$/);
    // Discover is the page the app opened with: Back from any other goes there.
    await page.goBack();
    await onDiscover(page);

    await navLink(page, 'Books').click();
    await onBooks(page);
    await page.reload();
    await onBooks(page);
    await navLink(page, 'Discover').click();
    await onDiscover(page);
    await navLink(page, 'Books').click();
    await onBooks(page);
    await page.goBack();
    await onDiscover(page);
  });

  test('is not asked again in the same tab', async ({ page }) => {
    await startWithDiscover(page);
    await page.goto('/');
    await onDiscover(page);
    await page.goto('/');
    await onBooks(page);
  });

  for (const address of [paths.statistics, paths.bookNew, paths.settings, paths.discoverAbout]) {
    test(`${address}: a deep link stays, and / is Books after it`, async ({ page }) => {
      await startWithDiscover(page);
      await page.goto(address);
      await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible();
      expect(new URL(page.url()).pathname).toBe(address);
      await page.goto('/');
      await onBooks(page);
    });
  }

  test('a list asked for by its address stays', async ({ page }) => {
    await startWithDiscover(page);
    await page.goto('/?list=for-later');
    await expect(page.getByRole('tab', { name: /For later/ })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    expect(path(page)).toBe('/?list=for-later');
  });

  test('works where session storage is blocked', async ({ page }) => {
    await startWithDiscover(page);
    await page.addInitScript(() => {
      Object.defineProperty(window, 'sessionStorage', {
        configurable: true,
        get() {
          throw new DOMException('The operation is insecure.', 'SecurityError');
        },
      });
    });
    await page.goto('/');
    await onDiscover(page);
    await navLink(page, 'Books').click();
    await onBooks(page);
    // A reload is still not an opening.
    await page.reload();
    await onBooks(page);
    await navLink(page, 'Statistics').click();
    await expect(page.getByTestId('route-statistics')).toBeVisible();
  });

  test('is chosen in Settings, by keyboard', async ({ page, context }) => {
    await page.goto(paths.settings);
    const tile = page.getByRole('button', { name: /Open the app with/ });
    await expect(tile).toContainText('Books');
    await tile.focus();
    await page.keyboard.press('Enter');
    const dialog = page.getByRole('dialog', { name: 'Open the app with' });
    await expect(dialog.getByRole('button', { name: 'Books' })).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(dialog.getByRole('button', { name: 'Discover' })).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(dialog).toHaveCount(0);
    await expect(tile).toBeFocused();
    await expect(tile).toContainText('Discover');
    await page.reload();
    await expect(tile).toContainText('Discover');
    await page.close();

    const next = await context.newPage();
    await next.goto('/');
    await onDiscover(next);
    await next.goto(paths.settings);
    await next.getByRole('button', { name: /Open the app with/ }).click();
    await next
      .getByRole('dialog', { name: 'Open the app with' })
      .getByRole('button', { name: 'Books' })
      .click();
    await expect(next.getByRole('button', { name: /Open the app with/ })).toContainText('Books');
    await next.close();

    const last = await context.newPage();
    await last.goto('/');
    await onBooks(last);
  });
});

test.describe('the welcome screen comes first', () => {
  test.use({ viewport: { width: 390, height: 844 }, showWelcome: true });

  test('an empty library sees it, and Discover from the next opening', async ({
    page,
    context,
  }) => {
    await startWithDiscover(page);
    await page.goto('/');
    const welcome = page.getByTestId('route-welcome');
    await expect(welcome).toBeVisible();
    expect(path(page)).toBe('/');
    await welcome.getByRole('button', { name: 'Go to the app' }).click();
    await onBooks(page);
    await page.close();

    const next = await context.newPage();
    await next.goto('/');
    await onDiscover(next);
  });
});

test('the installed app can open at Discover: a shortcut, and its start address is /', async ({
  request,
}) => {
  const manifest = (await (await request.get('/manifest.webmanifest')).json()) as {
    start_url: string;
    shortcuts: { name: string; url: string }[];
  };
  expect(manifest.start_url).toBe('/');
  expect(manifest.shortcuts.map(({ name, url }) => [name, url])).toContainEqual([
    'Discover',
    paths.discover,
  ]);
});
