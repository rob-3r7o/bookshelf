// P2-13 acceptance: every route loads directly and after a reload with real data behind it, and
// no screen scrolls sideways or pushes text past the screen at 360 px (and at 1440) with very
// long titles, authors, tags, publishers and notes. Synthetic data only.
import { expect, test, type Page } from '../fixtures';
import { mockOpenLibraryEditions } from '../helpers/ol-editions-mock';
import { restoreLibrary, type BookSpec } from '../helpers/library';

const LONG = 'Supercalifragilisticexpialidocious'.repeat(3);
const SENTENCE = 'an extraordinarily long title that keeps going and going and going on and on';

const BOOKS: BookSpec[] = [
  {
    id: 1,
    title: `${SENTENCE} ${LONG}`,
    subtitle: `A subtitle ${LONG} ${SENTENCE}`,
    author: `Author ${LONG}`,
    publisher: `Publisher ${LONG}`,
    description: `${SENTENCE} ${LONG} `.repeat(6),
    status: 0,
    finishYear: 2024,
    cover: 1,
    tags: [LONG, 'a rather long tag name with many words in it', 'short'],
    favourite: true,
    pages: 12345,
  },
  { id: 2, title: 'Plain', status: 1, tags: ['short'], publisher: 'Pub', author: 'Ann' },
  { id: 3, title: 'Later', status: 2 },
  { id: 4, title: 'Dropped', status: 3 },
  {
    id: 5,
    title: `Trashed ${LONG}`,
    author: `Gone ${LONG}`,
    status: 0,
    finishYear: 2020,
    deleted: true,
    tags: [LONG],
  },
];

async function overflow(page: Page) {
  return page.evaluate(() => {
    const doc = document.documentElement;
    const width = doc.clientWidth;
    // Text-bearing elements whose box leaves the screen (the tab strip scrolls on purpose).
    const offenders: string[] = [];
    for (const el of document.querySelectorAll<HTMLElement>(
      'main *, header *, nav *, [role=dialog] *, [role=menu] *',
    )) {
      if (el.closest('[role=tablist], .MuiTabs-scroller, svg, [aria-hidden=true]')) continue;
      if (
        !el.childNodes.length ||
        !Array.from(el.childNodes).some((n) => n.nodeType === 3 && n.textContent?.trim())
      )
        continue;
      if (getComputedStyle(el).visibility === 'hidden') continue;
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) continue;
      if (r.right <= width + 1 && r.left >= -1) continue;
      // Clipped on purpose (an ellipsis title): an ancestor that cuts it off inside the screen.
      let clipped = false;
      for (let a = el.parentElement; a; a = a.parentElement) {
        const cs = getComputedStyle(a);
        if (cs.overflowX !== 'visible' && a.getBoundingClientRect().right <= width + 1) {
          clipped = true;
          break;
        }
      }
      if (!clipped) offenders.push(`${el.tagName} "${el.textContent?.trim().slice(0, 40)}"`);
    }
    return { scroll: doc.scrollWidth - width, offenders: offenders.slice(0, 5) };
  });
}

async function expectContained(page: Page) {
  // Polled: panels and dialogs slide in, and their first frames are off the screen.
  await expect
    .poll(async () => {
      const result = await overflow(page);
      return result.scroll <= 0
        ? result.offenders
        : [`page scrolls sideways by ${result.scroll}px`];
    })
    .toEqual([]);
}

