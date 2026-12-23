// P5A-12: the third-party licences page: phone and desktop, keyboard and touch, a list that cannot
// be loaded, and on the production build that everything in the bundle is listed and that the page
// works offline.
import { once } from 'node:events';
import { createServer, get } from 'node:http';
import type { APIRequestContext } from '@playwright/test';
import pkg from '../../package.json' with { type: 'json' };
import { expect, test, type Locator, type Page } from '../fixtures';

// The app's service worker would answer the requests past `page.route`.
test.use({ serviceWorkers: 'block' });

const VIEWPORTS = [
  { name: 'phone 360x740', width: 360, height: 740 },
  { name: 'desktop 1440x900', width: 1440, height: 900 },
] as const;

interface Licences {
  packages: { name: string; version: string; licence: string; texts: number[] }[];
  texts: string[];
}

const root = (page: Page) => page.getByTestId('route-settings-licences');
const entry = (page: Page, name: string) =>
  root(page).getByRole('button', { name: new RegExp(`^${name.replace(/[/()]/g, '\\$&')} `) });

const noHorizontalScroll = async (page: Page) =>
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    ),
  ).toBe(0);

/** Nothing inside the list is wider than the screen either. */
const fitsTheScreen = async (page: Page, locator: Locator) => {
  const box = (await locator.boundingBox())!;
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(page.viewportSize()!.width);
};

async function tabTo(page: Page, target: Locator) {
  for (let i = 0; i < 40; i++) {
    if (await target.evaluate((el) => el === document.activeElement)) return;
    await page.keyboard.press('Tab');
  }
  await expect(target).toBeFocused();
}

const LONG = 'Unbreakable'.repeat(20);

for (const vp of VIEWPORTS) {
  test.describe(vp.name, () => {
    test.use({ viewport: { width: vp.width, height: vp.height } });

    test('lists the packages; the keyboard opens their texts', async ({ page }) => {
      await page.goto('/settings/licences');
      const react = entry(page, 'react');
      await expect(react).toContainText(/\d+\.\d+\.\d+ · MIT/);
      await noHorizontalScroll(page);

      const first = root(page).getByRole('button').first();
      await tabTo(page, first);
      await expect(first).toHaveCSS('outline-style', 'solid');
      await page.keyboard.press('Enter');
      await expect(first).toHaveAttribute('aria-expanded', 'true');
      await expect(root(page)).toContainText('Permission is hereby granted');
      await noHorizontalScroll(page);
      await page.keyboard.press('Space');
      await expect(first).toHaveAttribute('aria-expanded', 'false');
      await expect(root(page)).not.toContainText('Permission is hereby granted');

      // The longest real names and texts.
      for (const [name, words] of [
        ['@trickfilm400/rollup-plugin-off-main-thread', 'Apache License'],
        ['zxing-cpp', 'Apache License'],
        ['@fontsource/atkinson-hyperlegible', 'SIL OPEN FONT LICENSE'],
      ] as const) {
        await entry(page, name).click();
        await expect(root(page)).toContainText(words);
        await fitsTheScreen(page, entry(page, name));
        await noHorizontalScroll(page);
        await entry(page, name).click();
        await expect(root(page)).not.toContainText(words);
      }
    });

    test('long unbroken names and texts wrap', async ({ page }) => {
      await page.route('**/licences.json', (route) =>
        route.fulfill({
          json: {
            packages: [{ name: LONG, version: LONG, licence: 'MIT', texts: [0], notices: [0] }],
            texts: [`${LONG} https://example.com/${LONG}\n    ${LONG}`],
          },
        }),
      );
      await page.goto('/settings/licences');
      const button = root(page).getByRole('button');
      await button.click();
      await expect(root(page).getByRole('heading', { name: 'Notice' })).toBeVisible();
      await fitsTheScreen(page, button);
      await noHorizontalScroll(page);
    });

    test('a list that cannot be loaded says so, and Try again loads it', async ({ page }) => {
      await page.route('**/licences.json', (route) => route.abort());
      await page.goto('/settings/licences');
      await expect(root(page).getByRole('alert')).toHaveText('Could not load the licences.');
      const retry = root(page).getByRole('button', { name: 'Try again' });
      await tabTo(page, retry);
      await expect(retry).toHaveCSS('outline-style', 'solid');
      await page.unroute('**/licences.json');
      await page.keyboard.press('Enter');
      await expect(entry(page, 'react')).toBeVisible();
      await expect(root(page).getByRole('button').first()).toBeFocused();
      await expect(root(page).getByRole('alert')).toHaveCount(0);
    });
  });
}

test.describe('touch', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

  test('entries open with a tap', async ({ page }) => {
    await page.goto('/settings/licences');
    await entry(page, 'react').tap();
    await expect(entry(page, 'react')).toHaveAttribute('aria-expanded', 'true');
    await expect(root(page)).toContainText('Permission is hereby granted');
    await noHorizontalScroll(page);
  });
});

