// Performance procedure of plans/phase-2.md contract 9 (P2-13). Opt-in, like the @live tests:
//
//   PLAYWRIGHT_PERF=1 E2E_PORT=4180 npx playwright test e2e/perf --project=chromium
//
// Library: scripts/make-synthetic-library.mjs 3000 --real-covers --status=0 --no-deleted (3,000
// books, all of them on the one default list, with 2,064 representative 1024 px JPEG covers from
// tests/fixtures/perf, ~230 MB), restored once; the measurements are then taken
// three times each and reported as medians (and every run):
//   - cold start: reload of a loaded page. "Database open" is the moment the dev hooks appear
//     (they are installed right after the database is open); "first list paint" is the second
//     animation frame after the first book card is in the DOM.
//   - scroll frame times while scrolling the whole list (list cards) and the whole grid, from
//     requestAnimationFrame deltas, plus long frames (> 50 ms). The scroll must really traverse the
//     list: the displayed count is read from the app (Ctrl+A), the ids of the cards rendered along
//     the way must cover (nearly) all of it and a card must be rendered at the very end;
//   - DOM nodes, JS heap (after a forced GC) and the cover object URLs alive (count and bytes)
//     after the scroll;
//   - latency of a search and of a sort change.
// Chromium only (CDP for heap/DOM counts). Not a gate: the numbers are written to the console
// and to perf-3000.json in the test output folder for plans/phase-2-results.md.
import { execFileSync } from 'node:child_process';
import { createReadStream, mkdirSync, mkdtempSync, statSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { cpus } from 'node:os';
import type { BrowserContext } from '@playwright/test';
import { dismissWelcome, expect, test, type Page } from '../fixtures';

const RUNS = 3;
test.use({ viewport: { width: 390, height: 844 } });
test.describe.configure({ mode: 'serial' });
test.setTimeout(1_200_000);

interface ColdStart {
  navToDbOpenMs: number;
  dbOpenToFirstPaintMs: number;
  navToFirstPaintMs: number;
}
interface Scroll {
  frames: number;
  medianMs: number;
  p95Ms: number;
  p99Ms: number;
  maxMs: number;
  longFrames: number;
  longTasks: number;
  longestTaskMs: number;
  seconds: number;
  /** Distinct book ids rendered at some frame of the scroll. */
  idsSeen: number;
  /** A card ends within a screen of the end of the page when the scroll is done. */
  cardAtEnd: boolean;
}
interface Memory {
  domNodes: number;
  cardsInDom: number;
  jsHeapMB: number;
  liveCoverUrls: number;
  liveCoverMB: number;
}

const median = (xs: number[]) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)] ?? 0;
const round = (n: number, d = 1) => Math.round(n * 10 ** d) / 10 ** d;

/** Counts the object URLs created for covers and still alive (bytes included). */
const OBJECT_URL_TRACKER = () => {
  const live = new Map<string, number>();
  const w = window as unknown as { __live: Map<string, number> };
  w.__live = live;
  const create = URL.createObjectURL.bind(URL);
  const revoke = URL.revokeObjectURL.bind(URL);
  URL.createObjectURL = (obj: Blob | MediaSource) => {
    const url = create(obj);
    live.set(url, obj instanceof Blob ? obj.size : 0);
    return url;
  };
  URL.revokeObjectURL = (url: string) => {
    live.delete(url);
    revoke(url);
  };
};

/** Records when the dev hooks appear and when the first card has been painted. */
const COLD_START_PROBE = () => {
  const w = window as unknown as {
    __probe: { dbOpen?: number; firstPaint?: number };
    __bookshelf?: unknown;
  };
  w.__probe = {};
  let hooks: unknown;
  Object.defineProperty(window, '__bookshelf', {
    configurable: true,
    get: () => hooks,
    set: (value) => {
      hooks = value;
      w.__probe.dbOpen ??= performance.now();
    },
  });
  new MutationObserver((_, observer) => {
    if (!document.querySelector('[data-testid=book-card]')) return;
    observer.disconnect();
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        w.__probe.firstPaint = performance.now();
      }),
    );
  }).observe(document, { childList: true, subtree: true });
};

