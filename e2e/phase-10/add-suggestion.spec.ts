// P10-5: the filled form of a suggestion of Discover (plans/phase-10.md contract 9) with Apple's
// picture and lookup mocked; the real network is never reached. The pages that lead here have their
// own specs.
import { expect, test, type Page } from '../fixtures';
import { sampleCover } from '../helpers/library';

// The app's service worker would carry the cross-origin requests past `page.route` in WebKit.
test.use({ serviceWorkers: 'block' });

const CORS = { 'access-control-allow-origin': '*' };
const PATH = 'Publication/v4/aa/bb/cc/9004/cover.jpg';
const SUGGESTION =
  '/book/new?status=read&title=Paper%20Boats&author=Lucia%20Ferri&publisher=Example%20House' +
  `&format=paperback&from=discover&series=Boats&number=2.5&image=${encodeURIComponent(PATH)}` +
  '&apple=9004';
/** As Apple answers: JSON with a script's type, and HTML inside. */
const LOOKUP = `\n\n{"resultCount":1,"results":[${JSON.stringify({
  kind: 'ebook',
  description:
    '<b>A tale of <i>boats</i></b><br /><br />\n     Ada folds one&#xa0;more.<br />It floats.',
})}]}\n\n`;
const TEXT = 'A tale of boats\n\nAda folds one more.\nIt floats.';

interface Mock {
  pictures: string[];
  lookups: string[];
  offline: boolean;
}

async function mockApple(page: Page): Promise<Mock> {
  const mock: Mock = { pictures: [], lookups: [], offline: false };
  await page.route('https://is1-ssl.mzstatic.com/**', (route) => {
    mock.pictures.push(route.request().url());
    return mock.offline
      ? route.abort('internetdisconnected')
      : route.fulfill({
          status: 200,
          contentType: 'image/jpeg',
          headers: CORS,
          body: sampleCover(2),
        });
  });
  await page.route('https://itunes.apple.com/**', (route) => {
    mock.lookups.push(route.request().url());
    return mock.offline
      ? route.abort('internetdisconnected')
      : route.fulfill({
          status: 200,
          contentType: 'text/javascript; charset=utf-8',
          headers: CORS,
          body: LOOKUP,
        });
  });
  return mock;
}

const input = (page: Page, testId: string) =>
  page.getByTestId(testId).locator('input, textarea').first();
const form = (page: Page) => page.getByTestId('book-form');

test('the form has Apple’s cover, the series and the description as plain text', async ({
  page,
}) => {
  const mock = await mockApple(page);
  await page.goto('/');
  for (const visit of ['entry', 'reload']) {
    if (visit === 'entry') await page.goto(SUGGESTION);
    else await page.reload();
    await expect(input(page, 'field-title')).toHaveValue('Paper Boats');
    await expect(input(page, 'field-series')).toHaveValue('Boats');
    await expect(input(page, 'field-series-number')).toHaveValue('2.5');
    await expect(input(page, 'field-publisher')).toHaveValue('Example House');
    await expect(page.getByRole('radio', { name: 'Finished', exact: true })).toBeChecked();
    await expect(form(page).getByTestId('cover-image')).toBeVisible();
    await expect(input(page, 'field-description')).toHaveValue(TEXT);
  }
  expect(mock.pictures).toEqual(
    Array(2).fill(`https://is1-ssl.mzstatic.com/image/thumb/${PATH}/600x900bb.jpg`),
  );
  // No country is chosen: the browser's, which is the United States here.
  expect(mock.lookups).toEqual(Array(2).fill('https://itunes.apple.com/lookup?id=9004&country=us'));

  await page.getByTestId('save-button').click();
  await expect(page.getByTestId('book-screen')).toBeVisible();
  await expect(page.getByTestId('cover-view').getByTestId('cover-image')).toBeVisible();
  await expect(page.getByTestId('book-screen')).toContainText('A tale of boats');
});

test('offline the form stays, says that the cover failed and saves without it', async ({
  page,
}) => {
  const mock = await mockApple(page);
  mock.offline = true;
  await page.goto('/');
  await page.goto(SUGGESTION);
  await expect(input(page, 'field-title')).toHaveValue('Paper Boats');
  await expect(
    page.getByText('The cover could not be downloaded. You can still add one yourself.'),
  ).toBeVisible();
  await expect(page.getByTestId('cover-add')).toBeVisible();
  await expect(input(page, 'field-description')).toHaveValue('');
  await page.getByTestId('save-button').click();
  await expect(page.getByTestId('book-screen')).toBeVisible();
});
