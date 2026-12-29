// The account page and the privacy page, with the server's answers (server/api.ts) played by the
// test: no Google, no Function.
import type { BrowserContext, Page, Route } from '@playwright/test';
import { expect, test } from '../fixtures';

// Or the service worker would answer /api/* before the test does.
test.use({ serviceWorkers: 'block' });

const EMAIL = 'ann.with.a.rather.long.address@example-of-a-long-domain.example.com';
const CODE = '12345678';

interface Server {
  /** Who the session is for. */
  account: string | null;
  /** The last sign-in is too old to delete the account with. */
  old: boolean;
  /** Where Google's page comes back to: this browser, or one that the app does not share. */
  returns: 'here' | 'elsewhere';
  asked: string[];
}

/**
 * Safari's engine keeps no `__Host-` cookie at this computer's http address (the live site is https),
 * so there the app is given a `document.cookie` of the test's own.
 */
const standInForCookies = (context: BrowserContext) =>
  context.addInitScript(() => {
    const key = 'test:cookie';
    Object.defineProperty(document, 'cookie', {
      get: () => sessionStorage.getItem(key) ?? '',
      set: (line: string) => {
        if (line.includes('Max-Age=0')) sessionStorage.removeItem(key);
        else sessionStorage.setItem(key, line.split(';')[0] ?? '');
      },
    });
  });

async function serve(
  context: BrowserContext,
  baseURL: string,
  more: Partial<Server> = {},
): Promise<Server> {
  const server: Server = {
    account: null,
    old: false,
    returns: 'here',
    asked: [],
    ...more,
  };
  const google = `${baseURL}/api/test-google`;
  const answer = (route: Route, status: number, body: object) =>
    route.fulfill({ status, json: body });

  await context.route('**/api/**', async (route) => {
    const path = new URL(route.request().url()).pathname;
    const sent = (route.request().postDataJSON() ?? {}) as {
      code?: string;
      handle?: string;
      accountId?: string;
      mark?: string;
      everywhere?: boolean;
    };
    server.asked.push(path.replace('/api/', ''));
    switch (path) {
      case '/api/auth/session':
        return answer(route, 200, { accountId: server.account });
      case '/api/auth/start':
        return answer(route, 200, { url: google, mark: 'K7QF' });
      case '/api/test-google': {
        // An installed iPhone app opens Google on top and keeps its own page: so does "204".
        if (server.returns === 'elsewhere') return route.fulfill({ status: 204 });
        server.account = 'a1';
        server.old = false;
        // As the server's answer would set it; written by the page, which all engines can do.
        const note = `__Host-bookshelf-who=a1.K7QF.${encodeURIComponent(EMAIL)}; Path=/; Secure`;
        return route.fulfill({
          contentType: 'text/html',
          body: `<script>document.cookie = ${JSON.stringify(note)};
location.replace('/settings/account');</script>`,
        });
      }
      case '/api/auth/code':
        if (sent.mark !== 'K7QF') return answer(route, 409, { error: 'displaced' });
        return sent.code === CODE
          ? answer(route, 200, { email: EMAIL, handle: 'h1' })
          : answer(route, 403, { error: 'wrong', left: 4 });
      case '/api/auth/confirm':
        if (sent.handle !== 'h1') return answer(route, 410, { error: 'over' });
        server.account = 'a1';
        server.old = false;
        return answer(route, 200, { accountId: 'a1' });
      case '/api/auth/sign-out':
        if (sent.accountId !== server.account)
          return answer(route, 409, { error: 'another-account' });
        server.account = null;
        return answer(route, 200, { accountId: null });
      case '/api/auth/delete-account':
        if (sent.accountId !== server.account)
          return answer(route, 409, { error: 'another-account' });
        if (server.old) return answer(route, 403, { error: 'sign-in-again' });
        server.account = null;
        return answer(route, 200, { accountId: null });
      default:
        return answer(route, 404, { error: 'not-found' });
    }
  });
  return server;
}

const title = (page: Page) => page.getByRole('heading', { level: 2 });
const google = (page: Page) => page.getByRole('button', { name: 'Sign in with Google' });
const note = (page: Page) => page.getByRole('note');
const onDevice = (page: Page, key: string) => page.evaluate((k) => localStorage.getItem(k), key);

async function expectNoHorizontalScroll(page: Page) {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
}

