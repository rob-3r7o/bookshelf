// Synthetic libraries for e2e specs: a backup zip built in Node and restored through the
// dev-build test hook.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { strToU8, zipSync } from 'fflate';
import type { Page } from '@playwright/test';

/** The committed 1024 px sample covers (generated art); index 1..4. */
export const sampleCover = (n: 1 | 2 | 3 | 4 = 1): Buffer =>
  readFileSync(join('tests', 'fixtures', 'perf', `cover-${n}.jpg`));
export const SAMPLE_BLUR_HASH = 'LEHV6nWB2yk8pyo0adR*.7kCMdnj';

export interface BookSpec {
  id: number;
  title: string;
  /** 0 read, 1 in progress, 2 for later, 3 unfinished. */
  status: number;
  favourite?: boolean;
  /** `book_type`. */
  format?: 'paperback' | 'hardcover' | 'ebook' | 'audiobook';
  tags?: string[];
  /** Finish year of the one reading (read books). */
  finishYear?: number;
  pages?: number;
  /** Default `Author <id>`. */
  author?: string;
  subtitle?: string;
  publisher?: string;
  description?: string;
  /** Soft-deleted (in the trash). */
  deleted?: boolean;
  /** Gives the book a cover (the sample JPEG with that number, default 1) and a blurhash. */
  cover?: 1 | 2 | 3 | 4;
  /** A cover of the test's own making, instead of a sample one. */
  picture?: Buffer;
  /** Overrides the cover's blurhash; `null` = a cover without a hash (v3 restore, Phase 2 edit). */
  blurHash?: string | null;
  /** Day the reading of a book in progress began, `YYYY-MM-DD`. */
  started?: string;
  /** Anything else of the book's JSON, such as `bs_series`. */
  extra?: Record<string, unknown>;
}

function bookJson(b: BookSpec) {
  const start =
    b.finishYear !== undefined
      ? `${b.finishYear}-01-01T00:00:00.000`
      : b.started
        ? `${b.started}T00:00:00.000`
        : '';
  const finish = b.finishYear !== undefined ? `${b.finishYear}-01-09T00:00:00.000` : '';
  return {
    id: b.id,
    title: b.title,
    subtitle: b.subtitle ?? null,
    author: b.author ?? `Author ${b.id}`,
    description: b.description ?? null,
    status: b.status,
    rating: b.status === 0 ? 40 : null,
    favourite: b.favourite ? 1 : 0,
    deleted: b.deleted ? 1 : 0,
    pages: b.pages ?? 100,
    publisher: b.publisher ?? null,
    publication_year: null,
    isbn: null,
    olid: null,
    tags: b.tags && b.tags.length > 0 ? b.tags.join('|||||') : null,
    my_review: null,
    notes: null,
    blur_hash:
      b.blurHash !== undefined ? b.blurHash : b.cover || b.picture ? SAMPLE_BLUR_HASH : null,
    has_cover: b.cover || b.picture ? 1 : 0,
    book_type: b.format ?? 'paperback',
    readings: start ? `${start}|${finish}|` : '',
    date_added: '2026-01-01T00:00:00',
    date_modified: '2026-01-01T00:00:00',
    ...b.extra,
  };
}

export function backupOf(books: BookSpec[]): Buffer {
  const files: Record<string, Uint8Array> = {
    'books.backup': strToU8(books.map((b) => JSON.stringify(bookJson(b))).join('@@@@@')),
    'challenges.backup': strToU8(JSON.stringify({ year: 2026, books: 3, pages: null })),
    'info.txt': strToU8('App version: test\nBackup version: 5'),
  };
  for (const b of books) {
    const picture = b.picture ?? (b.cover ? sampleCover(b.cover) : undefined);
    if (picture) files[`${b.id}.jpg`] = picture;
  }
  return Buffer.from(zipSync(files));
}

/** Opens the app and replaces the library with `books` (dev build only). */
export async function restoreLibrary(page: Page, books: BookSpec[]): Promise<void> {
  await page.goto('/');
  await page.waitForFunction(() => window.__bookshelf !== undefined);
  await page.evaluate(([name, b64]) => window.__bookshelf!.restoreFileBase64(name, b64), [
    'filters.backup',
    backupOf(books).toString('base64'),
  ] as const);
}