test.describe('direct links and reload with data', () => {
  // The editions route asks Open Library: mocked, and no service worker to carry it past the mock.
  test.use({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' });

  test.beforeEach(async ({ page }) => {
    await mockOpenLibraryEditions(page);
    await restoreLibrary(page, BOOKS);
    await expect(page.getByTestId('book-card').first()).toBeVisible();
  });

  const similar = (kind: string, value: string) => `/similar/${kind}/${encodeURIComponent(value)}`;
  const CASES: [string, (page: Page) => Promise<void>][] = [
    ['/', (p) => expect(p.getByRole('link', { name: BOOKS[0]!.title })).toBeVisible()],
    [
      '/?list=in-progress',
      (p) => expect(p.getByRole('link', { name: 'Plain', exact: true })).toBeVisible(),
    ],
    [
      '/?list=for-later',
      (p) => expect(p.getByRole('link', { name: 'Later', exact: true })).toBeVisible(),
    ],
    [
      '/?list=unfinished',
      (p) => expect(p.getByRole('link', { name: 'Dropped', exact: true })).toBeVisible(),
    ],
    ['/book/1', (p) => expect(p.getByText(`Author ${LONG}`).first()).toBeVisible()],
    ['/book/5', (p) => expect(p.getByText(`Gone ${LONG}`).first()).toBeVisible()],
    [
      '/book/2/edit',
      (p) => expect(p.getByRole('textbox', { name: 'Enter the title' })).toHaveValue('Plain'),
    ],
    [
      '/book/2/duplicate',
      (p) => expect(p.getByRole('textbox', { name: 'Enter the title' })).toHaveValue('Plain copy'),
    ],
    ['/book/new', (p) => expect(p.getByRole('textbox', { name: 'Enter the title' })).toBeFocused()],
    ['/trash', (p) => expect(p.getByRole('link', { name: `Trashed ${LONG}` })).toBeVisible()],
    ['/display', (p) => expect(p.getByRole('radio', { name: 'List', exact: true })).toBeChecked()],
    ['/search', (p) => expect(p.getByTestId('search-input')).toBeVisible()],
    ['/add/search', (p) => expect(p.getByTestId('ol-search-input')).toBeVisible()],
    [
      '/add/work/OL27482W/editions',
      (p) => expect(p.getByTestId('route-ol-editions')).toBeVisible(),
    ],
    [similar('tag', LONG), (p) => expect(p.getByTestId('route-param')).toHaveText(LONG)],
    [
      similar('tag', 'short'),
      (p) => expect(p.getByRole('link', { name: 'Plain', exact: true })).toBeVisible(),
    ],
    [
      similar('author', 'Ann'),
      (p) => expect(p.getByRole('link', { name: 'Plain', exact: true })).toBeVisible(),
    ],
    [
      similar('publisher', 'Pub'),
      (p) => expect(p.getByRole('link', { name: 'Plain', exact: true })).toBeVisible(),
    ],
    ['/statistics', (p) => expect(p.getByTestId('route-statistics')).toBeVisible()],
    ['/settings', (p) => expect(p.getByTestId('route-settings')).toBeVisible()],
    ['/does/not/exist', (p) => expect(p.getByTestId('route-not-found')).toBeVisible()],
  ];

  for (const [path, check] of CASES) {
    test(`${path.length > 60 ? path.slice(0, 60) + '…' : path}: shows its content directly and after a reload`, async ({
      page,
    }) => {
      await page.goto(path);
      await check(page);
      await page.reload();
      await check(page);
      expect(new URL(page.url()).pathname + new URL(page.url()).search).toBe(path);
    });
  }

  test('Back and Forward walk through the screens that were opened', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('link', { name: BOOKS[0]!.title }).click();
    await expect(page).toHaveURL(/\/book\/1$/);
    await page.getByTestId('book-menu-button').click();
    await page.getByRole('menuitem', { name: 'Edit book' }).click();
    await expect(page).toHaveURL(/\/book\/1\/edit$/);
    await page.goBack();
    await expect(page).toHaveURL(/\/book\/1$/);
    await page.goBack();
    await expect(page).toHaveURL(/\/$/);
    await expect(page.getByTestId('book-card').first()).toBeVisible();
    await page.goForward();
    await expect(page).toHaveURL(/\/book\/1$/);
  });
});

for (const vp of [
  { name: 'phone 360x740', width: 360, height: 740 },
  { name: 'phone 390x844', width: 390, height: 844 },
  { name: 'desktop 1440x900', width: 1440, height: 900 },
] as const) {
  test.describe(`long content: ${vp.name}`, () => {
    test.use({ viewport: { width: vp.width, height: vp.height }, serviceWorkers: 'block' });

    test.beforeEach(async ({ page }) => {
      await mockOpenLibraryEditions(page, { longTitles: true });
      await restoreLibrary(page, BOOKS);
      await expect(page.getByTestId('book-card').first()).toBeVisible();
    });

    for (const [path, ready] of [
      ['/', 'book-card'],
      ['/?list=in-progress', 'book-card'],
      ['/trash', 'book-card'],
      ['/book/1', 'book-screen'],
      ['/book/5', 'book-screen'],
      ['/book/1/edit', 'book-form'],
      ['/book/1/duplicate', 'book-form'],
      ['/book/new', 'book-form'],
      ['/display', 'route-display'],
      ['/add/search', 'route-ol-search'],
      ['/add/work/OL27482W/editions', 'ol-edition'],
      ['/statistics', 'route-statistics'],
      ['/settings', 'route-settings'],
      [`/similar/tag/${encodeURIComponent(LONG)}`, 'route-param'],
      [`/similar/author/${encodeURIComponent(`Author ${LONG}`)}`, 'book-card'],
      [`/similar/publisher/${encodeURIComponent(`Publisher ${LONG}`)}`, 'book-card'],
    ] as const) {
      test(`${path.length > 50 ? path.slice(0, 50) + '…' : path} stays inside the screen`, async ({
        page,
      }) => {
        await page.goto(path);
        await expect(page.getByTestId(ready).first()).toBeVisible();
        await page.waitForTimeout(300); // images, fonts, virtualized rows settle
        await expectContained(page);
      });
    }

    test('search results, the sort sheet, a bulk dialog and the book menu stay inside', async ({
      page,
    }) => {
      await page.goto('/search');
      await page.getByTestId('search-input').fill('Supercali');
      await expect(page.getByTestId('book-card').first()).toBeVisible();
      await expectContained(page);

      await page.goto('/');
      const phone = vp.width < 600;
      if (phone) {
        await page.getByRole('button', { name: 'More actions' }).click();
        await page.getByRole('menuitem', { name: 'Sort / filter' }).click();
      } else {
        await page.getByRole('button', { name: 'Sort / filter' }).click();
      }
      await expect(page.getByRole('dialog', { name: 'Sort / filter' })).toBeVisible();
      await expectContained(page);
      await page.keyboard.press('Escape');

      await page
        .locator('[data-book-link]')
        .first()
        .click({ modifiers: ['Control'] });
      await expect(page.getByTestId('selection-count')).toBeVisible();
      await expectContained(page);
      if (phone) {
        await page.getByTestId('bulk-speed-dial').getByRole('button', { name: 'Selected' }).click();
        await page.getByRole('menuitem', { name: 'Change books author' }).click();
      } else {
        await page.getByRole('button', { name: 'Change books author' }).click();
      }
      await page.getByRole('textbox', { name: 'Enter the author' }).fill(LONG + LONG);
      await expectContained(page);
      await page.keyboard.press('Escape');

      await page.goto('/book/1');
      await page.getByTestId('book-menu-button').click();
      await expect(page.getByRole('menu')).toBeVisible();
      await expectContained(page);
    });
  });
}
