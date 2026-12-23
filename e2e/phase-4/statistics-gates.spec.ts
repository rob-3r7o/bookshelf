import { once } from 'node:events';
import { createServer, get } from 'node:http';
import { cpus, platform, arch, release } from 'node:os';
import { build } from 'vite';
import { expect, test } from '../fixtures';
import { backupOf } from '../helpers/library';
import type { sample } from '../helpers/statistics-benchmark';

declare global {
  interface Window {
    statsBenchmark: { sample: typeof sample };
    selectionPaint: Promise<number>;
  }
}
test.setTimeout(90000);

// Firefox's Playwright offline override can reject a top-level navigation with
// NS_ERROR_OFFLINE even under an active controller. Give just this test a
// disposable origin so we can actually disconnect it without taking down the
// shared production server. The worker and the page lose access together.
async function disconnectableOrigin(production: string) {
  const upstream = new URL(production);
  if (upstream.hostname !== 'localhost' && upstream.hostname !== '127.0.0.1')
    throw new Error('Expected the local production preview');
  const server = createServer((request, response) => {
    const forward = get(
      {
        hostname: upstream.hostname,
        port: upstream.port,
        path: request.url,
      },
      (result) => {
        response.writeHead(result.statusCode ?? 502, result.headers);
        result.pipe(response);
      },
    );
    forward.on('error', () => response.destroy());
    response.on('close', () => forward.destroy());
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Missing local preview port');
  return {
    origin: 'http://127.0.0.1:' + address.port,
    async disconnect() {
      if (!server.listening) return;
      const closed = once(server, 'close');
      server.close();
      server.closeAllConnections();
      await closed;
    },
  };
}

test.beforeEach(async ({ context, baseURL }) => {
  const origin = new URL(baseURL!).origin;
  await context.route('**/*', (route) =>
    new URL(route.request().url()).origin === origin ? route.continue() : route.abort(),
  );
});

test.describe('production statistics', () => {
  test.use({
    baseURL: process.env.E2E_PROD_URL ?? 'http://localhost:4174',
    serviceWorkers: 'allow',
  });
  test('installed service worker serves both lazy features and PNG after going offline', async ({
    page,
    context,
    browserName,
    baseURL,
  }, info) => {
    const preview = browserName === 'firefox' ? await disconnectableOrigin(baseURL!) : undefined;
    const origin = preview?.origin ?? new URL(baseURL!).origin;
    try {
      if (preview) {
        await context.route('**/*', (route) =>
          new URL(route.request().url()).origin === origin ? route.continue() : route.abort(),
        );
      }
      // Seed via the public UI. Neither lazy feature has been visited online.
      await page.goto(origin + '/book/new?status=read');
      await page.getByRole('textbox', { name: 'Enter the title' }).fill('Offline synthetic book');
      // The empty library has no author suggestions, so this field starts as a textbox.
      await page.getByLabel('Enter the author', { exact: true }).fill('Synthetic author');
      await page.getByRole('radio', { name: 'Finished', exact: true }).check();
      await page.getByRole('button', { name: 'Capture reading' }).click();
      await page.getByRole('textbox', { name: 'Start date', exact: true }).fill('2026-01-01');
      await page.getByRole('textbox', { name: 'Finish date', exact: true }).fill('2026-01-09');
      await page.getByTestId('save-button').click();
      await expect(page).toHaveURL(/\/book\/\d+$/);
      const cached = await page.evaluate(async () => {
        await navigator.serviceWorker.ready;
        return (
          await Promise.all(
            (await caches.keys()).map(async (key) =>
              (await (await caches.open(key)).keys()).map((req) => req.url),
            ),
          )
        ).flat();
      });
      for (const chunk of ['read-stats-by-month', 'year-summary-screen']) {
        expect(cached.some((url) => url.includes(chunk + '-') && url.includes('.js'))).toBe(true);
      }
      await page.reload();
      await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
      expect(await page.evaluate(() => !!window.__bookshelf)).toBe(false);
      if (preview) {
        // This URL is neither precached nor a navigation. A response of any
        // status would mean the browser can still reach the preview.
        const reachable = () =>
          page.evaluate(async () => {
            try {
              await fetch('/p49-network-probe?nonce=' + crypto.randomUUID(), { cache: 'no-store' });
              return true;
            } catch {
              return false;
            }
          });
        expect(await reachable()).toBe(true);
        await preview.disconnect();
        expect(await reachable()).toBe(false);
      } else {
        await context.setOffline(true);
      }
      await page.goto(origin + '/statistics?year=2026');
      expect(await page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
      await expect(page.getByRole('button', { name: 'Show monthly data table' })).toHaveCount(2);
      await page.getByRole('link', { name: 'Share your year in books' }).click();
      await expect(page.getByTestId('summary-poster')).toContainText('Offline synthetic book');
      await page.reload();
      expect(await page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
      await expect(page.getByTestId('summary-poster')).toContainText('Finished books: 1');
      const event = page.waitForEvent('download');
      await page.getByRole('button', { name: 'Download PNG' }).click();
      const file = await event;
      expect(file.suggestedFilename()).toBe('bookshelf_2026.png');
      expect(await file.failure()).toBeNull();
      if (preview) {
        // The entire journey above must pass with the server down. Only then
        // repeat the same navigation with Firefox's forceOffline flag to isolate
        // its effect on a controlled navigation at the very same dead origin.
        await context.setOffline(true);
        let outcome = 'navigation succeeded with forceOffline';
        try {
          await page.goto(origin + '/statistics?year=2026');
        } catch (error) {
          if (!(error instanceof Error && error.message.includes('NS_ERROR_OFFLINE'))) throw error;
          outcome = 'NS_ERROR_OFFLINE only with forceOffline';
        }
        console.info('P4-9 Firefox disconnected origin', outcome);
        await info.attach('firefox-offline-control.txt', {
          body: outcome,
          contentType: 'text/plain',
        });
      }
    } finally {
      await preview?.disconnect();
    }
  });

  test('Chromium production pure aggregation thresholds', async ({
    page,
    browserName,
    browser,
  }, info) => {
    test.skip(browserName !== 'chromium', 'Chromium reference CPU timings');
    const output = await build({
      configFile: false,
      mode: 'production',
      logLevel: 'error',
      build: {
        write: false,
        minify: true,
        lib: {
          entry: 'e2e/helpers/statistics-benchmark.ts',
          name: 'statsBenchmark',
          formats: ['iife'],
        },
      },
    });
    const chunk = (Array.isArray(output) ? output : [output])
      .flatMap((out) => ('output' in out ? out.output : []))
      .find((item) => item.type === 'chunk' && item.isEntry);
    if (chunk?.type !== 'chunk') throw new Error('Missing production benchmark entry');
    await page.addScriptTag({ content: chunk.code });
    const cdp = await page.context().newCDPSession(page);
    try {
      await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
      const timings = await page.evaluate(() => {
        const { sample } = window.statsBenchmark;
        const cold = sample();
        const warmups = Array.from({ length: 5 }, () => sample().duration);
        const runs = Array.from({ length: 30 }, () => sample().duration).sort((a, b) => a - b);
        return {
          cold,
          warmups,
          runs,
          median: (runs[14]! + runs[15]!) / 2,
          p95: runs[28]!,
          max: runs[29]!,
        };
      });
      await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
      const throttled = await page.evaluate(async () => {
        const durations: number[] = [];
        for (let i = 0; i < 5; i++) {
          await new Promise((resolve) => requestAnimationFrame(resolve));
          durations.push(window.statsBenchmark.sample().duration);
        }
        return durations;
      });
      const report = {
        seed: 4909,
        cpu: cpus()[0]?.model,
        logical: cpus().length,
        platform: platform() + ' ' + release() + ' ' + arch(),
        browser: browser.version(),
        ...timings,
        throttled,
      };
      console.info('P4-9 compute', JSON.stringify(report));
      await info.attach('compute.json', {
        body: JSON.stringify(report),
        contentType: 'application/json',
      });
      expect(timings.cold).toMatchObject({ books: 2000, readings: 4996, years: 10 });
      expect(timings.p95).toBeLessThanOrEqual(50);
      expect(Math.max(timings.cold.duration, ...timings.warmups, timings.max)).toBeLessThanOrEqual(
        100,
      );
      expect(Math.max(...throttled), '4× aggregation long task').toBeLessThanOrEqual(50);
    } finally {
      await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
      await cdp.detach();
    }
  });
});

// GitHub's shared machines take 200 to 240 ms for what takes about 90 ms on a normal computer.
const PAINT_LIMIT_MS = process.env.CI ? 300 : 200;

test.describe('4× responsive statistics', () => {
  test.use({ serviceWorkers: 'block', reducedMotion: 'reduce' });
  for (const [width, height] of [
    [360, 740],
    [390, 844],
    [1440, 900],
  ] as const) {
    test(
      'keyboard selection and library event paint at ' + width + 'px',
      async ({ page, browserName }, info) => {
        test.skip(browserName !== 'chromium', 'CDP throttling requires Chromium');
        await page.setViewportSize({ width, height });
        await page.goto('/statistics?year=all');
        await page.waitForFunction(() => !!window.__bookshelf);
        const data = backupOf(
          Array.from({ length: 2000 }, (_, i) => ({
            id: i + 1,
            status: 0,
            title: 'Long synthetic title '.repeat(8) + i,
            finishYear: 2020 + (i % 10),
          })),
        );
        await page.evaluate(
          (b64) => window.__bookshelf!.restoreFileBase64('paint.backup', b64),
          data.toString('base64'),
        );
        const year = page.getByRole('combobox', { name: 'Statistics year' });
        await expect(
          page.getByText('Finished books', { exact: true }).last().locator('..'),
        ).toContainText('2000');
        await expect(page.getByRole('button', { name: 'Show monthly data table' })).toHaveCount(2);
        for (
          let i = 0;
          i < 35 && !(await year.evaluate((el) => el === document.activeElement));
          i++
        )
          await page.keyboard.press('Tab');
        await expect(year).toBeFocused();
        const session = await page.context().newCDPSession(page);
        try {
          await session.send('Emulation.setCPUThrottlingRate', { rate: 4 });
          await page.keyboard.press('ArrowDown');
          await expect(page.getByRole('option', { name: 'All', exact: true })).toBeFocused();
          await page.keyboard.press('End');
          await expect(page.getByRole('option', { name: '2020' })).toBeFocused();
          // Begin at key dispatch / synchronous event emission. Wait for the changed
          // value in the DOM and a paint boundary, excluding automation round trips.
          await page.evaluate(() => {
            window.selectionPaint = new Promise((resolve) => {
              document.addEventListener(
                'keydown',
                () => {
                  const start = performance.now();
                  const check = () => {
                    const label = [...document.querySelectorAll('h2')].find(
                      (el) => el.textContent === 'Finished books',
                    );
                    if (label?.nextElementSibling?.textContent === '200')
                      requestAnimationFrame(() => resolve(performance.now() - start));
                    else requestAnimationFrame(check);
                  };
                  requestAnimationFrame(check);
                },
                { once: true, capture: true },
              );
            });
          });
          await page.keyboard.press('Enter');
          const selectionMs = await page.evaluate(() => window.selectionPaint);
          await expect(year).toHaveText('2020');
          await expect(year).toBeFocused();
          const eventMs = await page.evaluate(async () => {
            const { library, challenges } = window.__bookshelf!;
            const painted = new Promise<number>((resolve) => {
              const unsubscribe = library.events.subscribe((event) => {
                if (event.kind !== 'challenges') return;
                unsubscribe();
                const start = performance.now();
                const check = () => {
                  if (document.querySelector('[aria-valuetext="200 of 321"]'))
                    requestAnimationFrame(() => resolve(performance.now() - start));
                  else requestAnimationFrame(check);
                };
                requestAnimationFrame(check);
              });
            });
            await challenges.change(2020, 321, null);
            return painted;
          });
          const report = { width, height, selectionMs, eventMs, throttle: 4 };
          console.info('P4-9 paint', JSON.stringify(report));
          await info.attach('paint.json', {
            body: JSON.stringify(report),
            contentType: 'application/json',
          });
          expect(selectionMs).toBeLessThanOrEqual(PAINT_LIMIT_MS);
          expect(eventMs).toBeLessThanOrEqual(PAINT_LIMIT_MS);
          expect(
            await page.evaluate(
              () =>
                document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1,
            ),
          ).toBe(true);
        } finally {
          await session.send('Emulation.setCPUThrottlingRate', { rate: 1 });
          await session.detach();
        }
      },
    );
  }
});