test('from Settings to Google and back, then out again', async ({
  page,
  context,
  baseURL,
  browserName,
}) => {
  if (browserName === 'webkit') await standInForCookies(context);
  const server = await serve(context, baseURL!);
  await page.goto('/settings');
  await page.getByRole('link', { name: 'Account' }).click();
  await expect(page).toHaveURL(/\/settings\/account$/);
  await expect(page.getByText(/An account is optional/)).toBeVisible();

  // With the keyboard alone.
  await google(page).focus();
  await page.keyboard.press('Enter');
  await expect(page.getByText(`Google account: ${EMAIL}`)).toBeVisible();
  await expect(page).toHaveURL(/\/settings\/account$/);
  expect(await onDevice(page, 'bookshelf:sign-in:v1')).toBeNull();
  // The server's note of who it is has been read and deleted.
  expect(await page.evaluate(() => document.cookie)).not.toContain('bookshelf-who');

  // And it is still known when the page is opened again.
  await page.reload();
  await expect(page.getByText(`Google account: ${EMAIL}`)).toBeVisible();

  await page.getByRole('button', { name: 'Sign out', exact: true }).focus();
  await page.keyboard.press('Enter');
  await expect(note(page)).toHaveText(/You are signed out\. Your books are still on this device\./);
  await expect(google(page)).toBeVisible();
  expect(await onDevice(page, 'bookshelf:account:v1')).toBeNull();
  expect(server.asked).toContain('auth/sign-out');
});

test('follows what another tab does with the account', async ({ page, context, baseURL }) => {
  const server = await serve(context, baseURL!, { account: 'a1' });
  await page.goto('/settings/account');
  await expect(title(page)).toHaveText('You are signed in');
  // The second tab cannot open the library, but it is the same site: it signs out.
  const other = await context.newPage();
  await other.goto('/settings/privacy');
  server.account = null;
  await other.evaluate(() => localStorage.removeItem('bookshelf:account:v1'));
  await expect(title(page)).toHaveText('You are not signed in');
  await expect(google(page)).toBeVisible();
});

