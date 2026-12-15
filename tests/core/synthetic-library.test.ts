import { createHash } from 'node:crypto';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { describe, expect, it } from 'vitest';
import { parseBackup, restoreBackup } from '../../src/core/helpers/backup/backup-import';
import { memoryLibrary } from '../helpers/library';

// scripts/make-synthetic-library.mjs has no type declarations; load it through a variable URL.
interface Generated {
  bytes: Uint8Array;
  stats: { books: number; deleted: number; covers: number; tagged: number; statuses: number[] };
}
interface Generator {
  generateSyntheticLibrary(opts?: { count?: number; seed?: number }): Generated;
}
const script = path.resolve(import.meta.dirname, '../../scripts/make-synthetic-library.mjs');
const load = () => import(/* @vite-ignore */ pathToFileURL(script).href) as Promise<Generator>;

describe('synthetic large library (P2-12)', () => {
  it('is deterministic', async () => {
    const { generateSyntheticLibrary } = await load();
    const a = generateSyntheticLibrary({ count: 50 }).bytes;
    const b = generateSyntheticLibrary({ count: 50 }).bytes;
    const c = generateSyntheticLibrary({ count: 50, seed: 2 }).bytes;
    expect(Buffer.from(a).equals(Buffer.from(b))).toBe(true);
    expect(Buffer.from(a).equals(Buffer.from(c))).toBe(false);
  });

  it('writes a valid v5 backup that parses and restores with no skipped entries', async () => {
    const { generateSyntheticLibrary } = await load();
    const dir = await mkdtemp(path.join(os.tmpdir(), 'bookshelf-synthetic-'));
    try {
      // Through a file, like the CLI does.
      const out = path.join(dir, 'library.backup');
      const { bytes, stats } = generateSyntheticLibrary({ count: 50 });
      await writeFile(out, bytes);
      const parsed = parseBackup(new Uint8Array(await readFile(out)));
      expect(parsed.skipped).toEqual([]);
      expect(parsed.books).toHaveLength(50);
      expect(parsed.covers.size).toBe(stats.covers);
      expect(parsed.coversMissing).toEqual([]);
      expect(parsed.uuidsRegenerated).toBe(0);

      const lib = await memoryLibrary();
      const report = await restoreBackup(lib, new Uint8Array(await readFile(out)), {
        skipSafetyCopy: true,
      });
      expect(report.books).toBe(50);
      expect(report.covers).toBe(stats.covers);
      expect(report.skipped).toEqual([]);
      const rows = lib.sql.select('SELECT COUNT(*) AS n FROM booksTable');
      expect(rows[0]).toMatchObject({ n: 50 });
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it('covers the variety the UI tests need at a larger size', async () => {
    const { generateSyntheticLibrary } = await load();
    const { stats, bytes } = generateSyntheticLibrary({ count: 400 });
    expect(stats.statuses.every((n) => n > 0)).toBe(true);
    expect(stats.deleted).toBeGreaterThan(0);
    expect(stats.tagged).toBeGreaterThan(0);
    expect(stats.tagged).toBeLessThan(400);
    const parsed = parseBackup(bytes);
    expect(parsed.skipped).toEqual([]);
    const titles = parsed.books.map((b) => b.title ?? '');
    expect(Math.max(...titles.map((t) => t.length))).toBeLessThanOrEqual(255);
    expect(new Set(parsed.books.map((b) => b.rating)).size).toBeGreaterThan(5);
    expect(parsed.books.some((b) => b.rating === null)).toBe(true);
    expect(parsed.books.some((b) => b.publisher === null)).toBe(true);
    expect(parsed.books.some((b) => b.publicationYear === null)).toBe(true);
    expect(parsed.books.some((b) => b.readings.length === 0)).toBe(true);
    expect(Math.max(...parsed.books.map((b) => b.readings.length))).toBeGreaterThanOrEqual(2);
    expect(titles.some((t) => /[^ -~]/.test(t))).toBe(true);
  });
});

describe('time-zone independence (review)', () => {
  it('generates the same bytes whatever the time zone (zip mtime is local DOS time)', async () => {
    const { generateSyntheticLibrary } = await load();
    const original = process.env.TZ;
    const hashes = new Set<string>();
    try {
      for (const tz of ['UTC', 'Asia/Tokyo', 'America/Los_Angeles']) {
        process.env.TZ = tz;
        hashes.add(
          createHash('sha256')
            .update(generateSyntheticLibrary({ count: 30, seed: 7 }).bytes)
            .digest('hex'),
        );
      }
    } finally {
      process.env.TZ = original;
    }
    expect(hashes.size).toBe(1);
  });
});
