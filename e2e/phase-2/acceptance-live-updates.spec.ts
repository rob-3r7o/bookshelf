// P2-13 acceptance: contract 3 loads and events seen through the UI. A write that happens behind
// the screen's back (SQL plus the library event the Repository would emit) reaches every open
// screen without a reload, an unrelated event leaves a screen alone, and a draft is never
// overwritten by an event. The last describe holds database reads back (the page's own DbClient,
// wrapped from the test: no hook in the app) to interleave an older load with a newer event and
// load, and checks that the older one never wins. Synthetic data only.
import { expect, test, type Page } from '../fixtures';
import { restoreLibrary, type BookSpec } from '../helpers/library';

const VIEWPORTS = [
  { name: 'phone 390x844', width: 390, height: 844 },
  { name: 'desktop 1440x900', width: 1440, height: 900 },
] as const;

const BOOKS: BookSpec[] = [
  { id: 1, title: 'Alpha', status: 0, finishYear: 2024 },
  { id: 2, title: 'Beta', status: 0, finishYear: 2023 },
  { id: 3, title: 'Gamma', status: 1 },
];

/** An outside write: the SQL, then the event the Repository emits after a commit. */
async function outsideWrite(page: Page, sql: string, ids?: number[]) {
  await page.evaluate(
    async ([statement, touched]) => {
      const hooks = window.__bookshelf!;
      await hooks.db.exec(statement);
      hooks.library.events.emit({
        kind: 'books',
        ...(touched ? { ids: touched } : {}),
      });
    },
    [sql, ids ?? null] as const,
  );
}

/** Wraps `db.select` of the page: reads whose SQL contains `match` are held while `holding`. */
async function installReadGate(page: Page, match: string) {
  await page.evaluate((needle) => {
    const db = window.__bookshelf!.db as unknown as {
      select(sql: string, bind?: unknown): Promise<unknown>;
    };
    const original = db.select.bind(db);
    const gate = {
      holding: false,
      held: [] as Array<() => void>,
      reads: [] as string[],
    };
    (window as unknown as { __gate: typeof gate }).__gate = gate;
    db.select = (sql, bind) => {
      gate.reads.push(sql);
      const result = original(sql, bind);
      if (!gate.holding || !sql.includes(needle)) return result;
      // The read has been made (it saw the data of this moment); only its delivery waits.
      return result.then((rows) => new Promise((resolve) => gate.held.push(() => resolve(rows))));
    };
  }, match);
}
const hold = (page: Page, on: boolean) =>
  page.evaluate(
    (value) => ((window as unknown as { __gate: { holding: boolean } }).__gate.holding = value),
    on,
  );
const heldCount = (page: Page) =>
  page.evaluate(() => (window as unknown as { __gate: { held: unknown[] } }).__gate.held.length);
/** Delivers the held reads from index `from` on (the others stay held), then lets the page settle. */
async function release(page: Page, from: number) {
  await page.evaluate(async (start) => {
    const gate = (window as unknown as { __gate: { held: Array<(() => void) | null> } }).__gate;
    for (let i = start; i < gate.held.length; i++) {
      gate.held[i]?.();
      gate.held[i] = null;
    }
    await new Promise((r) => setTimeout(r, 300));
  }, from);
}
const readsSince = (page: Page, needle: string, from: number) =>
  page.evaluate(
    ([text, start]) =>
      (window as unknown as { __gate: { reads: string[] } }).__gate.reads
        .slice(start)
        .filter((sql) => sql.includes(text)).length,
    [needle, from] as const,
  );
const readCount = (page: Page) =>
  page.evaluate(() => (window as unknown as { __gate: { reads: string[] } }).__gate.reads.length);
/** An event with no write behind it: the screen reloads and reads the data as it is. */
const emitOnly = (page: Page, ids: number[]) =>
  page.evaluate(
    (touched) => window.__bookshelf!.library.events.emit({ kind: 'books', ids: touched }),
    ids,
  );

const titles = (page: Page) => page.locator('[data-testid=book-card] h2').allTextContents();

