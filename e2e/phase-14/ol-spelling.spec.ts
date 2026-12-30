// The search in Open Library with typing mistakes, the suggestions while typing and the "x"
// (plans/search-upgrade.md). Open Library, Apple and the data site are made up here.
import type { Catalogue } from '../../src/model/discover/catalogue';
import { expect, test, type Page } from '../fixtures';

const BOOKS: [title: string, author: number, readers: number][] = [
  ['Brave New World', 0, 90],
  ['Brave New World Revisited', 0, 40],
  ['The Lord of the Rings', 1, 95],
  ['The Hobbit', 1, 97],
  ['The Silmarillion', 1, 60],
  ['Unfinished Tales', 1, 50],
  ['The Children of Húrin', 1, 45],
  ['Roverandom', 1, 20],
  ['Un titolo molto lungo che non finisce mai e che non sta in nessuno schermo di telefono', 0, 5],
];
const each = <T>(value: (at: number) => T) => BOOKS.map((_, at) => value(at));
const CATALOGUE: Catalogue = {
  format: 1,
  made: '2026-12-25',
  authors: ['Aldous Huxley', 'J.R.R. Tolkien'],
  series: [],
  work: each((at) => 100 + at),
  title: each((at) => BOOKS[at]![0]),
  author: each((at) => BOOKS[at]![1]),
  year: each(() => 1932),
  pages: each(() => 300),
  cover: each(() => 0),
  genre: each(() => 0),
  readers: each((at) => BOOKS[at]![2]),
  like: each(() => []),
  weight: each(() => ''),
  inSeries: [],
  titles: { it: { '0': 'Il mondo nuovo' } },
  also: [],
};
const HEADERS = { 'access-control-allow-origin': '*', 'content-type': 'application/json' };

interface Asked {
  /** What Open Library was asked for, with the kind: "q=brave ne world". */
  searches: string[];
  apple: string[];
  data: number;
}
/** As the real one: every word literally; what it does not know gives other books. */
async function outside(page: Page, { data = true, wait = 0 } = {}): Promise<Asked> {
  const asked: Asked = { searches: [], apple: [], data: 0 };
  const known = [
    { title: 'Letters', author: 'J. Tolkein' },
    ...BOOKS.map(([title, who]) => ({ title, author: CATALOGUE.authors[who]! })),
    { title: 'Il pendolo di Foucault', author: 'Umberto Eco' },
  ];
  const context = page.context();
  await context.route(/openlibrary\.org/, (route) => {
    const url = new URL(route.request().url());
    if (url.pathname !== '/search.json') return route.abort();
    const kind = ['q', 'title', 'author'].find((name) => url.searchParams.has(name))!;
    const text = url.searchParams.get(kind)!;
    asked.searches.push(`${kind}=${text}`);
    const words = text.toLowerCase().split(' ');
    const found = known.filter(({ title, author }) => {
      const all = `${title} ${author}`.toLowerCase().split(' ');
      return words.every((word) => all.includes(word));
    });
    const shown = found.length > 0 ? found : text.includes('zzz') ? [] : [OTHER];
    return route.fulfill({
      headers: HEADERS,
      json: {
        numFound: shown.length,
        start: 0,
        docs: shown.map(({ title, author }, at) => ({
          key: `/works/OL${at + 1}W`,
          title,
          author_name: [author],
        })),
      },
    });
  });
  await context.route(/itunes\.apple\.com/, (route) => {
    asked.apple.push(new URL(route.request().url()).searchParams.get('term')!);
    const results = [{ trackName: 'Il pendolo di Foucault', artistName: 'Umberto Eco' }];
    return route.fulfill({ headers: HEADERS, json: { results } });
  });
  await context.route(/data\.bookshelf-1ep\.pages\.dev/, async (route) => {
    asked.data++;
    if (wait > 0) await new Promise((resolve) => setTimeout(resolve, wait));
    return data ? route.fulfill({ headers: HEADERS, json: CATALOGUE }) : route.abort();
  });
  return asked;
}
const OTHER = { title: 'The Conspirators Hierarchy', author: 'John Coleman' };

const field = (page: Page) => page.getByRole('combobox', { name: 'Search Open Library' });
const options = (page: Page) => page.getByRole('option');
const note = (page: Page) => page.getByTestId('ol-spelling');
const results = (page: Page) => page.getByTestId('ol-result');
const query = (page: Page, name: string) => new URL(page.url()).searchParams.get(name);