test('in an installed app: the code, also after the app was opened again', async ({
  page,
  context,
  baseURL,
}) => {
  await serve(context, baseURL!, { returns: 'elsewhere' });
  await page.goto('/settings/account');
  await google(page).click();
  await expect(title(page)).toHaveText('Waiting for the code');
  await expect(title(page)).toBeFocused();

  await page.reload();
  await expect(title(page)).toHaveText('Waiting for the code');
  await expect(page.getByText('The page with the code shows the same mark: K7QF')).toBeVisible();

  const field = page.getByRole('textbox', { name: '8-digit code' });
  await expect(field).toHaveAttribute('inputmode', 'numeric');
  await field.fill('0000 0000');
  await field.press('Enter');
  await expect(page.getByText('That is not the code. Tries left: 4').first()).toBeVisible();
  await expect(field).toBeFocused();
  await field.fill('1234 5678');
  await field.press('Enter');
  await expect(title(page)).toHaveText(`Sign in as ${EMAIL}?`);
  await expect(title(page)).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(page.getByRole('button', { name: 'Yes, sign in' })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(title(page)).toHaveText('You are signed in');
  await expect(page.getByText(`Google account: ${EMAIL}`)).toBeVisible();
});

test('a restarted app opens on the field for the code, once', async ({
  page,
  context,
  baseURL,
}) => {
  await serve(context, baseURL!, { returns: 'elsewhere' });
  await page.goto('/settings/account');
  await google(page).click();
  await expect(title(page)).toHaveText('Waiting for the code');
  await page.close();

  // Another address is left alone.
  const trash = await context.newPage();
  await trash.goto('/trash');
  await expect(trash.getByRole('heading', { level: 1 })).toBeVisible();
  await expect(trash).toHaveURL(/\/trash$/);
  await trash.close();

  // iOS opens the app again where its manifest says: at `/`.
  const app = await context.newPage();
  await app.goto('/');
  await expect(app).toHaveURL(/\/settings\/account$/);
  await expect(app.getByRole('textbox', { name: '8-digit code' })).toBeVisible();

  await app.goto('/');
  await expect(app.getByTestId('book-count')).toBeVisible();
  await expect(app).toHaveURL(/\/$/);
});

test('deletes the account after a fresh sign-in', async ({
  page,
  context,
  baseURL,
  browserName,
}) => {
  if (browserName === 'webkit') await standInForCookies(context);
  const server = await serve(context, baseURL!, { account: 'a1', old: true });
  await page.goto('/settings/account');
  const opener = page.getByRole('button', { name: 'Delete account' });
  const dialog = page.getByRole('dialog', { name: 'Delete the account?' });

  await opener.click();
  await expect(dialog).toContainText('The books on this device stay.');
  await expect(dialog.getByRole('button', { name: 'Cancel' })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await expect(opener).toBeFocused();
  expect(server.asked).not.toContain('auth/delete-account');

  await opener.click();
  await dialog.getByRole('button', { name: 'Delete account' }).click();
  await expect(note(page)).toContainText('more than 10 minutes old');
  await page.getByRole('button', { name: 'Sign in again' }).click();
  await expect(page.getByText(`Google account: ${EMAIL}`)).toBeVisible();

  // Another tab has signed in somebody else meanwhile.
  server.account = 'a2';
  await opener.click();
  await dialog.getByRole('button', { name: 'Delete account' }).click();
  await expect(note(page)).toContainText('this browser is now signed in to another account');
  await expect(page.getByText(/Google account:/)).toHaveCount(0);

  await opener.click();
  await dialog.getByRole('button', { name: 'Delete account' }).click();
  await expect(note(page)).toContainText('Your account has been deleted.');
  await expect(google(page)).toBeVisible();
});

test('without a server part the page says so, and the app goes on', async ({ page }) => {
  // The preview server has no /api: it answers with the app's page.
  await page.goto('/settings/account');
  await expect(note(page)).toContainText('not available right now');
  await google(page).click();
  await expect(note(page)).toContainText('not available right now');
  await expect(page).toHaveURL(/\/settings\/account$/);
  await page.goto('/');
  await expect(page.getByTestId('book-count')).toBeVisible();
});

test.describe('the privacy page', () => {
  // As Google sees it: a first visit, nothing stored.
  test.use({ showWelcome: true });

  test('has an address of its own, also beside an open app', async ({ page, context }) => {
    await page.goto('/settings/privacy');
    const bar = page.getByRole('heading', { level: 1, name: 'Privacy' });
    await expect(bar).toBeVisible();
    await expect(page.getByRole('heading', { level: 2, name: 'Contact' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Issues of Bookshelf on GitHub' })).toHaveAttribute(
      'href',
      'https://github.com/rob-3r7o/bookshelf/issues',
    );
    expect(await page.locator('body').innerText()).not.toMatch(/\S+@\S+\.\w/);

    // A second tab cannot open the library, and still shows the page.
    const second = await context.newPage();
    await second.goto('/settings/privacy');
    await expect(second.getByRole('heading', { level: 1, name: 'Privacy' })).toBeVisible();
    await expect(second.getByRole('heading', { level: 2, name: 'Contact' })).toBeVisible();
  });
});

for (const [width, size] of [
  [320, '100%'],
  [320, '200%'],
  [360, '100%'],
  [1280, '200%'],
] as const) {
  test.describe(`${width} px, text ${size}`, () => {
    test.use({ viewport: { width, height: 800 } });

    test('nothing runs off the side', async ({ page, context, baseURL }) => {
      const server = await serve(context, baseURL!, { returns: 'elsewhere' });
      const large = () => page.evaluate((s) => (document.documentElement.style.fontSize = s), size);
      const fits = async () => {
        await large();
        await expectNoHorizontalScroll(page);
      };
      await page.goto('/settings/account');
      await expect(google(page)).toBeVisible();
      await fits();
      await google(page).click();
      await expect(page.getByRole('textbox')).toBeVisible();
      await fits();
      await page.getByRole('textbox').fill(CODE);
      await page.getByRole('textbox').press('Enter');
      await expect(title(page)).toContainText('Sign in as');
      await fits();
      await page.getByRole('button', { name: 'Yes, sign in' }).click();
      await expect(title(page)).toHaveText('You are signed in');
      await fits();
      server.old = true;
      await page.getByRole('button', { name: 'Delete account' }).click();
      const dialog = page.getByRole('dialog');
      await expect(dialog).toBeVisible();
      await fits();
      await dialog.getByRole('button', { name: 'Delete account' }).click();
      await expect(note(page)).toBeVisible();
      await fits();
      await page.getByRole('link', { name: 'How Bookshelf handles your data' }).click();
      await expect(page.getByRole('heading', { level: 1, name: 'Privacy' })).toBeVisible();
      await fits();
    });
  });
}
