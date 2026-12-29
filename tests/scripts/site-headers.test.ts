import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { headersOfEveryPage } from '../../scripts/site-headers';

const root = join(import.meta.dirname, '../..');
const policy = headersOfEveryPage()['Content-Security-Policy'] ?? '';

test('the headers of one path are not those of every page', () => {
  expect(headersOfEveryPage('/sw.js\n  A: 1\n\n# note\n/*\n  B: x: y\n')).toEqual({ B: 'x: y' });
});

test('the policy allows exactly the inline scripts of index.html', () => {
  const html = readFileSync(join(root, 'index.html'), 'utf8');
  const hashes = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(
    ([, code]) =>
      `'sha256-${createHash('sha256')
        .update(code ?? '')
        .digest('base64')}'`,
  );
  expect(hashes).toHaveLength(1);
  expect(policy.match(/'sha256-[^']+'/g)).toEqual(hashes);
});

test('no script from elsewhere and no eval', () => {
  const scripts = policy.split('; ').find((part) => part.startsWith('script-src')) ?? '';
  expect(scripts).not.toMatch(/https?:|\*|'unsafe-inline'|'unsafe-eval'/);
});

test('Cloudflare takes lines of up to 2,000 characters', () => {
  const lines = readFileSync(join(root, 'public/_headers'), 'utf8').split('\n');
  expect(Math.max(...lines.map((line) => line.length))).toBeLessThanOrEqual(2000);
});
