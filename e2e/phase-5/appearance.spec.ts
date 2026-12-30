// P5A-7: the Appearance and accent screens, the stored choices, and fonts: none requested until
// one is chosen, and offline afterwards, on the production build with a real service worker.
import { once } from 'node:events';
import { createServer, get } from 'node:http';
import type { IncomingMessage } from 'node:http';
import { expect, test, type Locator, type Page } from '../fixtures';
import { restoreLibrary } from '../helpers/library';

const VIEWPORTS = [
  { name: 'phone 360x740', width: 360, height: 740 },
  { name: 'desktop 1440x900', width: 1440, height: 900 },
] as const;

const tile = (page: Page, title: string) =>
  page
    .locator('[data-testid^="route-settings"]')
    .locator('a, button')
    .filter({ has: page.getByText(title, { exact: true }) });
const dialog = (page: Page) => page.getByRole('dialog');
const html = (page: Page) => page.locator('html');
const primary = (page: Page) =>
  page.evaluate(() =>
    getComputedStyle(document.documentElement)
      .getPropertyValue('--mui-palette-primary-main')
      .trim(),
  );
const bodyFont = (page: Page) => page.evaluate(() => getComputedStyle(document.body).fontFamily);

const noHorizontalScroll = async (page: Page) =>
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    ),
  ).toBe(0);

async function tabTo(page: Page, target: Locator) {
  for (let i = 0; i < 60; i++) {
    if (await target.evaluate((el) => el === document.activeElement)) return;
    await page.keyboard.press('Tab');
  }
  await expect(target).toBeFocused();
}

/** By keyboard: open the tile's dialog, pick an option, and be back on the tile. */
async function choose(page: Page, title: string, option: string) {
  const trigger = tile(page, title);
  await tabTo(page, trigger);
  await expect(trigger).toHaveCSS('outline-style', 'solid');
  await page.keyboard.press('Enter');
  await expect(dialog(page)).toBeVisible();
  await noHorizontalScroll(page);
  // The current choice has the focus; from the top of the list, walk down to the wanted one.
  const target = dialog(page).getByRole('button', { name: option, exact: true });
  await expect(dialog(page).locator('[aria-current="true"]')).toBeFocused();
  for (let i = 0; i < 40; i++) {
    if (await target.evaluate((el) => el === document.activeElement)) break;
    await page.keyboard.press('Tab');
  }
  await expect(target).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(dialog(page)).toHaveCount(0);
  await expect(trigger).toBeFocused();
}

