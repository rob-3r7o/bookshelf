// "Download missing covers" (plans/phase-3.md contract 11, decision 3). Port of
// BookCubit.downloadCoverByISBN (lib/logic/cubit/book_cubit.dart:397-416) and the loop of
// DownloadMissingCoversScreen; the Settings button and the post-import prompt are Phase 5.
// Deviations: 4 requests at a time (Dart 20; the browser's per-host limit), the cover is validated
// and stored in the storage format (contract 10), and the write is conditional: a book with a changed
// ISBN, given a cover, deleted or restored meanwhile is skipped; same-ISBN edits stay eligible.
// Like Dart, `date_modified` is unchanged.
import {
  downloadCover,
  type CoverDownloadResult,
  type DownloadedCover,
} from './open-library/download-cover';
import { prepareDownloadedCover, type PreparedCover } from './open-library/prepare-cover';
import type { Repository } from '../resources/repository';
import { isPlausibleIsbn, normalizeIsbn } from '../resources/open-library-ids';

export const MISSING_COVERS_CONCURRENCY = 4;

export interface MissingCoversResult {
  /** Books handled (every outcome below), out of `total`. */
  done: number;
  total: number;
  /** Covers written. */
  found: number;
  /** Open Library has no cover for the ISBN. */
  notFound: number;
  /** No usable ISBN, or the book changed meanwhile. */
  skipped: number;
  /** Network, server or image errors. */
  failed: number;
  /** The run was aborted before every book was handled. */
  aborted?: boolean;
}

export interface MissingCoversDeps {
  repo: Pick<Repository, 'listBooksMissingCovers' | 'setCoverIfStillMissing'>;
  download: (isbn: string, signal: AbortSignal) => Promise<CoverDownloadResult>;
  prepare: (cover: DownloadedCover) => Promise<PreparedCover>;
  concurrency?: number;
}

export async function downloadMissingCovers(
  deps: MissingCoversDeps,
  opts: {
    ids?: readonly number[];
    onProgress?: (r: Readonly<MissingCoversResult>) => void;
    signal?: AbortSignal;
  } = {},
): Promise<MissingCoversResult> {
  const signal = opts.signal ?? new AbortController().signal;
  const books = await deps.repo.listBooksMissingCovers(opts.ids);
  const result: MissingCoversResult = {
    done: 0,
    total: books.length,
    found: 0,
    notFound: 0,
    skipped: 0,
    failed: 0,
  };
  const finish = (outcome: 'found' | 'notFound' | 'skipped' | 'failed') => {
    result[outcome]++;
    result.done++;
    opts.onProgress?.({ ...result });
  };
  let next = 0;
  const worker = async () => {
    while (!signal.aborted && next < books.length) {
      const book = books[next++]!;
      const isbn = book.isbn === null ? '' : normalizeIsbn(book.isbn);
      if (!isPlausibleIsbn(isbn)) {
        finish('skipped');
        continue;
      }
      try {
        const res = await deps.download(isbn, signal);
        if (signal.aborted) return;
        if (res.kind === 'not-found') {
          finish('notFound');
          continue;
        }
        if (res.kind !== 'found') {
          if (res.reason === 'aborted') return;
          finish('failed');
          continue;
        }
        const prepared = await deps.prepare(res);
        if (signal.aborted) return;
        const written = await deps.repo.setCoverIfStillMissing(
          book.id,
          { isbn, coversGeneration: book.generation },
          prepared.bytes,
          prepared.blurHash,
          { stillWanted: () => !signal.aborted },
        );
        if (written === 'cancelled') return;
        finish(written === 'written' ? 'found' : 'skipped');
      } catch (e) {
        if (signal.aborted) return;
        console.warn('Missing cover download failed', e);
        finish('failed');
      }
    }
  };
  const n = Math.max(1, Math.min(deps.concurrency ?? MISSING_COVERS_CONCURRENCY, books.length));
  await Promise.all(Array.from({ length: n }, worker));
  if (result.done < result.total) result.aborted = true;
  return result;
}

/** The browser's dependencies: Open Library by ISBN, storage format and blurhash. */
export function browserMissingCoversDeps(repo: MissingCoversDeps['repo']): MissingCoversDeps {
  return {
    repo,
    download: (isbn, signal) => downloadCover({ isbn }, { signal }),
    prepare: prepareDownloadedCover,
  };
}
