// P2-6 acceptance: the home lists at phone, large-phone and desktop sizes (synthetic data only):
// display types, no horizontal scroll with long titles and tags, keyboard-only navigation and
// selection, pointer selection, and a 3,000-book library that scrolls and renders.
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { strToU8, zipSync } from 'fflate';
import { expect, test, type Page } from '../fixtures';
import { restoreLibrary } from '../helpers/library';

const VIEWPORTS = [
  { name: 'phone 360x740', width: 360, height: 740 },
  { name: 'phone 390x844', width: 390, height: 844 },
  { name: 'desktop 1440x900', width: 1440, height: 900 },
] as const;

const LONG_WORD = 'Supercalifragilisticexpialidocious'.repeat(3);
const COVER = readFileSync(join('tests', 'fixtures', 'perf', 'cover-1.jpg'));

interface SmallBook {
  id: number;
  title: string;
  status: number;
  tags: string | null;
  cover: boolean;
}

function smallLibrary(): SmallBook[] {
  return Array.from({ length: 12 }, (_, i) => {
    const id = i + 1;
    return {
      id,
      title:
        id === 3
          ? `An extraordinarily long title that keeps going and going ${LONG_WORD}`
          : `Book ${String(id).padStart(2, '0')}`,
      status: id <= 8 ? 0 : 1,
      tags:
        id === 3
          ? `${LONG_WORD}|||||a rather long tag name with many words in it|||||short`
          : id % 2 === 0
            ? 'fiction|||||Café'
            : null,
      cover: id % 3 === 0 || id === 1,
    };
  });
}

function backupOf(books: SmallBook[]): Buffer {
  const json = (b: SmallBook) => ({
    id: b.id,
    title: b.title,
    subtitle: b.id === 3 ? `A subtitle ${LONG_WORD}` : null,
    author: b.id === 3 ? `Author ${LONG_WORD}` : `Author ${b.id}`,
    description: null,
    status: b.status,
    rating: b.status === 0 ? 35 : null,
    favourite: b.id % 4 === 0 ? 1 : 0,
    deleted: 0,
    pages: 100 + b.id,
    publisher: b.id === 3 ? `Publisher ${LONG_WORD}` : null,
    publication_year: 1990 + b.id,
    isbn: null,
    olid: null,
    tags: b.tags,
    my_review: null,
    notes: null,
    blur_hash: null,
    has_cover: b.cover ? 1 : 0,
    book_type: 'paperback',
    readings: b.status === 0 ? '2026-01-01T00:00:00.000|2026-01-09T00:00:00.000|' : '',
    date_added: '2026-01-01T00:00:00',
    date_modified: '2026-01-01T00:00:00',
  });
  const files: Record<string, Uint8Array> = {
    'books.backup': strToU8(books.map((b) => JSON.stringify(json(b))).join('@@@@@')),
    'challenges.backup': strToU8(JSON.stringify({ year: 2026, books: 3, pages: null })),
    'info.txt': strToU8('App version: test\nBackup version: 5'),
  };
  for (const b of books) if (b.cover) files[`${b.id}.jpg`] = COVER;
  return Buffer.from(zipSync(files));
}

async function restore(page: Page, name: string, bytes: Buffer) {
  await page.goto('/');
  await page.waitForFunction(() => window.__bookshelf !== undefined);
  await page.evaluate(([n, b64]) => window.__bookshelf!.restoreFileBase64(n, b64), [
    name,
    bytes.toString('base64'),
  ] as const);
}

type DisplayName = 'list' | 'list_compact' | 'grid' | 'grid_detailed';
const DISPLAY_LABELS: Record<DisplayName, string> = {
  list: 'List',
  list_compact: 'Compact list',
  grid: 'Grid',
  grid_detailed: 'Detailed grid',
};
/** Chooses the display on the Display screen (tags on lists switched on), then returns home. */
async function setDisplay(page: Page, type: DisplayName) {
  await page.goto('/display');
  await page.getByRole('radio', { name: DISPLAY_LABELS[type], exact: true }).check();
  const tags = page.getByRole('switch', { name: 'Show tags' });
  if ((await tags.count()) > 0) await tags.check();
  await page.getByRole('button', { name: 'Back' }).click();
  await expect(page).toHaveURL(/\/$/);
}

