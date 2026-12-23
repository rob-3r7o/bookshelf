// node scripts/icons.mjs: draws the PNG icons from public/icon.svg, for home screens that do not
// take an SVG. Run it again after changing the drawing.
import { readFileSync } from 'node:fs';
import process from 'node:process';
import { chromium } from '@playwright/test';

const svg = readFileSync('public/icon.svg', 'utf8');
/** Edge to edge: iOS and Android cut the corners themselves. The book is inside their safe zone. */
const full = svg.replace(' rx="12"', '');
if (full === svg) {
  process.stderr.write('public/icon.svg: the rounded background was not found\n');
  process.exit(1);
}
const browser = await chromium.launch();
for (const [name, source, size] of [
  ['icon-192.png', svg, 192],
  ['icon-512.png', svg, 512],
  ['icon-maskable-512.png', full, 512],
  ['apple-touch-icon.png', full, 180],
]) {
  const page = await browser.newPage({ viewport: { width: size, height: size } });
  await page.setContent(
    `<style>body{margin:0}svg{display:block;width:${size}px;height:${size}px}</style>${source}`,
  );
  await page.screenshot({ path: `public/${name}`, omitBackground: true });
  await page.close();
}
await browser.close();