test.describe('screens', () => {
  // The app's service worker would carry requests past `page.route` and the request counts.
  test.use({ serviceWorkers: 'block' });

  for (const vp of VIEWPORTS) {
    test.describe(vp.name, () => {
      test.use({ viewport: { width: vp.width, height: vp.height } });

      test('mode, dark style, accent and font apply at once and survive a reload', async ({
        page,
      }) => {
        const fonts: string[] = [];
        page.on('request', (r) => {
          if (/\.woff2?($|\?)/.test(r.url())) fonts.push(r.url());
        });
        await page.emulateMedia({ colorScheme: 'light' });
        await page.goto('/settings');
        await tile(page, 'Appearance').click();
        await expect(page.getByTestId('route-settings-appearance')).toBeVisible();
        await noHorizontalScroll(page);

        await choose(page, 'App theme mode', 'Dark mode');
        await expect(html(page)).toHaveAttribute('data-color-scheme', 'dark');
        await choose(page, 'Dark mode style', 'AMOLED dark mode');
        await expect(html(page)).toHaveCSS('background-color', 'rgb(0, 0, 0)');
        await expect(tile(page, 'App theme mode')).toContainText('Dark mode');

        // Opening the list of fonts downloads none of them.
        await tile(page, 'Font').click();
        await expect(dialog(page).getByRole('button')).toHaveCount(16);
        await noHorizontalScroll(page);
        await page.keyboard.press('Escape');
        await expect(tile(page, 'Font')).toBeFocused();
        await page.reload();
        await expect(tile(page, 'Font')).toContainText('System default font');
        expect(fonts).toEqual([]);

        await choose(page, 'Font', 'Lora');
        await expect.poll(() => fonts.length).toBeGreaterThan(0);
        expect(fonts.every((url) => /\/lora-.*-(400|700)-normal.*\.woff2$/.test(url))).toBe(true);
        expect(await bodyFont(page)).toContain('Lora');
        await expect(page.getByTestId('font-status')).toHaveCount(0);

        await tabTo(page, tile(page, 'Accent color'));
        await page.keyboard.press('Enter');
        const screen = page.getByTestId('route-settings-accent');
        await expect(screen).toBeVisible();
        await noHorizontalScroll(page);
        const standard = await primary(page);
        const teal = screen.getByRole('button', { name: 'Teal', exact: true });
        await tabTo(page, teal);
        await expect(teal).toHaveCSS('outline-style', 'solid');
        await page.keyboard.press('Space');
        await expect(teal).toHaveAttribute('aria-pressed', 'true');
        await expect(teal).toBeFocused();
        await expect.poll(() => primary(page)).not.toBe(standard);
        const tealPrimary = await primary(page);

        const field = screen.getByRole('textbox', { name: 'Color code' });
        await field.fill('#zzz');
        await field.press('Enter');
        await expect(screen.getByText('Enter a color code such as #6750A4.')).toBeVisible();
        expect(await primary(page)).toBe(tealPrimary);
        await field.fill('e91e63');
        await expect.poll(() => primary(page)).not.toBe(tealPrimary);
        await field.press('Enter');
        await expect(field).toHaveValue('#E91E63');
        await screen.getByLabel('Select color', { exact: true }).fill('#ff9800');
        await expect(field).toHaveValue('#FF9800');
        const orange = await primary(page);
        await noHorizontalScroll(page);

        await page.reload();
        await expect(field).toHaveValue('#FF9800');
        expect(await primary(page)).toBe(orange);
        await expect(html(page)).toHaveAttribute('data-color-scheme', 'dark');
        await expect(html(page)).toHaveCSS('background-color', 'rgb(0, 0, 0)');
        expect(await bodyFont(page)).toContain('Lora');
        await page.getByRole('button', { name: 'Back', exact: true }).click();
        await expect(tile(page, 'Accent color')).toContainText('#FF9800');
        await expect(tile(page, 'App theme mode')).toContainText('Dark mode');
        await expect(tile(page, 'Dark mode style')).toContainText('AMOLED dark mode');
        await expect(tile(page, 'Font')).toContainText('Lora');

        await tile(page, 'Accent color').click();
        await screen.getByRole('button', { name: 'Default color' }).click();
        await expect.poll(() => primary(page)).toBe(standard);
        await page.reload();
        await expect(screen.getByRole('button', { name: 'Default color' })).toHaveAttribute(
          'aria-pressed',
          'true',
        );
        expect(await primary(page)).toBe(standard);
      });

      test('the rating display changes the list and the book page', async ({ page }) => {
        await restoreLibrary(page, [{ id: 1, title: 'Rated book', status: 0, finishYear: 2026 }]);
        const number = page.getByTestId('rating-number');
        await page.goto('/book/1');
        await expect(page.getByTestId('rating-stars')).toBeVisible();

        await page.goto('/settings/appearance');
        await choose(page, 'Rating display type', 'Rating as number');
        await page.goto('/');
        await expect(number).toContainText('4.0');
        await page.goto('/book/1');
        await expect(number).toContainText('4.0');

        await page.goto('/settings/appearance');
        await choose(page, 'Rating display type', 'Rating as stars');
        await page.goto('/book/1');
        await expect(page.getByTestId('rating-stars')).toBeVisible();
        await expect(number).toHaveCount(0);
      });

      test('a font that cannot be loaded leaves the app usable, and comes later', async ({
        page,
      }) => {
        await page.route(/\.woff2$/, (route) => route.abort('internetdisconnected'));
        await page.goto('/settings/appearance');
        await choose(page, 'Font', 'Lato');
        const status = page.getByTestId('font-status');
        await expect(status).toHaveText('This font could not be loaded.');
        await noHorizontalScroll(page);
        await page.reload();
        await expect(status).toHaveText('This font could not be loaded.');
        await choose(page, 'Rating display type', 'Rating as number');
        await page.unroute(/\.woff2$/);
        await page.evaluate(() => window.dispatchEvent(new Event('online')));
        await expect(status).toHaveCount(0);
        await expect(tile(page, 'Font')).toContainText('Lato');
      });
    });
  }

  test.describe('touch', () => {
    test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

    test('the dialogs and the colours answer to taps', async ({ page }) => {
      await page.goto('/settings/appearance');
      await tile(page, 'App theme mode').tap();
      await dialog(page).getByRole('button', { name: 'Dark mode' }).tap();
      await expect(html(page)).toHaveAttribute('data-color-scheme', 'dark');
      await tile(page, 'Font').tap();
      await dialog(page).getByRole('button', { name: 'Quicksand' }).tap();
      await expect(dialog(page)).toHaveCount(0);
      await expect(tile(page, 'Font')).toContainText('Quicksand');
      await tile(page, 'Accent color').tap();
      const blue = page.getByRole('button', { name: 'Blue', exact: true });
      await blue.tap();
      await expect(blue).toHaveAttribute('aria-pressed', 'true');
    });
  });
});

