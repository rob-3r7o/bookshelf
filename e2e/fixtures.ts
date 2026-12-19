// Shared Playwright fixtures.
//
// WebKit: Playwright's default contexts are ephemeral, which WebKit treats like private
// browsing; there OPFS refuses sync access handles ("The operation failed for an unknown
// transient reason"), so the database can't open. Normal Safari profiles are persistent, so
// WebKit tests run in a fresh persistent profile per test instead.
import { test as base } from '@playwright/test';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

export { expect, type Locator, type Page } from '@playwright/test';

export const test = base.extend({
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
    },
    use,
  ) => {
    if (browserName !== 'webkit') {
      await use(context);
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
      await use(persistent);
    } finally {
      await persistent.close();
      await rm(dir, { recursive: true, force: true });
    }
  },
});
