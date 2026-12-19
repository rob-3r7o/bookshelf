import { createHash } from 'node:crypto';
import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { describe, expect, it } from 'vitest';
import { currentCoverGeneration } from '../../src/core/helpers/backup/backup-general';
import { parseBackup, restoreBackup } from '../../src/core/helpers/backup/backup-import';
import { memoryLibrary } from '../helpers/library';

// scripts/make-synthetic-library.mjs has no type declarations; load it through a variable URL.
interface Generated {
  bytes: Uint8Array;
  stats: { books: number; deleted: number; covers: number; tagged: number; statuses: number[] };
}
interface Generator {
  generateSyntheticLibrary(opts?: {
    count?: number;
    seed?: number;
    realCovers?: Uint8Array[] | null;
    onlyStatus?: number | null;
    noDeleted?: boolean;
  }): Generated;
}
const script = path.resolve(import.meta.dirname, '../../scripts/make-synthetic-library.mjs');
const load = () => import(/* @vite-ignore */ pathToFileURL(script).href) as Promise<Generator>;

const DEFAULT_50_SHA256 = 'be67b454e888c5e4b198647804590a6cec2ed56014af46aac8f50fbabba0ac28';

describe('synthetic large library (P2-12)', () => {
  it('is deterministic', async () => {
    const { generateSyntheticLibrary } = await load();
    const a = generateSyntheticLibrary({ count: 50 }).bytes;
    const b = generateSyntheticLibrary({ count: 50 }).bytes;
    const c = generateSyntheticLibrary({ count: 50, seed: 2 }).bytes;
    expect(Buffer.from(a).equals(Buffer.from(b))).toBe(true);
    expect(Buffer.from(a).equals(Buffer.from(c))).toBe(false);
  });

  it('can make a library whose one list shows every book (onlyStatus, noDeleted)', async () => {
    const { generateSyntheticLibrary } = await load();
    const { bytes, stats } = generateSyntheticLibrary({
      count: 200,
      onlyStatus: 0,
      noDeleted: true,
    });
    expect(stats.books).toBe(200);
    expect(stats.deleted).toBe(0);
    expect(stats.statuses).toEqual([200, 0, 0, 0]);
    const parsed = parseBackup(bytes);
    expect(parsed.books).toHaveLength(200);
    expect(parsed.books.every((b) => b.status === 0 && !b.deleted)).toBe(true);
    // The default library is unchanged by the options existing.
    const plain = generateSyntheticLibrary({ count: 50 });
    expect(plain.stats.deleted).toBeGreaterThan(0);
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

  it('default mode output is unchanged (hash of N=50, seed 1)', async () => {
    const { generateSyntheticLibrary } = await load();
    const { bytes } = generateSyntheticLibrary({ count: 50 });
    // Recorded before --real-covers was added; a change here means the default library changed.
    expect(createHash('sha256').update(bytes).digest('hex')).toBe(DEFAULT_50_SHA256);
  });

  it('--real-covers: restores 1024 px covers byte-exact, with a per-book comment segment', async () => {
    const { generateSyntheticLibrary } = await load();
    const dir = path.resolve(import.meta.dirname, '../fixtures/perf');
    const names = (await readdir(dir)).filter((n) => /\.jpe?g$/i.test(n)).sort();
    expect(names.length).toBeGreaterThanOrEqual(2);
    const fixtures = await Promise.all(
      names.map(async (n) => new Uint8Array(await readFile(path.join(dir, n)))),
    );
    const { bytes, stats } = generateSyntheticLibrary({ count: 20, realCovers: fixtures });
    expect(stats.covers).toBeGreaterThan(4);

    // Same books with or without real covers (covers do not consume the random stream).
    const plain = parseBackup(generateSyntheticLibrary({ count: 20 }).bytes);
    const parsed = parseBackup(bytes);
    expect(parsed.skipped).toEqual([]);
    expect(parsed.books.map((b) => [b.id, b.title, b.hasCover])).toEqual(
      plain.books.map((b) => [b.id, b.title, b.hasCover]),
    );

    const lib = await memoryLibrary();
    const report = await restoreBackup(lib, bytes, { skipSafetyCopy: true });
    expect(report.covers).toBe(stats.covers);
    const stored = lib.covers.files.get(await currentCoverGeneration(lib.db));
    expect(stored?.size).toBe(stats.covers);
    const seen = new Set<string>();
    let n = 0;
    for (const [key, got] of stored ?? []) {
      const id = Number.parseInt(key, 10); // "<id>.jpg"
      // Byte-exact against what was written into the backup...
      expect(Buffer.from(got).equals(Buffer.from(parsed.covers.get(id) ?? []))).toBe(true);
      // ...and equal to a fixture with only the COM segment (FF FE, length, text) inserted after SOI.
      const text = `bookshelf synthetic cover ${id}`;
      const comLen = 4 + text.length;
      expect(Buffer.from(got.subarray(2, 6)).readUInt16BE(0)).toBe(0xfffe);
      expect(Buffer.from(got.subarray(6, 6 + text.length)).toString('latin1')).toBe(text);
      const stripped = Buffer.concat([got.subarray(0, 2), got.subarray(2 + comLen)]);
      expect(fixtures.some((f) => stripped.equals(f))).toBe(true);
      expect(got.length).toBeGreaterThan(50_000);
      seen.add(createHash('sha256').update(got).digest('hex'));
      n++;
    }
    expect(seen.size).toBe(n); // every book's bytes differ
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