async function scrollWhole(page: Page): Promise<Scroll> {
  return page.evaluate(async () => {
    await new Promise((r) => setTimeout(r, 300));
    const deltas: number[] = [];
    let last = performance.now();
    let running = true;
    const tick = (now: number) => {
      deltas.push(now - last);
      last = now;
      if (running) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
    const longTasks: number[] = [];
    const observer = new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) longTasks.push(entry.duration);
    });
    observer.observe({ type: 'longtask', buffered: false });
    const started = performance.now();
    const seen = new Set<string>();
    const collect = () => {
      for (const card of document.querySelectorAll('[data-testid=book-card]'))
        seen.add(card.getAttribute('data-book-id') ?? '');
    };
    const height = () => document.documentElement.scrollHeight - window.innerHeight;
    // About one screen per step, one step per frame: a fast fling through the entire list.
    const step = Math.round(window.innerHeight * 0.9);
    for (let y = 0; y < height(); y += step) {
      window.scrollTo(0, y);
      await new Promise((r) => requestAnimationFrame(() => r(null)));
      collect();
    }
    window.scrollTo(0, height());
    await new Promise((r) => setTimeout(r, 300));
    collect();
    const cards = [...document.querySelectorAll('[data-testid=book-card]')];
    const bottoms = cards.map((c) => c.getBoundingClientRect().bottom + window.scrollY);
    const cardAtEnd = Math.max(...bottoms) >= document.documentElement.scrollHeight - 200;
    running = false;
    observer.disconnect();
    const frames = deltas.slice(1).sort((a, b) => a - b);
    const at = (q: number) =>
      frames[Math.min(frames.length - 1, Math.floor(frames.length * q))] ?? 0;
    return {
      frames: frames.length,
      medianMs: at(0.5),
      p95Ms: at(0.95),
      p99Ms: at(0.99),
      maxMs: frames[frames.length - 1] ?? 0,
      longFrames: frames.filter((f) => f > 50).length,
      longTasks: longTasks.length,
      longestTaskMs: Math.max(0, ...longTasks),
      seconds: (performance.now() - started) / 1000,
      idsSeen: seen.size,
      cardAtEnd,
    };
  });
}

async function memory(page: Page): Promise<Memory> {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Performance.enable');
  await cdp.send('HeapProfiler.collectGarbage');
  const { metrics } = await cdp.send('Performance.getMetrics');
  await cdp.detach();
  const m = Object.fromEntries(metrics.map((x) => [x.name, x.value]));
  const dom = await page.evaluate(() => {
    const live = (window as unknown as { __live: Map<string, number> }).__live;
    let bytes = 0;
    for (const size of live.values()) bytes += size;
    return {
      cardsInDom: document.querySelectorAll('[data-testid=book-card]').length,
      liveCoverUrls: live.size,
      liveCoverMB: bytes / 1e6,
    };
  });
  return {
    domNodes: m.Nodes ?? 0,
    cardsInDom: dom.cardsInDom,
    jsHeapMB: (m.JSHeapUsedSize ?? 0) / 1e6,
    liveCoverUrls: dom.liveCoverUrls,
    liveCoverMB: dom.liveCoverMB,
  };
}

/**
 * Opens the app on a new page. A tab that was closed a moment ago may still hold the database
 * file for a few ticks (the new tab then reports "Access Handles cannot be created"); that
 * hand-off is not what is measured, so such an attempt is repeated.
 */
async function openApp(context: BrowserContext, init: Array<() => void> = []): Promise<Page> {
  for (let attempt = 0; attempt < 20; attempt++) {
    const page = await context.newPage();
    for (const script of init) await page.addInitScript(script);
    await page.goto('/');
    const failed = page.getByTestId('db-failed').or(page.getByTestId('db-in-use'));
    const ready = page.waitForFunction(() => window.__bookshelf !== undefined, undefined, {
      timeout: 60_000,
    });
    const outcome = await Promise.race([
      ready.then(() => 'ready' as const),
      failed.waitFor({ timeout: 60_000 }).then(() => 'failed' as const),
    ]);
    if (outcome === 'ready') return page;
    await page.close();
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error('the library never opened');
}

/** The number of books the list shows, as the app itself counts it: Ctrl+A on the list. */
async function displayedCount(page: Page): Promise<number> {
  await page.locator('[data-book-link]').first().focus();
  await page.keyboard.press('Control+a');
  const text = await page.getByTestId('selection-count').textContent();
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('selection-count')).toHaveCount(0);
  return Number.parseInt(text ?? '', 10);
}

async function setDisplay(page: Page, type: 'list' | 'grid') {
  await page.evaluate((t) => {
    const key = 'bookshelf:pref:v1:DisplayCubit';
    const stored = JSON.parse(localStorage.getItem(key) ?? '{}') as Record<string, unknown>;
    localStorage.setItem(key, JSON.stringify({ ...stored, display_state: t }));
  }, type);
}