const PRODUCTION = () => process.env.E2E_PROD_URL ?? 'http://localhost:4174';

/** The package of each source a map names. */
const packagesIn = (sources: string[]) =>
  sources.flatMap((source) => {
    const path = source.split('node_modules/');
    if (path.length < 2) return [];
    const [first, second] = path.at(-1)!.split('/');
    return [first!.startsWith('@') ? `${first}/${second}` : first!];
  });

async function productionFiles(request: APIRequestContext) {
  const text = async (path: string) => {
    const response = await request.get(`${PRODUCTION()}/${path}`);
    expect(response.ok(), path).toBe(true);
    return response.text();
  };
  const worker = await text('sw.js');
  const precached = [...worker.matchAll(/url:"([^"]+)"/g)].map((m) => m[1]!);
  const workbox = /workbox-[\w-]+/.exec(worker)![0] + '.js';
  return { text, worker, precached, workbox };
}

test.describe('production build', () => {
  test('everything in the bundle is listed, with a text', async ({ request }) => {
    const { text, precached, workbox } = await productionFiles(request);
    expect(precached).toContain('licences.json');
    const licences = JSON.parse(await text('licences.json')) as Licences;
    const listed = new Set(licences.packages.map((p) => p.name));

    // What the source maps say is in the code: the app, its workers and the service worker.
    const scripts = [...precached.filter((f) => /^assets\/.*\.js$/.test(f)), 'sw.js', workbox];
    const bundled = new Set<string>();
    for (const script of scripts) {
      const map = await request.get(`${PRODUCTION()}/${script}.map`);
      if (!map.ok()) continue;
      const type = map.headers()['content-type'] ?? '';
      if (!type.includes('html'))
        for (const name of packagesIn(((await map.json()) as { sources: string[] }).sources))
          bundled.add(name);
    }
    // Some of each part, so that the maps were really read.
    for (const name of ['react', '@sqlite.org/sqlite-wasm', 'zxing-wasm', 'fflate', 'workbox-core'])
      expect([...bundled]).toContain(name);
    expect([...bundled].filter((name) => !listed.has(name))).toEqual([]);

    // Every production dependency (fonts and the SQLite and ZXing WASM among them).
    expect(Object.keys(pkg.dependencies).filter((name) => !listed.has(name))).toEqual([]);
    for (const part of (await text(workbox)).matchAll(/workbox:([a-z-]+):/g))
      expect(listed).toContain(`workbox-${part[1]}`);
    for (const p of licences.packages) {
      expect(p.texts.length, p.name).toBeGreaterThan(0);
      for (const i of p.texts) expect(licences.texts[i], p.name).toBeTruthy();
    }

    // Nothing of it in the first script.
    const first = /src="\/(assets\/[^"]+\.js)"/.exec(await text('index.html'))![1]!;
    const initial = await text(first);
    expect(initial).not.toContain('licences.json');
    expect(initial).not.toContain('SIL OPEN FONT LICENSE');
  });
});

/** A disposable origin in front of the production server, so that it can really be disconnected. */
async function origin(production: string) {
  const upstream = new URL(production);
  const server = createServer((request, response) => {
    get({ hostname: upstream.hostname, port: upstream.port, path: request.url }, (answer) => {
      response.writeHead(answer.statusCode ?? 502, answer.headers);
      answer.pipe(response);
    }).on('error', () => response.destroy());
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Missing local port');
  return {
    url: `http://127.0.0.1:${address.port}`,
    async disconnect() {
      if (!server.listening) return;
      const closed = once(server, 'close');
      server.close();
      server.closeAllConnections();
      await closed;
    },
  };
}

test.describe('offline, production build', () => {
  test.use({ serviceWorkers: 'allow' });

  let app: Awaited<ReturnType<typeof origin>>;
  test.beforeEach(async ({ context }) => {
    test.slow(); // installing the worker takes long on a busy machine
    app = await origin(PRODUCTION());
    // Routing also turns the HTTP cache off, so only Cache Storage can answer once disconnected.
    await context.route('**/*', (route) =>
      new URL(route.request().url()).origin === app.url ? route.continue() : route.abort(),
    );
  });
  test.afterEach(() => app.disconnect());

  for (const vp of VIEWPORTS) {
    test(`the page never opened online is there offline, ${vp.name}`, async ({ page }) => {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      await page.goto(app.url + '/settings');
      await page.waitForFunction(() => !!navigator.serviceWorker.controller);
      await app.disconnect();

      await page.getByRole('link', { name: /^Third-party licences/ }).click();
      await expect(entry(page, 'react')).toBeVisible();
      await page.reload();
      await entry(page, 'react').click();
      await expect(root(page)).toContainText('Permission is hereby granted');
      await noHorizontalScroll(page);
    });
  }
});
