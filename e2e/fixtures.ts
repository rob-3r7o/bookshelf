// Shared Playwright fixtures.
//
// WebKit: Playwright's default contexts are ephemeral, which WebKit treats like private
// browsing; there OPFS refuses sync access handles ("The operation failed for an unknown
// transient reason"), so the database can't open. Normal Safari profiles are persistent, so
// WebKit tests run in a fresh persistent profile per test instead.
import { expect, test as base, type BrowserContext } from '@playwright/test';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

export { expect, type Locator, type Page } from '@playwright/test';

/**
 * Specs start with an empty library, where `/` shows the welcome screen. This marks it as already
 * dismissed, as for anyone who has used the app; `test.use({ showWelcome: true })` leaves it on.
 */
export const dismissWelcome = (context: BrowserContext) =>
  context.addInitScript(() => {
    try {
      const key = 'bookshelf:pref:v1:WelcomeBloc';
      if (localStorage.getItem(key) === null) {
        localStorage.setItem(key, JSON.stringify({ show_welcome_screen: false }));
      }
    } catch {
      // Pages without storage, e.g. about:blank.
    }
  });

/**
 * Chromium's "Save as" window belongs to the system: a test can neither fill it in nor close it. So
 * the tests run as in a browser without one, where files are downloads. e2e/phase-12/save-as.spec.ts
 * puts its own window in its place.
 */
const withoutSaveWindow = (context: BrowserContext) =>
  context.addInitScript(() => {
    delete (window as { showSaveFilePicker?: unknown }).showSaveFilePicker;
  });

/**
 * What the site's Content-Security-Policy (public/_headers) stopped. The browsers only write it to the
 * console, and the app may go on without the picture or the answer; so each test looks at its end.
 */
export function stoppedByPolicy(context: BrowserContext): string[] {
  const stopped: string[] = [];
  context.on('console', (message) => {
    if (message.type() === 'error' && /content[ -]security[ -]policy/i.test(message.text()))
      stopped.push(message.text());
  });
  return stopped;
}

const QUITS_WITHIN_MS = 10_000;

/**
 * The end of a test's own browser. About once in thirty times WebKit's program does not quit for up to
 * half a minute, though its pages are closed (measured, 2026-12-30). The test is over by then, and
 * Playwright ends the program with its worker.
 */
export async function quit(context: BrowserContext, dir: string | null): Promise<void> {
  let late: ReturnType<typeof setTimeout> | undefined;
  await Promise.race([
    context.close(),
    new Promise((resolve) => (late = setTimeout(resolve, QUITS_WITHIN_MS))),
  ]);
  clearTimeout(late);
  // It may still write there; the system empties its folder for temporary files.
  if (dir) await rm(dir, { recursive: true, force: true, maxRetries: 5 }).catch(() => undefined);
}

export const test = base.extend<{ showWelcome: boolean }>({
  showWelcome: [false, { option: true }],
  context: async (
    {
      context,
      browserName,
      playwright,
      baseURL,
      viewport,
      screen,
      deviceScaleFactor,
      isMobile,
      hasTouch,
      userAgent,
      locale,
      timezoneId,
      colorScheme,
      reducedMotion,
      permissions,
      geolocation,
      extraHTTPHeaders,
      ignoreHTTPSErrors,
      javaScriptEnabled,
      bypassCSP,
      acceptDownloads,
      serviceWorkers,
      showWelcome,
    },
    use,
  ) => {
    if (browserName !== 'webkit') {
      await withoutSaveWindow(context);
      if (!showWelcome) await dismissWelcome(context);
      const stopped = stoppedByPolicy(context);
      await use(context);
      expect(stopped).toEqual([]);
      return;
    }
    const dir = await mkdtemp(join(tmpdir(), 'bookshelf-webkit-'));
    // The project's `use` options (device emulation, `test.use({ viewport })`) must reach the
    // persistent context too; it is created by hand, so Playwright does not apply them itself.
    const persistent = await playwright.webkit.launchPersistentContext(dir, {
      baseURL,
      viewport,
      screen,
      deviceScaleFactor,
      isMobile,
      hasTouch,
      userAgent,
      locale,
      timezoneId,
      colorScheme,
      reducedMotion,
      permissions,
      geolocation,
      extraHTTPHeaders,
      ignoreHTTPSErrors,
      javaScriptEnabled,
      bypassCSP,
      acceptDownloads,
      serviceWorkers,
    });
    try {
      if (!showWelcome) await dismissWelcome(persistent);
      const stopped = stoppedByPolicy(persistent);
      await use(persistent);
      expect(stopped).toEqual([]);
    } finally {
      await quit(persistent, dir);
    }
  },
});
