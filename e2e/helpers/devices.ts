// Two devices of one reader, and the site's own server code (server/, sync-worker/) behind
// /api/ in the test's process: no Google, no Cloudflare. As tests/logic/sync/site.ts, for browsers.
import type { BrowserContext, Page } from '@playwright/test';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { answer, type Env } from '../../server/api';
import { DirectoryCore } from '../../sync-worker/directory-core';
import { NodeLibrary } from '../../tests/server/node-library';
import { nodeSql } from '../../tests/server/node-sql';
import { dismissWelcome, expect, stoppedByPolicy, test as base } from '../fixtures';
import { restoreLibrary, type BookSpec } from './library';

const SITE = 'https://books.example';
const ACCOUNT_KEY = 'bookshelf:account:v1';

export interface Site {
  /** What happens to a request on its way; `unanswered`: it arrives, and its answer is lost. */
  wire: (path: string, method: string) => 'ok' | 'lost' | 'unanswered';
  /** The server has done it, and the answer is kept back until this resolves; for a reload meanwhile. */
  hold: (path: string, method: string) => Promise<void> | undefined;
  /** Every request to the syncing part, as "PUT copy". */
  requests: string[];
  /** Signs a device in and answers it from here on; gives the account's number. */
  serve: (context: BrowserContext, person?: string) => Promise<string>;
}

export function startSite(): Site {
  const directory = new DirectoryCore(nodeSql().sql, Date.now);
  const libraries = new Map<string, NodeLibrary>();
  const env: Env = {
    DIRECTORY: { getByName: () => directory },
    LIBRARY: {
      getByName(name) {
        const library = libraries.get(name) ?? new NodeLibrary(nodeSql().sql, Date.now);
        libraries.set(name, library);
        return library;
      },
    },
    SITE_ORIGIN: SITE,
    GOOGLE_CLIENT_ID: 'client',
    GOOGLE_CLIENT_SECRET: 'secret',
    SIGN_IN: 'everyone',
  };
  const site: Site = {
    wire: () => 'ok',
    hold: () => undefined,
    requests: [],
    async serve(context, person = 'ann') {
      const token = crypto.randomUUID().padEnd(43, '-');
      const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token));
      const signedIn = directory.signIn(person, Buffer.from(digest).toString('base64url'), 200);
      if (signedIn === 'full') throw new Error('full');
      await context.unroute('**/api/**');
      await context.route('**/api/**', async (route) => {
        const request = route.request();
        const method = request.method();
        const path = new URL(request.url()).pathname;
        if (path.startsWith('/api/sync/'))
          site.requests.push(`${method} ${path.replace('/api/sync/', '')}`);
        const wire = site.wire(path, method);
        if (wire === 'lost') return route.abort('internetdisconnected');
        const headers = new Headers();
        for (const [name, value] of Object.entries(await request.allHeaders()))
          if (!name.startsWith(':') && !/^(host|cookie|origin|content-length)$/i.test(name))
            headers.set(name, value);
        // Safari's engine keeps no `__Host-` cookie at this computer's http address.
        headers.set('Cookie', `__Host-bookshelf-session=${token}`);
        if (method !== 'GET') headers.set('Origin', SITE);
        const sent = request.postDataBuffer();
        const response = await answer(
          new Request(SITE + path + new URL(request.url()).search, {
            method,
            headers,
            body: sent && new Uint8Array(sent),
          }),
          env,
        );
        if (wire === 'unanswered') return route.abort('connectionreset');
        const held = site.hold(path, method);
        await held;
        const answered = route.fulfill({
          status: response.status,
          headers: Object.fromEntries([...response.headers].filter(([k]) => k !== 'set-cookie')),
          body: Buffer.from(await response.arrayBuffer()),
        });
        // Who asked can be gone by now.
        await (held ? answered.catch(() => undefined) : answered);
      });
      return signedIn.accountId;
    },
  };
  return site;
}

/** `other`: a second browser, which shares nothing with the first. */
export const test = base.extend<{ site: Site; other: BrowserContext }>({
  // Or the service worker would answer /api/* before the test does.
  serviceWorkers: 'block',
  // eslint-disable-next-line no-empty-pattern
  site: async ({}, use) => use(startSite()),
  other: async ({ browser, browserName, playwright, baseURL, viewport }, use) => {
    const options = { baseURL, viewport, serviceWorkers: 'block' } as const;
    // e2e/fixtures.ts says why Safari's engine gets a folder.
    const dir = browserName === 'webkit' ? await mkdtemp(join(tmpdir(), 'bookshelf-other-')) : null;
    const context = dir
      ? await playwright.webkit.launchPersistentContext(dir, options)
      : await browser.newContext(options);
    try {
      await dismissWelcome(context);
      const stopped = stoppedByPolicy(context);
      await use(context);
      expect(stopped).toEqual([]);
    } finally {
      await context.close();
      if (dir) await rm(dir, { recursive: true, force: true });
    }
  },
});

export const openAccount = async (page: Page) => {
  await page.goto('/settings/account');
  await expect(page.getByTestId('syncing')).toBeVisible();
};

/** A device with these books (none: as it was installed), signed in, on the account page. */
export async function device(
  site: Site,
  context: BrowserContext,
  books: BookSpec[],
  person?: string,
): Promise<Page> {
  const accountId = await site.serve(context, person);
  const page = await context.newPage();
  // A backup without books still has a reading goal.
  if (books.length > 0) await restoreLibrary(page, books);
  else await page.goto('/');
  await page.evaluate(([key, kept]) => localStorage.setItem(key, kept), [
    ACCOUNT_KEY,
    JSON.stringify({ accountId, email: 'ann@example.com' }),
  ] as const);
  await openAccount(page);
  return page;
}