test.use({ serviceWorkers: 'block' });

for (const [name, viewport] of [
  ['phone', { width: 360, height: 740 }],
  ['desktop', { width: 1280, height: 800 }],
] as const)
  test.describe(name, () => {
    test.use({ viewport });

    test('"brave ne world" finds Brave New World, and what was typed can still be had', async ({
      page,
    }) => {
      const asked = await outside(page);
      await page.goto('/add/search');
      await field(page).fill('Brave ne world');
      await page.getByTestId('ol-search-button').click();
      await expect(note(page)).toContainText('Results for Brave New World');
      await expect(results(page).first()).toContainText('Brave New World');
      await expect(page.locator('[data-result-index="0"]')).toBeFocused();
      await expect(field(page)).toHaveValue('Brave ne world');
      expect(asked).toMatchObject({
        searches: ['q=Brave ne world', 'q=Brave New World'],
        apple: [],
      });
      expect(query(page, 'q')).toBe('Brave ne world');
      const width = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      expect(width).toBe(0);

      await page.reload();
      await expect(note(page)).toContainText('Results for Brave New World');
      await note(page).getByRole('button', { name: 'Search for Brave ne world instead' }).click();
      await expect(results(page)).toContainText(['The Conspirators Hierarchy']);
      await expect(note(page)).toHaveCount(0);
      await page.reload();
      await expect(results(page)).toContainText(['The Conspirators Hierarchy']);
      await expect(note(page)).toHaveCount(0);
    });

    test('suggestions while typing: a book, an author, with the finger or the mouse', async ({
      page,
    }) => {
      const asked = await outside(page);
      await page.goto('/add/search');
      await field(page).pressSequentially('brave ne');
      await expect(options(page)).toHaveText([/^Brave New WorldAldous/, /^Brave New World Rev/]);
      expect(asked.searches).toEqual([]);
      expect(asked.apple).toEqual([]);
      await options(page).first().click();
      await expect(options(page)).toHaveCount(0);
      await expect(field(page)).toHaveValue('Brave New World Aldous Huxley');
      await expect(results(page).first()).toContainText('Brave New World');
      expect(asked.searches).toEqual(['q=Brave New World Aldous Huxley']);

      await field(page).fill('tolkein');
      await expect(options(page).first()).toHaveText('J.R.R. TolkienAuthor');
      await expect(options(page).nth(1)).toHaveText('The HobbitJ.R.R. Tolkien');
      await options(page).first().click();
      await expect(page.getByRole('radio', { name: 'Author' })).toBeChecked();
      await expect.poll(() => asked.searches.at(-1)).toBe('author=J.R.R. Tolkien');
    });

    test('the x empties the field and leaves the results', async ({ page }) => {
      await outside(page);
      await page.goto('/add/search?q=hobbit');
      await expect(results(page).first()).toContainText('The Hobbit');
      const clear = page.getByRole('button', { name: 'Clear field' });
      await clear.click();
      await expect(field(page)).toHaveValue('');
      await expect(field(page)).toBeFocused();
      await expect(clear).toHaveCount(0);
      await expect(results(page).first()).toContainText('The Hobbit');
    });
  });

test('with the keyboard: arrows, Enter, Escape; without a choice Enter searches as typed', async ({
  page,
}) => {
  const asked = await outside(page);
  await page.goto('/add/search');
  await expect(field(page)).toBeFocused();
  await page.keyboard.type('tolkien');
  await expect(options(page)).toHaveCount(6);
  await expect(field(page)).toHaveAttribute('aria-expanded', 'true');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('ArrowDown');
  const chosen = page.getByRole('option', { selected: true });
  await expect(chosen).toHaveCount(1);
  expect(await field(page).getAttribute('aria-activedescendant')).toBe(
    await chosen.getAttribute('id'),
  );
  await page.keyboard.press('ArrowUp');
  await page.keyboard.press('ArrowUp');
  await expect(chosen).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(options(page)).toHaveCount(0);
  await expect(field(page)).toHaveValue('tolkien');
  await page.keyboard.press('Enter');
  await expect.poll(() => asked.searches).toEqual(['q=tolkien']);
  await expect(options(page)).toHaveCount(0);
});

