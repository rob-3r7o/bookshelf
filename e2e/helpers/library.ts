// Synthetic libraries for e2e specs: a backup zip built in Node and restored through the
// dev-build test hook.
import { strToU8, zipSync } from 'fflate';
import type { Page } from '@playwright/test';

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
}

function bookJson(b: BookSpec) {
  const start = b.finishYear !== undefined ? `${b.finishYear}-01-01T00:00:00.000` : '';
  const finish = b.finishYear !== undefined ? `${b.finishYear}-01-09T00:00:00.000` : '';
  return {
    id: b.id,
    title: b.title,
    subtitle: null,
    author: `Author ${b.id}`,
    description: null,
    status: b.status,
    rating: b.status === 0 ? 40 : null,
    favourite: b.favourite ? 1 : 0,
    deleted: 0,
    pages: b.pages ?? 100,
    publisher: null,
    publication_year: null,
    isbn: null,
    olid: null,
    tags: b.tags && b.tags.length > 0 ? b.tags.join('|||||') : null,
    my_review: null,
    notes: null,
    blur_hash: null,
    has_cover: 0,
    book_type: b.format ?? 'paperback',
    readings: start ? `${start}|${finish}|` : '',
    date_added: '2026-01-01T00:00:00',
    date_modified: '2026-01-01T00:00:00',
  };
}

export function backupOf(books: BookSpec[]): Buffer {
  return Buffer.from(
    zipSync({
      'books.backup': strToU8(books.map((b) => JSON.stringify(bookJson(b))).join('@@@@@')),
      'challenges.backup': strToU8(JSON.stringify({ year: 2026, books: 3, pages: null })),
      'info.txt': strToU8('App version: test\nBackup version: 5'),
    }),
  );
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
