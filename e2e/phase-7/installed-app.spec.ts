// What the installed app offers outside its own window: icons, shortcuts, "Share to Bookshelf".
import { expect, test } from '../fixtures';

interface Manifest {
  icons: { src: string; type: string; sizes: string }[];
  shortcuts: { url: string }[];
  share_target: { action: string; params: Record<string, string> };
}

test('icons and shortcuts of the manifest exist', async ({ page, request }) => {
  const manifest = (await (await request.get('/manifest.webmanifest')).json()) as Manifest;
  await page.goto('/');
  const touch = await page.locator('link[rel="apple-touch-icon"]').getAttribute('href');
  for (const { src, type, sizes } of [
    ...manifest.icons,
    { src: touch!, type: 'image/png', sizes: '180x180' },
  ]) {
    const answer = await request.get(src);
    expect(answer.headers()['content-type'], src).toContain(type);
    if (sizes === 'any') continue;
    const size = await page.evaluate(async (url) => {
      const image = new Image();
      image.src = url;
      await image.decode();
      return `${image.naturalWidth}x${image.naturalHeight}`;
    }, src);
    expect(size, src).toBe(sizes);
  }
  for (const { url } of manifest.shortcuts) {
    await page.goto(url);
    await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible();
    await expect(page.getByText('This page does not exist.')).toHaveCount(0);
  }
});

test('a shared book fills the search, and Back does not return to the share', async ({
  page,
  request,
}) => {
  await page.route(/openlibrary\.org/, (route) => route.fulfill({ status: 404 }));
  const { share_target: share } = (await (
    await request.get('/manifest.webmanifest')
  ).json()) as Manifest;
  const open = (shared: Record<string, string>) =>
    page.goto(
      `${share.action}?${new URLSearchParams(
        Object.entries(shared).map(([name, value]) => [share.params[name]!, value]),
      ).toString()}`,
    );
  const field = page.getByTestId('ol-search-input');
  await page.goto('/');
  await open({ title: 'A Garden of Small Machines', url: 'https://shop.example/dp/0306406152' });
  await expect(field).toHaveValue('0306406152');
  await expect(page.getByRole('radio', { name: 'ISBN' })).toBeChecked();
  await page.goBack();
  await expect(page).toHaveURL(/\/$/);

  await open({ text: 'A Garden of Small Machines https://books.example/1' });
  await expect(field).toHaveValue('A Garden of Small Machines');
  await expect(page).toHaveURL(/\/add\/search\?/);
  await open({ url: 'https://books.example/1' });
  await expect(field).toHaveValue('');
});