for (const vp of VIEWPORTS) {
  test.describe(vp.name, () => {
    test.use({ viewport: { width: vp.width, height: vp.height } });

    test.beforeEach(async ({ page }) => {
      await restoreLibrary(page, BOOKS);
      await expect(page.getByTestId('book-card').first()).toBeVisible();
    });

    test('the list follows an outside edit, a soft delete and a restore', async ({ page }) => {
      await expect.poll(() => titles(page)).toEqual(['Alpha', 'Beta']);
      await outsideWrite(page, "UPDATE booksTable SET title = 'Alpha 2' WHERE id = 1", [1]);
      await expect.poll(() => titles(page)).toEqual(['Alpha 2', 'Beta']);
      await outsideWrite(page, 'UPDATE booksTable SET deleted = 1 WHERE id = 2', [2]);
      await expect.poll(() => titles(page)).toEqual(['Alpha 2']);
      await page.goto('/trash');
      await expect(page.getByRole('link', { name: 'Beta', exact: true })).toBeVisible();
      await outsideWrite(page, 'UPDATE booksTable SET deleted = 0 WHERE id = 2', [2]);
      await expect(page.getByRole('link', { name: 'Beta', exact: true })).toHaveCount(0);
      await expect(page.getByTestId('route-trash')).toBeVisible();
    });

    test('selected books that disappear leave the selection', async ({ page }) => {
      await page
        .locator('[data-book-link]')
        .nth(0)
        .click({ modifiers: ['Control'] });
      await page
        .locator('[data-book-link]')
        .nth(1)
        .click({ modifiers: ['Control'] });
      await expect(page.getByTestId('selection-count')).toHaveText('2 selected');
      await outsideWrite(page, 'DELETE FROM booksTable WHERE id = 2', [2]);
      await expect(page.getByTestId('selection-count')).toHaveText('1 selected');
      await outsideWrite(page, 'DELETE FROM booksTable WHERE id = 1', [1]);
      await expect(page.getByTestId('selection-count')).toHaveCount(0);
    });

    test('the book screen shows an outside change, ignores an unrelated event, shows a delete', async ({
      page,
    }) => {
      await page.goto('/book/1');
      const heading = page.getByRole('heading', { level: 1 });
      await expect(page.getByText('Alpha').first()).toBeVisible();
      await outsideWrite(page, "UPDATE booksTable SET title = 'Alpha renamed' WHERE id = 1", [1]);
      await expect(page.getByText('Alpha renamed').first()).toBeVisible();
      // An event about another book: nothing flickers into a loading or error state.
      await outsideWrite(page, "UPDATE booksTable SET title = 'Beta 2' WHERE id = 2", [2]);
      await expect(page.getByText('Alpha renamed').first()).toBeVisible();
      await expect(page.getByTestId('book-not-found')).toHaveCount(0);
      await expect(heading).toBeVisible();
      // Soft deleted elsewhere: the menu now offers Restore.
      await outsideWrite(page, 'UPDATE booksTable SET deleted = 1 WHERE id = 1', [1]);
      await page.getByTestId('book-menu-button').click();
      await expect(page.getByRole('menuitem', { name: 'Restore book' })).toBeVisible();
      await page.keyboard.press('Escape');
      // Gone for good: the not-found state.
      await outsideWrite(page, 'DELETE FROM booksTable WHERE id = 1', [1]);
      await expect(page.getByTestId('book-not-found')).toBeVisible();
    });

    test('a global event (like a restore) refreshes every screen', async ({ page }) => {
      await page.goto('/book/2');
      await expect(page.getByText('Beta').first()).toBeVisible();
      await outsideWrite(page, "UPDATE booksTable SET title = 'Beta global' WHERE id = 2");
      await expect(page.getByText('Beta global').first()).toBeVisible();
      await page.goto('/?list=read');
      await expect.poll(() => titles(page)).toContain('Beta global');
    });

    test('events never overwrite a draft; the save then reports the conflict', async ({ page }) => {
      await page.goto('/book/1/edit');
      const title = page.getByRole('textbox', { name: 'Enter the title' });
      await expect(title).toHaveValue('Alpha');
      await title.fill('My draft');
      await outsideWrite(page, "UPDATE booksTable SET notes = 'moved' WHERE id = 1", [1]);
      await outsideWrite(page, "UPDATE booksTable SET notes = 'moved again' WHERE id = 1");
      await expect(title).toHaveValue('My draft');
      await page.getByTestId('save-button').click();
      const dialog = page.getByRole('dialog', { name: 'This book was changed meanwhile' });
      await expect(dialog).toBeVisible();
      await dialog.getByRole('button', { name: 'Reload book' }).click();
      await expect(title).toHaveValue('Alpha');
      await expect(page.getByRole('textbox', { name: 'Notes' })).toHaveValue('moved again');
    });

    test('an unrelated event does not conflict the save of an untouched book', async ({ page }) => {
      await page.goto('/book/1/edit');
      const title = page.getByRole('textbox', { name: 'Enter the title' });
      await title.fill('Alpha saved');
      await outsideWrite(page, "UPDATE booksTable SET notes = 'other book' WHERE id = 3", [3]);
      await page.getByTestId('save-button').click();
      await expect(page).toHaveURL(/\/book\/1$/);
      await expect(page.getByText('Alpha saved').first()).toBeVisible();
    });
  });
}

