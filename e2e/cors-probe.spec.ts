import { expect, test } from './fixtures';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';

test('OpenLibrary CORS probe @live', async ({ page }, testInfo) => {
  test.setTimeout(300_000);
  await page.goto('/#/dev/cors-probe');
  await expect(page.getByRole('heading', { name: 'OpenLibrary CORS probe' })).toBeVisible();
  await page.getByRole('button', { name: 'Run', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Copy as Markdown' })).toBeEnabled({
    timeout: 240_000,
  });
  const table = await page.locator('table').evaluate((element) => {
    const rows = [...element.querySelectorAll('tr')];
    return rows
      .map(
        (row) =>
          `| ${[...row.querySelectorAll('th,td')].map((cell) => (cell.textContent ?? '').replaceAll('|', '\\|').replaceAll('\n', ' ')).join(' | ')} |`,
      )
      .join('\n');
  });
  // The run's own output folder (test-output/results-<port> under E2E_PORT), so parallel runs do not share it.
  const outputDir = path.resolve(testInfo.project.outputDir);
  const file = path.join(outputDir, `cors-probe-${testInfo.project.name}.md`);
  await mkdir(outputDir, { recursive: true });
  await writeFile(file, `${table}\n`, 'utf8');
  await testInfo.attach(`cors-probe-${testInfo.project.name}.md`, {
    path: file,
    contentType: 'text/markdown',
  });
});