async function expectNoHorizontalScroll(page: Page) {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
}

const cards = (page: Page) => page.getByTestId('book-card');
const links = (page: Page) => page.locator('[data-book-link]');
const focusedBookId = (page: Page) =>
  page.evaluate(() => document.activeElement?.getAttribute('data-book-link') ?? null);

async function tabTo(page: Page, isTarget: (el: Element) => boolean, max = 40) {
  for (let i = 0; i < max; i++) {
    await page.keyboard.press('Tab');
    if (await page.evaluate(`(${isTarget.toString()})(document.activeElement)`)) return;
  }
  throw new Error('Tab never reached the target');
}
const isBookLink = (el: Element) => el.hasAttribute('data-book-link');

for (const vp of VIEWPORTS) {
  test.describe(vp.name, () => {
    test.use({ viewport: { width: vp.width, height: vp.height } });

    test.beforeEach(async ({ page }) => {
      await restore(page, 'small.backup', backupOf(smallLibrary()));
      await expect(cards(page).first()).toBeVisible();
    });

    for (const type of ['list', 'list_compact', 'grid', 'grid_detailed'] as const) {
      test(`${type}: renders the read list without horizontal scroll`, async ({ page }) => {
        await setDisplay(page, type);
        await expect(cards(page).first()).toBeVisible();
        await expect(cards(page)).toHaveCount(8); // the eight finished books, all rendered
        await expect(page.getByTestId('number-of-books')).toHaveText('8');
        await expectNoHorizontalScroll(page);
        // A cover arrives from the cover cache for books that have one.
        const img = page.getByTestId('book-cover').locator('img').first();
        await expect(img).toBeVisible();
        await expect
          .poll(() => img.evaluate((el: HTMLImageElement) => el.naturalWidth))
          .toBeGreaterThan(0);
        // The other list shows the in-progress books.
        await page.getByRole('tab', { name: 'In progress' }).click();
        await expect(cards(page)).toHaveCount(4);
        await expectNoHorizontalScroll(page);
      });
    }

    test('long titles, authors and tags do not overflow the cards', async ({ page }) => {
      await setDisplay(page, 'list');
      await expectNoHorizontalScroll(page);
      const widest = await page.evaluate(() => {
        const vw = document.documentElement.clientWidth;
        return Math.max(
          ...[...document.querySelectorAll('[data-testid=book-card]')].map(
            (c) => c.getBoundingClientRect().right - vw,
          ),
        );
      });
      expect(widest).toBeLessThanOrEqual(0);
    });

    test('keyboard only: move through the list, select, select all, clear, open', async ({
      page,
    }) => {
      await tabTo(page, isBookLink);
      const first = await focusedBookId(page);
      await page.keyboard.press('ArrowDown');
      const second = await focusedBookId(page);
      expect(second).not.toBe(first);
      await page.keyboard.press('Space');
      await expect(page.getByTestId('selection-count')).toHaveText('1 selected');
      await page.keyboard.press('ArrowDown');
      await page.keyboard.press('Space');
      await expect(page.getByTestId('selection-count')).toHaveText('2 selected');
      await page.keyboard.press('Space');
      await expect(page.getByTestId('selection-count')).toHaveText('1 selected');

      await page.keyboard.press('Control+a');
      await expect(page.getByTestId('selection-count')).toHaveText('8 selected');
      await page.keyboard.press('Escape');
      await expect(page.getByTestId('selection-count')).toHaveCount(0);

      // End and Home may scroll first (the target card can be virtualized away), so focus lands a
      // moment later.
      await page.keyboard.press('End');
      await expect.poll(() => focusedBookId(page)).not.toBe(first);
      await page.keyboard.press('Home');
      await expect.poll(() => focusedBookId(page)).toBe(first);

      await page.keyboard.press('Enter');
      await expect(page).toHaveURL(new RegExp(`/book/${first}$`));
      // The in-app Back control returns to the list.
      await page.goBack();
      await expect(page).toHaveURL(/\/$/);
      await expect(cards(page).first()).toBeVisible();
    });

    test('keyboard: Enter right after Esc opens the book (the marker pop must not undo it)', async ({
      page,
    }) => {
      await tabTo(page, isBookLink);
      const first = await focusedBookId(page);
      await page.keyboard.press('Space');
      await expect(page.getByTestId('selection-count')).toHaveText('1 selected');
      // No waiting for the history marker in between: Esc, then Enter in the same breath.
      await page.keyboard.press('Escape');
      await page.keyboard.press('Enter');
      await expect(page).toHaveURL(new RegExp(`/book/${first}$`));
      await page.waitForTimeout(300); // a late history pop would move us away again
      await expect(page).toHaveURL(new RegExp(`/book/${first}$`));
      await page.goBack();
      await expect(page).toHaveURL(/\/$/);
      await expect(page.getByTestId('selection-count')).toHaveCount(0);
      // No marker entry was left between the list and the book: Forward reaches the book and
      // stays there, and Back lands on the list again.
      await page.goForward();
      await expect(page).toHaveURL(new RegExp(`/book/${first}$`));
      await page.waitForTimeout(300);
      await expect(page).toHaveURL(new RegExp(`/book/${first}$`));
      await page.goBack();
      await expect(page).toHaveURL(/\/$/);
      await page.waitForTimeout(300);
      await expect(page).toHaveURL(/\/$/);
    });

    test('opening a book in the same task as clearing the selection is not undone by the marker pop', async ({
      page,
    }) => {
      await openAfterStatistics(page);
      await links(page)
        .nth(0)
        .click({ modifiers: ['Control'] });
      await page.waitForFunction(
        () =>
          (history.state as { usr?: { bookshelfSelection?: boolean } } | null)?.usr
            ?.bookshelfSelection === true,
      );
      const id = await links(page).nth(0).getAttribute('data-book-link');
      await page.evaluate(async () => {
        document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
        // Let React render the cleared selection (the marker pop starts then), but not the browser
        // finish the pop, and open the book at once.
        await new Promise((r) => setTimeout(r, 0));
        document.querySelector<HTMLElement>('[data-book-link]')!.click();
      });
      await expect(page).toHaveURL(new RegExp(`/book/${id}$`));
      await page.waitForTimeout(300);
      await expect(page).toHaveURL(new RegExp(`/book/${id}$`));
      await page.goBack();
      await expect(page).toHaveURL(/\/$/);
      await page.goBack();
      await expect(page).toHaveURL(/\/statistics$/);
    });

    test('keyboard: Tab leaves the list after one stop', async ({ page }) => {
      await tabTo(page, isBookLink);
      await page.keyboard.press('Tab');
      expect(await focusedBookId(page)).toBeNull();
    });

    test('pointer: Ctrl+click toggles, Shift+click selects a range, plain click opens', async ({
      page,
    }) => {
      // Cards open on click, so check selection first.
      await links(page)
        .nth(1)
        .click({ modifiers: ['Control'] });
      await expect(page.getByTestId('selection-count')).toHaveText('1 selected');
      await links(page)
        .nth(4)
        .click({ modifiers: ['Shift'] });
      await expect(page.getByTestId('selection-count')).toHaveText('4 selected');
      await links(page).nth(2).click(); // selection mode: toggles
      await expect(page.getByTestId('selection-count')).toHaveText('3 selected');
      await page.getByRole('button', { name: 'Clear selection' }).click();
      await expect(page.getByTestId('selection-count')).toHaveCount(0);
      await links(page).nth(0).click();
      await expect(page).toHaveURL(/\/book\/\d+$/);
    });

    test('the selection survives a tab change and the bar counts hidden books', async ({
      page,
    }) => {
      await links(page)
        .nth(0)
        .click({ modifiers: ['Control'] });
      await page.getByRole('tab', { name: 'In progress' }).click();
      await expect(page.getByTestId('selection-count')).toHaveText('1 selected (1 not visible)');
    });

    test('browser Back clears the selection first and stays on the page; Back again leaves', async ({
      page,
    }) => {
      await openAfterStatistics(page);
      await expect(page).toHaveURL(/\/$/);
      await links(page)
        .nth(0)
        .click({ modifiers: ['Control'] });
      await expect(page.getByTestId('selection-count')).toHaveText('1 selected');
      await page.waitForFunction(
        () =>
          (history.state as { usr?: { bookshelfSelection?: boolean } } | null)?.usr
            ?.bookshelfSelection === true,
      );
      await page.goBack();
      await expect(page.getByTestId('selection-count')).toHaveCount(0);
      await expect(page).toHaveURL(/\/$/);
      await expect(cards(page).first()).toBeVisible();
      await page.goBack();
      await expect(page).toHaveURL(/\/statistics$/);
    });

    test('clearing the selection with Esc or X leaves no extra history entry', async ({ page }) => {
      await openAfterStatistics(page);
      await links(page)
        .nth(0)
        .click({ modifiers: ['Control'] });
      await page.keyboard.press('Escape');
      await expect(page.getByTestId('selection-count')).toHaveCount(0);
      await links(page)
        .nth(1)
        .click({ modifiers: ['Control'] });
      await page.waitForFunction(
        () =>
          (history.state as { usr?: { bookshelfSelection?: boolean } } | null)?.usr
            ?.bookshelfSelection === true,
      );
      await page.getByRole('button', { name: 'Clear selection' }).click();
      await expect(page.getByTestId('selection-count')).toHaveCount(0);
      await page.waitForFunction(
        () =>
          (history.state as { usr?: { bookshelfSelection?: boolean } } | null)?.usr
            ?.bookshelfSelection !== true,
      );
      await expect(page).toHaveURL(/\/$/);
      await page.goBack(); // straight to the previous page
      await expect(page).toHaveURL(/\/statistics$/);
    });

    test('leaving the books section clears the selection', async ({ page }) => {
      await links(page)
        .nth(0)
        .click({ modifiers: ['Control'] });
      await page.goto('/statistics');
      await page.goto('/');
      await expect(page.getByTestId('selection-count')).toHaveCount(0);
    });

    const markerOnEntry = (page: Page) =>
      page.evaluate(
        () =>
          (history.state as { usr?: { bookshelfSelection?: boolean } } | null)?.usr
            ?.bookshelfSelection === true,
      );

    /** Opens Books after Statistics (so Back has somewhere to go) and selects the first book. */
    async function selectFromStatistics(page: Page) {
      await openAfterStatistics(page);
      await expect(page).toHaveURL(/\/$/);
      await links(page)
        .nth(0)
        .click({ modifiers: ['Control'] });
      await expect(page.getByTestId('selection-count')).toHaveText('1 selected');
      await page.waitForFunction(
        () =>
          (history.state as { usr?: { bookshelfSelection?: boolean } } | null)?.usr
            ?.bookshelfSelection === true,
      );
    }

    test('a tab change while selecting: Back clears the selection and stays on the new list', async ({
      page,
    }) => {
      await selectFromStatistics(page);
      await page.getByRole('tab', { name: 'In progress' }).click();
      await expect(page.getByRole('tab', { name: 'In progress' })).toHaveAttribute(
        'aria-selected',
        'true',
      );
      // The tab can show as selected before the router commits the new address.
      await expect(page).toHaveURL(/list=/);
      const url = page.url();
      await page.waitForFunction(
        () =>
          (history.state as { usr?: { bookshelfSelection?: boolean } } | null)?.usr
            ?.bookshelfSelection === true,
      );
      await page.goBack();
      await expect(page.getByTestId('selection-count')).toHaveCount(0);
      expect(page.url()).toBe(url);
      await expect(page.getByRole('tab', { name: 'In progress' })).toHaveAttribute(
        'aria-selected',
        'true',
      );
      await page.goBack(); // straight to the page before Books
      await expect(page).toHaveURL(/\/statistics$/);
    });

    test('a tab change while selecting: Esc leaves no extra history entry either', async ({
      page,
    }) => {
      await selectFromStatistics(page);
      await page.getByRole('tab', { name: 'In progress' }).click();
      await page.keyboard.press('Escape');
      await expect(page.getByTestId('selection-count')).toHaveCount(0);
      await page.waitForFunction(
        () =>
          (history.state as { usr?: { bookshelfSelection?: boolean } } | null)?.usr
            ?.bookshelfSelection !== true,
      );
      await page.goBack();
      await expect(page).toHaveURL(/\/statistics$/);
    });

    test('leaving Books by an in-app link while selecting leaves no marker behind', async ({
      page,
    }) => {
      await selectFromStatistics(page);
      await page.getByRole('link', { name: 'Statistics' }).click();
      await expect(page).toHaveURL(/\/statistics$/);
      await page.goBack();
      await expect(page).toHaveURL(/\/$/);
      await expect(page.getByTestId('selection-count')).toHaveCount(0);
      expect(await markerOnEntry(page)).toBe(false);
      await page.goBack(); // one press reaches the page before Books
      await expect(page).toHaveURL(/\/statistics$/);
    });

    test('reloading while selecting drops the marker entry', async ({ page }) => {
      await selectFromStatistics(page);
      await page.reload();
      await expect(cards(page).first()).toBeVisible();
      await expect(page.getByTestId('selection-count')).toHaveCount(0);
      await page.waitForFunction(
        () =>
          (history.state as { usr?: { bookshelfSelection?: boolean } } | null)?.usr
            ?.bookshelfSelection !== true,
      );
      await page.goBack(); // one press, not two
      await expect(page).toHaveURL(/\/statistics$/);
    });
  });
}