test('3,000 books with 1024 px covers (contract 9) @perf', async ({
  browser,
  browserName,
}, testInfo) => {
  test.skip(browserName !== 'chromium', 'CDP heap and DOM counts exist in Chromium only');
  const dir = mkdtempSync(join(tmpdir(), 'bookshelf-perf-'));
  const file = join(dir, 'perf-3000.backup');
  const t0 = Date.now();
  const made = execFileSync(
    process.execPath,
    [
      'scripts/make-synthetic-library.mjs',
      '3000',
      file,
      '1',
      '--real-covers',
      '--status=0',
      '--no-deleted',
    ],
    { encoding: 'utf8' },
  );
  const sizeMB = statSync(file).size / 1e6;
  console.log(`[perf] ${made.trim()} (generated in ${Date.now() - t0} ms)`);

  // The backup is served over loopback so the page gets raw bytes without a base64 round trip.
  const server = createServer((req, res) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Content-Length', String(statSync(file).size));
    createReadStream(file).pipe(res);
    req.on('error', () => res.destroy());
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/perf-3000.backup`;

  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await dismissWelcome(context);
  const page = await context.newPage();
  const result: Record<string, unknown> = {};
  try {
    await page.addInitScript(OBJECT_URL_TRACKER);
    await page.goto('/');
    await page.waitForFunction(() => window.__bookshelf !== undefined);

    // ---- restore (once) ---------------------------------------------------------------------
    const restoreStart = Date.now();
    const report = await page.evaluate(async (backupUrl) => {
      const bytes = new Uint8Array(await (await fetch(backupUrl)).arrayBuffer());
      return window.__bookshelf!.restoreFileBytes('perf-3000.backup', bytes);
    }, url);
    const restoreMs = Date.now() - restoreStart;
    console.log(`[perf] restore report: ${JSON.stringify(report).slice(0, 300)}`);
    const counts = await page.evaluate(async () => {
      const db = window.__bookshelf!.db;
      const books = await db.select('SELECT COUNT(*) AS n FROM booksTable WHERE deleted = 0');
      const covers = await db.select('SELECT COUNT(*) AS n FROM booksTable WHERE has_cover = 1');
      return { books: books[0]!.n as number, withCover: covers[0]!.n as number };
    });
    result.environment = {
      browser: `${browserName} ${browser.version()}`,
      cpus: cpus().length,
      viewport: '390x844 (phone), headless, no throttling',
      backupMB: round(sizeMB),
    };
    result.library = { ...counts, restoreSeconds: round(restoreMs / 1000) };
    expect(counts.books).toBe(3000);
    const expectedBooks = counts.books;

    console.log(`[perf] restored in ${round(restoreMs / 1000)} s`);
    // ---- blurhash backfill (Phase 3 contract 3) ---------------------------------------------
    // About half of the covered books have no hash. The first app start after the restore fills
    // them in the background; long tasks are counted from first paint until none is missing.
    // Every later measurement runs with the backfill finished (the steady state).
    {
      await page.close(); // releases the library for the new page (closing twice is harmless)
      const missingSql =
        'SELECT COUNT(*) AS n FROM booksTable WHERE has_cover = 1 AND blur_hash IS NULL AND deleted = 0';
      const p = await openApp(context, [
        () => {
          const w = window as unknown as { __longTasks: number[] };
          w.__longTasks = [];
          new PerformanceObserver((list) => {
            for (const e of list.getEntries()) w.__longTasks.push(e.duration);
          }).observe({ type: 'longtask', buffered: false });
        },
      ]);
      await p.getByTestId('book-card').first().waitFor({ timeout: 60_000 });
      const missingAtStart = await p.evaluate(
        async (sql) => (await window.__bookshelf!.db.select(sql))[0]!.n as number,
        missingSql,
      );
      const started = Date.now();
      await p.evaluate(() => {
        (window as unknown as { __longTasks: number[] }).__longTasks.length = 0;
      });
      await expect
        .poll(
          async () =>
            p.evaluate(
              async (sql) => (await window.__bookshelf!.db.select(sql))[0]!.n as number,
              missingSql,
            ),
          { timeout: 600_000, intervals: [250] },
        )
        .toBe(0);
      const seconds = (Date.now() - started) / 1000;
      const longTasks = await p.evaluate(
        () => (window as unknown as { __longTasks: number[] }).__longTasks,
      );
      result.blurHashBackfill = {
        description:
          'books with a cover and no hash filled in the background after the first start; long tasks counted from the first card until none is missing',
        books: missingAtStart,
        seconds: round(seconds),
        booksPerSecond: round(missingAtStart / seconds),
        longTasksOver50ms: longTasks.length,
        longestTaskMs: longTasks.length ? round(Math.max(...longTasks)) : 0,
      };
      console.log(`[perf] backfill: ${JSON.stringify(result.blurHashBackfill)}`);
      expect(missingAtStart).toBeGreaterThan(500);
      expect(longTasks.length).toBe(0);
      await p.close();
    }
    // ---- cold start, list display -----------------------------------------------------------
    const cold: ColdStart[] = [];
    await page.close();
    for (let run = 0; run < RUNS; run++) {
      const p = await openApp(context, [OBJECT_URL_TRACKER, COLD_START_PROBE]);
      await p.waitForFunction(
        () =>
          (window as unknown as { __probe: { firstPaint?: number } }).__probe.firstPaint !==
          undefined,
        undefined,
        { timeout: 60_000 },
      );
      const probe = await p.evaluate(
        () => (window as unknown as { __probe: { dbOpen: number; firstPaint: number } }).__probe,
      );
      cold.push({
        navToDbOpenMs: probe.dbOpen,
        dbOpenToFirstPaintMs: probe.firstPaint - probe.dbOpen,
        navToFirstPaintMs: probe.firstPaint,
      });
      await p.close();
    }
    result.coldStart = {
      runs: cold.map((c) => ({
        ...c,
        navToDbOpenMs: round(c.navToDbOpenMs),
        dbOpenToFirstPaintMs: round(c.dbOpenToFirstPaintMs),
        navToFirstPaintMs: round(c.navToFirstPaintMs),
      })),
      median: {
        navToDbOpenMs: round(median(cold.map((c) => c.navToDbOpenMs))),
        dbOpenToFirstPaintMs: round(median(cold.map((c) => c.dbOpenToFirstPaintMs))),
        navToFirstPaintMs: round(median(cold.map((c) => c.navToFirstPaintMs))),
      },
    };

    console.log('[perf] cold start done');
    // ---- scrolling: list cards and grid -----------------------------------------------------
    let displayedBooks = 0;
    for (const display of ['list', 'grid'] as const) {
      const scrolls: Scroll[] = [];
      const mems: Memory[] = [];
      for (let run = 0; run < RUNS; run++) {
        const p = await openApp(context, [OBJECT_URL_TRACKER]);
        await setDisplay(p, display);
        await p.reload();
        await expect(p.getByTestId('book-card').first()).toBeVisible({ timeout: 60_000 });
        const displayed = await displayedCount(p);
        expect(displayed, 'the list displays the whole library').toBe(expectedBooks);
        const before = await memory(p);
        console.log(`[perf] ${display} run ${run}: scrolling ${displayed} books`);
        const scroll = await scrollWhole(p);
        // The scroll really went through the list: (nearly) every book was rendered on the way
        // and the end of the page holds a card.
        expect(scroll.cardAtEnd, 'a card is rendered at the end of the list').toBe(true);
        expect(scroll.idsSeen).toBeGreaterThanOrEqual(Math.floor(displayed * 0.98));
        displayedBooks = displayed;
        const after = await memory(p);
        // Scrolled back to the top: the cache holds what it keeps.
        await p.evaluate(() => window.scrollTo(0, 0));
        await p.waitForTimeout(500);
        const settled = await memory(p);
        scrolls.push(scroll);
        mems.push(after);
        if (run === 0) {
          result[`memory-${display}`] = {
            atFirstPaint: before,
            afterFullScroll: after,
            backAtTop: settled,
          };
        }
        await p.close();
      }
      const pick = (f: (s: Scroll) => number) => round(median(scrolls.map(f)), 2);
      result[`scroll-${display}`] = {
        displayedBooks,
        idsRenderedDuringScroll: round(median(scrolls.map((s) => s.idsSeen)), 0),
        runs: scrolls.map((s) => ({
          ...s,
          medianMs: round(s.medianMs, 2),
          p95Ms: round(s.p95Ms, 2),
          p99Ms: round(s.p99Ms, 2),
          maxMs: round(s.maxMs, 2),
          seconds: round(s.seconds),
        })),
        median: {
          frames: round(median(scrolls.map((s) => s.frames)), 0),
          frameMedianMs: pick((s) => s.medianMs),
          frameP95Ms: pick((s) => s.p95Ms),
          frameP99Ms: pick((s) => s.p99Ms),
          frameMaxMs: pick((s) => s.maxMs),
          longFramesOver50ms: round(median(scrolls.map((s) => s.longFrames)), 0),
          mainThreadLongTasks: round(median(scrolls.map((s) => s.longTasks)), 0),
          longestTaskMs: round(median(scrolls.map((s) => s.longestTaskMs)), 1),
        },
        memoryAfterScrollMedian: {
          domNodes: round(median(mems.map((m) => m.domNodes)), 0),
          cardsInDom: round(median(mems.map((m) => m.cardsInDom)), 0),
          jsHeapMB: round(median(mems.map((m) => m.jsHeapMB))),
          liveCoverUrls: round(median(mems.map((m) => m.liveCoverUrls)), 0),
          liveCoverMB: round(median(mems.map((m) => m.liveCoverMB))),
        },
      };
    }

    console.log('[perf] scrolling done');
    // ---- search and sort latency ------------------------------------------------------------
    const search: number[] = [];
    const sort: number[] = [];
    for (let run = 0; run < RUNS; run++) {
      const p = await openApp(context);
      console.log(`[perf] search run ${run}`);
      // In-app navigation: a document load would only measure the database hand-off again.
      await p.getByRole('link', { name: 'Search in your books' }).click();
      const box = p.getByRole('textbox', { name: 'Search in your books' });
      await expect(box).toBeFocused();
      // The query's own result count is established first, by an untimed run of it; the timed
      // run then starts from a different result and stops when the status shows that count.
      const status = p.getByTestId('search-status');
      const query = ['lo', 'an', 'er'][run]!;
      const settled = async () => {
        let last = '';
        await expect
          .poll(
            async () => {
              const now = (await status.textContent()) ?? '';
              const stable = now === last && now !== '';
              last = now;
              return stable ? now : null;
            },
            { timeout: 30_000, intervals: [400] },
          )
          .not.toBeNull();
        return (await status.textContent()) ?? '';
      };
      await box.fill('the');
      const baseline = await settled();
      await box.fill(query);
      const expected = await settled();
      expect(expected, 'the two queries have different counts').not.toBe(baseline);
      await box.fill('the');
      await expect(status).toHaveText(baseline, { timeout: 30_000 });
      // Timed: from fill() returning (the input event has been dispatched; the app's 150 ms
      // debounce starts there) until the status shows this query's count.
      await box.fill(query);
      const typedAt = Date.now();
      await expect
        .poll(() => status.textContent(), { timeout: 30_000, intervals: [5] })
        .toBe(expected);
      search.push(Date.now() - typedAt);
      await p.close();

      console.log(`[perf] sort run ${run}`);
      const q = await openApp(context);
      await setDisplay(q, 'list');
      await q.reload();
      await expect(q.getByTestId('book-card').first()).toBeVisible({ timeout: 60_000 });
      await q.getByRole('button', { name: 'More actions' }).click();
      await q.getByRole('menuitem', { name: 'Sort / filter' }).click();
      const sheet = q.getByRole('dialog', { name: 'Sort / filter' });
      await expect(sheet).toBeVisible();
      const firstId = () => q.getByTestId('book-card').first().getAttribute('data-book-id');
      const first = await firstId();
      const started = Date.now();
      await sheet.getByRole('button', { name: /Sort direction/ }).click();
      await expect.poll(firstId, { timeout: 30_000 }).not.toBe(first);
      sort.push(Date.now() - started);
      await q.close();
    }
    result.search = {
      description:
        "from fill() returning (input event dispatched) to the status showing the query's own result count, established by an untimed run of the same query; includes the 150 ms debounce",
      runsMs: search,
      medianMs: median(search),
    };
    result.sortChange = {
      description: 'from the click on the sort direction to the first card changing',
      runsMs: sort,
      medianMs: median(sort),
    };
  } finally {
    await context.close();
    server.close();
  }

  mkdirSync(testInfo.outputDir, { recursive: true });
  const out = join(testInfo.outputDir, 'perf-3000.json');
  writeFileSync(out, JSON.stringify(result, null, 2));
  await testInfo.attach('perf-3000.json', { path: out, contentType: 'application/json' });
  console.log(`[perf] results (${out}):\n${JSON.stringify(result, null, 2)}`);
});