// Contract 3 with a real interleaving: an older load is in flight (its read is made, its result
// not delivered) while a newer event arrives and its load completes. The older result, delivered
// last, must not replace the newer one.
test.describe('an older load never wins (contract 3)', () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test.beforeEach(async ({ page }) => {
    await restoreLibrary(page, BOOKS);
    await expect(page.getByTestId('book-card').first()).toBeVisible();
  });

  const settleFor = (page: Page, ms: number) => page.waitForTimeout(ms);

  test('list: the older load is delivered after the newer one finished', async ({ page }) => {
    await installReadGate(page, 'booksTable');
    await hold(page, true);
    await emitOnly(page, [1]); // load A reads 'Alpha' and waits
    await expect.poll(() => heldCount(page)).toBeGreaterThan(0);
    await hold(page, false);
    await outsideWrite(page, "UPDATE booksTable SET title = 'Alpha 2' WHERE id = 1", [1]);
    await expect.poll(() => titles(page)).toEqual(['Alpha 2', 'Beta']); // load B
    await release(page, 0); // A arrives last, with the old title
    await settleFor(page, 200);
    await expect.poll(() => titles(page)).toEqual(['Alpha 2', 'Beta']);
  });

  test('list: both loads in flight, the newer one delivered first', async ({ page }) => {
    await installReadGate(page, 'booksTable');
    await hold(page, true);
    await emitOnly(page, [1]);
    await expect.poll(() => heldCount(page)).toBeGreaterThan(0);
    const aReads = await heldCount(page);
    await outsideWrite(page, "UPDATE booksTable SET title = 'Alpha 2' WHERE id = 1", [1]);
    await expect.poll(() => heldCount(page)).toBeGreaterThan(aReads);
    await release(page, aReads); // B first
    await expect.poll(() => titles(page)).toEqual(['Alpha 2', 'Beta']);
    await hold(page, false);
    await release(page, 0); // then A
    await settleFor(page, 200);
    await expect.poll(() => titles(page)).toEqual(['Alpha 2', 'Beta']);
  });

  test('trash: the older load is delivered after the newer one finished', async ({ page }) => {
    await page.goto('/trash');
    await expect(page.getByTestId('route-trash')).toBeVisible();
    await installReadGate(page, 'deleted = 1');
    await hold(page, true);
    await emitOnly(page, [2]); // A reads an empty trash and waits
    await expect.poll(() => heldCount(page)).toBeGreaterThan(0);
    await hold(page, false);
    await outsideWrite(page, 'UPDATE booksTable SET deleted = 1 WHERE id = 2', [2]);
    await expect(page.getByRole('link', { name: 'Beta', exact: true })).toBeVisible();
    await release(page, 0);
    await settleFor(page, 200);
    await expect(page.getByRole('link', { name: 'Beta', exact: true })).toBeVisible();
  });

  test('book: an event for this book while a load is in flight, older delivered last', async ({
    page,
  }) => {
    await page.goto('/book/1');
    await expect(page.getByText('Alpha').first()).toBeVisible();
    await installReadGate(page, 'web_book_rev');
    await hold(page, true);
    await emitOnly(page, [1]); // load A reads 'Alpha' and waits
    await expect.poll(() => heldCount(page)).toBeGreaterThan(0);
    await hold(page, false);
    await outsideWrite(page, "UPDATE booksTable SET title = 'Alpha renamed' WHERE id = 1", [1]);
    await expect(page.getByText('Alpha renamed').first()).toBeVisible(); // load B
    await release(page, 0);
    await settleFor(page, 200);
    await expect(page.getByText('Alpha renamed').first()).toBeVisible();
    await expect(page.getByText('Alpha', { exact: true })).toHaveCount(0);
  });

  test('book: both loads in flight, the newer one delivered first', async ({ page }) => {
    await page.goto('/book/1');
    await expect(page.getByText('Alpha').first()).toBeVisible();
    await installReadGate(page, 'web_book_rev');
    await hold(page, true);
    await emitOnly(page, [1]);
    await expect.poll(() => heldCount(page)).toBeGreaterThan(0);
    const aReads = await heldCount(page);
    await outsideWrite(page, "UPDATE booksTable SET title = 'Alpha renamed' WHERE id = 1", [1]);
    await expect.poll(() => heldCount(page)).toBeGreaterThan(aReads);
    await release(page, aReads);
    await expect(page.getByText('Alpha renamed').first()).toBeVisible();
    await hold(page, false);
    await release(page, 0);
    await settleFor(page, 200);
    await expect(page.getByText('Alpha renamed').first()).toBeVisible();
    await expect(page.getByText('Alpha', { exact: true })).toHaveCount(0);
  });

  test('book: an event for another book starts no load and does not disturb the one in flight', async ({
    page,
  }) => {
    await page.goto('/book/1');
    await expect(page.getByText('Alpha').first()).toBeVisible();
    await installReadGate(page, 'web_book_rev');
    await hold(page, true);
    await emitOnly(page, [1]); // load A reads 'Alpha' and waits
    await expect.poll(() => heldCount(page)).toBeGreaterThan(0);
    await hold(page, false);
    const reads = await readCount(page);
    await outsideWrite(page, "UPDATE booksTable SET title = 'Beta 2' WHERE id = 2", [2]);
    await settleFor(page, 300);
    expect(await readsSince(page, 'web_book_rev', reads)).toBe(0); // no reload for the other book
    await release(page, 0); // A is the latest request for this book: it applies
    await settleFor(page, 200);
    await expect(page.getByText('Alpha').first()).toBeVisible();
    await expect(page.getByTestId('book-not-found')).toHaveCount(0);
    // And a later event for this book still works.
    await outsideWrite(page, "UPDATE booksTable SET title = 'Alpha 3' WHERE id = 1", [1]);
    await expect(page.getByText('Alpha 3').first()).toBeVisible();
  });
});