/**
 * A disposable origin in front of the production server, so that it can really be disconnected
 * (see statistics-gates.spec.ts), hold the service worker back, and ship an "app update": the same
 * app with every asset under a new name, the old names gone as after a deployment.
 */
async function origin(production: string) {
  const upstream = new URL(production);
  const read = (path: string) =>
    new Promise<{ response: IncomingMessage; body: Buffer }>((resolve, reject) => {
      get({ hostname: upstream.hostname, port: upstream.port, path }, (response) => {
        const chunks: Buffer[] = [];
        response.on('data', (chunk: Buffer) => chunks.push(chunk));
        response.on('end', () => resolve({ response, body: Buffer.concat(chunks) }));
      }).on('error', reject);
    });
  const assets = [
    ...(await read('/sw.js')).body.toString().matchAll(/assets\/([\w.-]+)\.(js|css)/g),
  ];
  let updated = false;
  let release = () => {};
  const workerReleased = new Promise<void>((resolve) => (release = resolve));
  let holdWorker = false;
  const fonts: string[] = [];

  const server = createServer((request, response) => {
    void (async () => {
      let path = request.url!;
      const isFont = path.endsWith('.woff2');
      if (isFont) fonts.push(path);
      if (holdWorker && path === '/sw.js') await workerReleased;
      if (updated && path.startsWith('/assets/') && /\.(js|css|woff2)$/.test(path)) {
        path = /v2\.\w+$/.test(path) ? path.replace(/v2(\.\w+)$/, '$1') : '/index.html';
      }
      const result = await read(path);
      let body = result.body;
      const type = result.response.headers['content-type'] ?? '';
      if (updated && /javascript|html|css/.test(type)) {
        let text = body.toString();
        for (const [, name, extension] of assets)
          text = text.replaceAll(`${name}.${extension}`, `${name}v2.${extension}`);
        text = text
          .replace(/(-normal-[\w-]{8})\.woff2/g, '$1v2.woff2')
          .replace(/(url:"index\.html",revision:"\w+)/, '$1v2');
        body = Buffer.from(text);
      }
      const headers = { ...result.response.headers };
      delete headers['content-length'];
      delete headers['transfer-encoding'];
      response.writeHead(result.response.statusCode ?? 502, headers);
      response.end(body);
    })().catch(() => response.destroy());
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Missing local preview port');
  return {
    url: `http://127.0.0.1:${address.port}`,
    fonts,
    holdWorker: () => (holdWorker = true),
    releaseWorker: () => release(),
    update: () => (updated = true),
    async disconnect() {
      release();
      if (!server.listening) return;
      const closed = once(server, 'close');
      server.close();
      server.closeAllConnections();
      await closed;
    },
  };
}

/** Text from different subsets of a font; each is drawn nowhere before the app is offline. */
const SAMPLES = {
  latin: 'Handgloves and quiet rivers',
  accented: 'ŁŹŻŐŰŘŮĚŠČŽĄĘ łźżőűřůěščžąę',
  vietnamese: 'ỆỮẤỒỰẲẴ ệữấồựẳẵ',
  cyrillic: 'Широкая электрификация',
};

/** Width of each sample in `family` at a weight, with monospace standing in where it is absent. */
const widths = (page: Page, family: string, weight: number) =>
  page.evaluate(
    ([family, weight, samples]) =>
      Object.fromEntries(
        Object.entries(samples).map(([name, text]) => {
          const span = document.createElement('span');
          span.textContent = text;
          span.style.cssText = `position:absolute;white-space:nowrap;font:${weight} 40px ${family}`;
          document.body.append(span);
          const width = span.getBoundingClientRect().width;
          span.remove();
          return [name, width];
        }),
      ),
    [family, weight, SAMPLES] as const,
  );

/** The names of the files in the font cache. */
const cachedFonts = (page: Page) =>
  page.evaluate(async () =>
    (await (await caches.open('bookshelf-fonts')).keys())
      .map((r) => new URL(r.url).pathname)
      .sort(),
  );

async function expectFontDrawn(page: Page, family: string, fallback: Record<number, object>) {
  await expect.poll(() => bodyFont(page)).toContain(family);
  // Wait for the faces, not for any text of ours: nothing with these letters has been shown.
  await expect
    .poll(() =>
      page.evaluate(
        (family) =>
          [...document.fonts].filter(
            (f) => f.family.replaceAll('"', '') === family && f.status === 'loaded',
          ).length,
        family,
      ),
    )
    .toBeGreaterThanOrEqual(8);
  const regular = await widths(page, `"${family}", monospace`, 400);
  const bold = await widths(page, `"${family}", monospace`, 700);
  for (const name of Object.keys(SAMPLES)) {
    expect(regular[name], `${name} 400`).not.toBe((fallback[400] as typeof regular)[name]);
    expect(bold[name], `${name} 700`).not.toBe((fallback[700] as typeof bold)[name]);
    // The real bold file, not the regular one smeared by the browser.
    expect(Math.abs(bold[name]! - regular[name]!), `${name} bold`).toBeGreaterThan(2);
  }
}

test.describe('fonts offline, production build', () => {
  test.use({
    baseURL: process.env.E2E_PROD_URL ?? 'http://localhost:4174',
    serviceWorkers: 'allow',
    viewport: { width: 390, height: 844 },
  });

  let app: Awaited<ReturnType<typeof origin>>;
  test.beforeEach(async ({ context, baseURL }) => {
    test.slow(); // installing the worker takes long on a busy machine
    app = await origin(baseURL!);
    // Routing also turns the HTTP cache off, so only Cache Storage can answer once disconnected.
    await context.route('**/*', (route) =>
      new URL(route.request().url()).origin === app.url ? route.continue() : route.abort(),
    );
  });
  test.afterEach(() => app.disconnect());

  const fallbackWidths = async (page: Page) => ({
    400: await widths(page, 'monospace', 400),
    700: await widths(page, 'monospace', 700),
  });
  /** The font must not be one installed on this machine, or the widths would prove nothing. */
  const expectNotInstalled = async (page: Page, family: string) => {
    for (const weight of [400, 700])
      expect(await widths(page, `"${family}", monospace`, weight)).toEqual(
        await widths(page, 'monospace', weight),
      );
  };
  const controlled = (page: Page) => page.evaluate(() => !!navigator.serviceWorker.controller);
  const chooseFont = async (page: Page, name: string) => {
    await tile(page, 'Font').click();
    await dialog(page).getByRole('button', { name, exact: true }).click();
    await expect(dialog(page)).toHaveCount(0);
  };

  test('a font chosen before the worker took control works offline', async ({ page }) => {
    app.holdWorker();
    await page.goto(app.url + '/settings/appearance');
    await expect(page.getByTestId('route-settings-appearance')).toBeVisible();
    await expectNotInstalled(page, 'Raleway');
    await tile(page, 'Font').click();
    await page.keyboard.press('Escape');
    expect(app.fonts).toEqual([]);

    await chooseFont(page, 'Raleway');
    await expect.poll(async () => (await cachedFonts(page)).length).toBe(10);
    await expect(page.getByTestId('font-status')).toHaveCount(0);
    expect(await controlled(page)).toBe(false);
    app.releaseWorker();
    await page.waitForFunction(() => !!navigator.serviceWorker.controller);
    const fallback = await fallbackWidths(page);

    await app.disconnect();
    await page.reload();
    expect(await controlled(page)).toBe(true);
    await expectFontDrawn(page, 'Raleway', fallback);
    await expect(page.getByTestId('font-status')).toHaveCount(0);
    // The worker serves the same cache.
    const [first] = await cachedFonts(page);
    expect(
      await page.evaluate(async (url) => {
        const response = await fetch(url);
        return [response.status, response.headers.get('content-type')];
      }, first!),
    ).toEqual([200, 'font/woff2']);

    // A font that was never fetched cannot be had now; the app carries on.
    await chooseFont(page, 'Kanit');
    await expect(page.getByTestId('font-status')).toHaveText('This font could not be loaded.');
    await expect(tile(page, 'Font')).toContainText('Kanit');
  });

  test('after an app update the new files are stored and the old ones dropped', async ({
    page,
  }) => {
    await page.goto(app.url + '/settings/appearance');
    await page.waitForFunction(() => !!navigator.serviceWorker.controller);
    await expectNotInstalled(page, 'Playfair Display');
    const fallback = await fallbackWidths(page);
    await chooseFont(page, 'Playfair Display');
    await expect.poll(async () => (await cachedFonts(page)).length).toBe(8);
    const before = await cachedFonts(page);

    app.update();
    await page.evaluate(async () => (await navigator.serviceWorker.getRegistration())!.update());
    // Until the new worker has stored the new app and taken over.
    const installed = () =>
      page.evaluate(async () => {
        const registration = (await navigator.serviceWorker.getRegistration())!;
        if (registration.installing || registration.waiting) return false;
        if (registration.active?.state !== 'activated') return false;
        const urls = [];
        for (const key of await caches.keys())
          urls.push(...(await (await caches.open(key)).keys()).map((r) => r.url));
        return urls.some((url) => /font-loader-[\w-]+v2\.js/.test(url));
      });
    await expect.poll(installed).toBe(true);
    // Firefox now and then breaks off a reload right after the new worker has taken over.
    await expect(() => page.reload()).toPass({ intervals: [500], timeout: 30_000 });
    const renamed = before.map((path) => path.replace('.woff2', 'v2.woff2')).sort();
    await expect.poll(() => cachedFonts(page)).toEqual(renamed);

    await app.disconnect();
    await page.reload();
    expect(await controlled(page)).toBe(true);
    await expectFontDrawn(page, 'Playfair Display', fallback);
    await expect(page.getByTestId('font-status')).toHaveCount(0);
  });
});