test('one word is only offered; other scopes and an ISBN', async ({ page }) => {
  const asked = await outside(page);
  await page.goto('/add/search');
  await field(page).fill('tolkein');
  await page.getByTestId('ol-search-button').click();
  // Somebody else has made the same mistake.
  await expect(results(page)).toContainText(['Letters']);
  await note(page).getByRole('button', { name: 'Did you mean tolkien?' }).click();
  await expect(results(page).first()).toContainText('Tolkien');
  await expect(field(page)).toHaveValue('tolkien');
  expect(asked.apple).toEqual([]);

  await page.getByRole('radio', { name: 'Title' }).click();
  await field(page).fill('huxley');
  await page.waitForTimeout(300);
  await expect(options(page)).toHaveCount(0);
  await field(page).fill('hobit');
  await expect(options(page)).toHaveText([/^The Hobbit/]);
  await page.keyboard.press('Escape'); // It lies over the chips.
  await page.getByRole('radio', { name: 'ISBN' }).click();
  await field(page).fill('hobbit');
  await page.waitForTimeout(300);
  await expect(options(page)).toHaveCount(0);
});

test('Apple is asked for a book that is not on the list, and only after a search', async ({
  page,
}) => {
  const asked = await outside(page);
  await page.goto('/add/search?q=pendolo%20di%20foucalt');
  await expect(results(page)).toContainText(['The Conspirators Hierarchy']);
  await page.waitForTimeout(500);
  expect(asked.apple).toEqual([]);
  await field(page).fill('il pendolo di foucalt');
  await page.waitForTimeout(300);
  expect(asked.apple).toEqual([]);
  await page.keyboard.press('Enter');
  await note(page).getByRole('button', { name: 'Did you mean il pendolo di foucault?' }).click();
  await expect(results(page).first()).toContainText('Il pendolo di Foucault');
  expect(asked.apple).toEqual(['il pendolo di foucalt']);
});

test.describe('with a finger', () => {
  test.use({ hasTouch: true, viewport: { width: 360, height: 740 } });
  test('a tap on a suggestion searches for it', async ({ page }) => {
    const asked = await outside(page);
    await page.goto('/add/search');
    await field(page).tap();
    await field(page).pressSequentially('silmar');
    await options(page).first().tap();
    await expect(field(page)).toHaveValue('The Silmarillion J.R.R. Tolkien');
    await expect(results(page).first()).toContainText('The Silmarillion');
    expect(asked.searches).toEqual(['q=The Silmarillion J.R.R. Tolkien']);
  });
});

test('who writes the next search meanwhile keeps the focus', async ({ page }) => {
  await outside(page, { wait: 1000 });
  await page.goto('/add/search');
  await field(page).fill('brave ne world');
  await page.keyboard.press('Enter');
  await field(page).fill('hob');
  await expect(results(page).first()).toBeVisible();
  await page.waitForTimeout(300);
  await expect(field(page)).toBeFocused();
  await expect(field(page)).toHaveValue('hob');
});

test('when the better search fails, what was typed can still be had', async ({ page }) => {
  await outside(page);
  await page.context().route(/openlibrary\.org\/search\.json.*new/i, (route) => route.abort());
  await page.goto('/add/search');
  await field(page).fill('brave ne world');
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('ol-error')).toBeVisible({ timeout: 20_000 });
  await note(page).getByRole('button', { name: 'Search for brave ne world instead' }).click();
  await expect(results(page)).toContainText(['The Conspirators Hierarchy']);
});

test('without the list the search works as before; what is in quotes is meant', async ({
  page,
}) => {
  const asked = await outside(page, { data: false });
  await page.goto('/add/search');
  await field(page).fill('"brave ne world"');
  await page.keyboard.press('Enter');
  await expect(results(page)).toContainText(['The Conspirators Hierarchy']);
  await expect(note(page)).toHaveCount(0);
  expect(asked.apple).toEqual([]);
  await field(page).fill('hobbit');
  await page.keyboard.press('Enter');
  await expect(results(page).first()).toContainText('The Hobbit');
});

test('the list stays above the keyboard of a phone and can be scrolled', async ({ page }) => {
  await outside(page);
  // What is left of a small phone with its keyboard open.
  await page.setViewportSize({ width: 320, height: 340 });
  await page.goto('/add/search');
  await field(page).fill('tolkien');
  await expect(options(page)).toHaveCount(6);
  const list = page.getByRole('listbox');
  const box = (await list.boundingBox())!;
  expect(box.y + box.height).toBeLessThanOrEqual(340);
  await options(page).last().scrollIntoViewIfNeeded();
  await options(page).last().click();
  await expect(options(page)).toHaveCount(0);
  await expect(field(page)).not.toHaveValue('tolkien');
});
