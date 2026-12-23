// P5B-1: the browser's language on the first visit, a switch in Settings that keeps the place and
// the focus, the choice after a reload, and other languages offline on the production build.
import { paths } from '../../src/ui/app-shell/routes';
import { expect, test, type Page } from '../fixtures';
import { origin } from '../helpers/origin';

const tile = (page: Page, name: RegExp) =>
  page.getByTestId('route-settings').getByRole('button', { name });
const lang = (page: Page) => page.locator('html').getAttribute('lang');

test('a switch shows at once, keeps the page and the focus, and lasts', async ({ page }) => {
  await page.goto(paths.settings);
  await tile(page, /^Language/).focus();
  await page.keyboard.press('Enter');
  const dialog = page.getByRole('dialog', { name: 'Select language' });
  await expect(dialog.getByRole('button', { name: 'System language' })).toBeFocused();
  await dialog.getByRole('button', { name: 'italiano', exact: true }).press('Enter');
  await expect(page.getByRole('heading', { name: 'Impostazioni', level: 1 })).toBeVisible();
  await expect(tile(page, /^Lingua/)).toBeFocused();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  expect(new URL(page.url()).pathname).toBe(paths.settings);
  expect(await lang(page)).toBe('it-IT');
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Impostazioni', level: 1 })).toBeVisible();
  await expect(tile(page, /^Lingua/)).toContainText('italiano');
});

test.describe('in a German browser', () => {
  test.use({ locale: 'de-AT' });
  test('the first visit is in German', async ({ page }) => {
    await page.goto(paths.settings);
    await expect(page.getByRole('heading', { name: 'Einstellungen', level: 1 })).toBeVisible();
    expect(await lang(page)).toBe('de-DE');
  });
});

test.describe('offline, production build', () => {
  test.use({ serviceWorkers: 'allow' });

  test('a language never used before is there, also after a reload', async ({ page, context }) => {
    test.slow(); // installing the worker takes long on a busy machine
    const app = await origin(process.env.E2E_PROD_URL ?? 'http://localhost:4174');
    try {
      // Routing also turns the HTTP cache off, so only Cache Storage can answer once disconnected.
      await context.route('**/*', (route) =>
        new URL(route.request().url()).origin === app.url ? route.continue() : route.abort(),
      );
      await page.goto(app.url + paths.settings);
      await page.waitForFunction(() => !!navigator.serviceWorker.controller);
      await app.disconnect();

      await tile(page, /^Language/).click();
      await page.getByRole('dialog').getByRole('button', { name: 'français', exact: true }).click();
      const title = page.getByRole('heading', { name: 'Paramètres', level: 1 });
      await expect(title).toBeVisible();
      await page.reload();
      await expect(title).toBeVisible();
    } finally {
      await app.disconnect();
    }
  });
});
