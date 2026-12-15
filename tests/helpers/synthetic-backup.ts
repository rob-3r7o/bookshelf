// Builds v5 backups in memory for edge cases the real backup doesn't cover.
import { strToU8, zipSync, type Zippable } from 'fflate';

export function bookEntry(id: number, over: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    id,
    title: `Book ${id}`,
    subtitle: null,
    author: 'Autrice Ñ',
    description: null,
    status: id % 4,
    rating: id % 2 ? 40 : null,
    favourite: id % 3 === 0 ? 1 : 0,
    deleted: id === 4 ? 1 : 0,
    pages: 100 + id,
    publisher: null,
    publication_year: 2000 + id,
    isbn: null,
    olid: null,
    tags: id % 2 ? 'a|||||b' : null,
    my_review: null,
    notes: null,
    blur_hash: null,
    has_cover: 0,
    book_type: ['paperback', 'hardcover', 'ebook', 'audiobook'][id % 4],
    readings:
      id % 2
        ? '2025-01-01T00:00:00.000||;2024-01-01T00:00:00.000|2024-02-01T00:00:00.000|3600000'
        : '',
    date_added: '2026-01-22T11:53:02.537254',
    date_modified: '2026-01-28T20:39:34.510683',
    ...over,
  };
}

export function makeBackup(opts: {
  books?: Record<string, unknown>[];
  booksText?: string;
  covers?: Record<number, Uint8Array>;
  challenges?: string;
  info?: string | null;
}): Uint8Array {
  const files: Zippable = {};
  files['books.backup'] = strToU8(
    opts.booksText ?? (opts.books ?? []).map((b) => JSON.stringify(b)).join('@@@@@'),
  );
  if (opts.challenges !== undefined) files['challenges.backup'] = strToU8(opts.challenges);
  for (const [id, bytes] of Object.entries(opts.covers ?? {})) files[`${id}.jpg`] = bytes;
  if (opts.info !== null)
    files['info.txt'] = strToU8(opts.info ?? 'App version: 2.13.0\nBackup version: 5');
  return zipSync(files);
}

export const jpeg = (seed: number) => new Uint8Array([0xff, 0xd8, 0xff, seed, 1, 2, 3, 0xff, 0xd9]);