/** Books by its address, so that the page before is one of the browser's: a link would replace it. */
async function openAfterStatistics(page: Page) {
  await page.goto('/statistics');
  await expect(page.getByTestId('route-statistics')).toBeVisible();
  await page.goto('/');
  await expect(cards(page).first()).toBeVisible();
}

test.describe('3,000-book library', () => {
  test.use({ viewport: { width: 390, height: 844 } });
  test.setTimeout(120_000);

  test('restores, renders only a window of cards and scrolls', async ({ page }, testInfo) => {
    const dir = mkdtempSync(join(tmpdir(), 'bookshelf-e2e-'));
    const file = join(dir, 'synthetic-3000.backup');
    execFileSync(process.execPath, ['scripts/make-synthetic-library.mjs', '3000', file], {
      stdio: 'ignore',
    });
    const t0 = Date.now();
    await restore(page, 'synthetic-3000.backup', readFileSync(file));
    await expect(page.getByTestId('book-count')).toContainText('2870 books', { timeout: 60_000 });
    const restoreMs = Date.now() - t0;

    // Cold start: reload, time to the first card.
    const t1 = Date.now();
    await page.reload();
    await expect(cards(page).first()).toBeVisible({ timeout: 30_000 });
    const firstPaintMs = Date.now() - t1;

    const total = Number(await page.getByTestId('number-of-books').textContent());
    expect(total).toBeGreaterThan(1000);
    expect(await cards(page).count()).toBeLessThan(40);
    await expectNoHorizontalScroll(page);

    // Scroll to the bottom in steps while sampling frame times.
    const frames = await page.evaluate(async () => {
      const deltas: number[] = [];
      let last = performance.now();
      let running = true;
      const tick = (now: number) => {
        deltas.push(now - last);
        last = now;
        if (running) requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
      const step = 1500;
      for (let y = 0; y < document.documentElement.scrollHeight; y += step) {
        window.scrollTo(0, y);
        await new Promise((r) => setTimeout(r, 16));
        if (y > 60_000) break;
      }
      running = false;
      return deltas.slice(1);
    });
    const sorted = [...frames].sort((a, b) => a - b);
    const median = sorted[Math.floor(sorted.length / 2)] ?? 0;
    const p95 = sorted[Math.floor(sorted.length * 0.95)] ?? 0;
    await expect(cards(page).first()).toBeVisible();
    expect(await cards(page).count()).toBeLessThan(40);

    // Jump to the end: the last book renders.
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    await expect.poll(() => cards(page).count()).toBeGreaterThan(0);
    await expect(cards(page).last()).toBeVisible();
    await expectNoHorizontalScroll(page);

    const note =
      `restore+first list ${restoreMs} ms, reload to first card ${firstPaintMs} ms, ` +
      `${frames.length} frames while scrolling: median ${median.toFixed(1)} ms, p95 ${p95.toFixed(1)} ms, ` +
      `${total} books in the list`;
    testInfo.annotations.push({ type: 'timings', description: note });
    // Recorded, not a gate.
    console.log(`[3000-book timings] ${note}`);
  });

  test('keyboard: End jumps to the last card of a long list and Ctrl+A selects all of it', async ({
    page,
  }) => {
    const dir = mkdtempSync(join(tmpdir(), 'bookshelf-e2e-'));
    const file = join(dir, 'synthetic-3000.backup');
    execFileSync(process.execPath, ['scripts/make-synthetic-library.mjs', '3000', file], {
      stdio: 'ignore',
    });
    await restore(page, 'synthetic-3000.backup', readFileSync(file));
    await expect(cards(page).first()).toBeVisible({ timeout: 60_000 });
    const total = Number(await page.getByTestId('number-of-books').textContent());
    await tabTo(page, isBookLink);
    await page.keyboard.press('End');
    await expect.poll(() => focusedBookId(page)).not.toBeNull();
    const lastCard = page.locator('[data-book-link]:focus');
    await expect(lastCard).toBeFocused();
    await page.keyboard.press('Control+a');
    await expect(page.getByTestId('selection-count')).toHaveText(`${total} selected`);
  });
  test('wheel-scrolling past the focused card keeps keyboard focus on it', async ({ page }) => {
    const dir = mkdtempSync(join(tmpdir(), 'bookshelf-e2e-'));
    const file = join(dir, 'synthetic-3000.backup');
    execFileSync(process.execPath, ['scripts/make-synthetic-library.mjs', '3000', file], {
      stdio: 'ignore',
    });
    await restore(page, 'synthetic-3000.backup', readFileSync(file));
    await expect(cards(page).first()).toBeVisible({ timeout: 60_000 });
    await tabTo(page, isBookLink);
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('ArrowDown');
    const before = await focusedBookId(page);
    expect(before).not.toBeNull();
    const focused = page.locator(`[data-book-link="${before}"]`);
    await expect(focused).toBeFocused();
    // Far past it, with the mouse wheel: the card is out of view (and would be unmounted).
    await page.mouse.move(200, 400);
    for (let i = 0; i < 12; i++) await page.mouse.wheel(0, 3000);
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(20_000);
    // Until it stands still: a turn that came after the arrow key would scroll the next card away.
    await expect
      .poll(() =>
        page.evaluate(async () => {
          const at = window.scrollY;
          await new Promise((resolve) => setTimeout(resolve, 300));
          return window.scrollY - at;
        }),
      )
      .toBe(0);
    await expect(focused).toBeFocused();
    expect(await focusedBookId(page)).toBe(before);
    // Arrow keys still work from there: focus moves to a different card and the view follows.
    await page.keyboard.press('ArrowDown');
    await expect.poll(() => focusedBookId(page)).not.toBe(before);
    await expect.poll(() => focusedBookId(page)).not.toBeNull();
    await expect(page.locator('[data-book-link]:focus')).toBeInViewport();
    await page.keyboard.press('Home');
    await expect(page.locator('[data-book-link]:focus')).toBeInViewport();
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBeLessThan(500);
  });
});

test('Enter right after End opens the last book, and Back returns to it', async ({ page }) => {
  await restoreLibrary(
    page,
    Array.from({ length: 200 }, (_, i) => ({
      id: i + 1,
      title: `Book ${i + 1}`,
      status: 0,
      finishYear: 2025,
    })),
  );
  await page.goto('/');
  const links = page.getByTestId('book-collection').locator('[data-book-link]');
  await links.first().focus();
  const first = await links.first().getAttribute('data-book-link');
  // Both keys in one go: the last card is not in the page when End is pressed.
  await page.evaluate(() => {
    const press = (key: string) =>
      document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
    press('End');
    (document.activeElement as HTMLElement).click(); // what Enter does on a link
  });
  await expect(page).toHaveURL(/\/book\/\d+$/);
  const opened = new URL(page.url()).pathname.split('/').pop()!;
  expect(opened).not.toBe(first);
  await page.goBack();
  await expect(page.locator(`[data-book-link="${opened}"]`)).toBeFocused();
  await expect(page.locator(`[data-book-link="${opened}"]`)).toBeInViewport();
});
