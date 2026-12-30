// "Download missing covers" (plans/phase-3.md contract 11; plans/phase-5a.md contract 9). Port of
// lib/logic/cubit/book_cubit.dart: BookCubit.downloadCoverByISBN, and the loop of
// DownloadMissingCoversScreen.
// Deviations: 4 requests at a time (Dart 20; the browser's per-host limit), the cover is validated
// and stored in the storage format (contract 10), and the write is conditional: a book with a changed
// ISBN, given a cover, deleted or restored meanwhile is skipped; same-ISBN edits stay eligible.
// Open Library's limit (100 covers by ISBN every 5 minutes) pauses the run instead of failing the
// rest of the books. A book added from Open Library is asked for by its edition id first, which the
// limit does not count, and by ISBN only when that has no cover. Like Dart, `date_modified` is unchanged.
// With the reader's switch on, shops are asked by ISBN too (covers/missing-shop-download.ts).
import { withShops, type ShopSwitch } from './covers/missing-shop-download';
import {
  downloadCover,
  type CoverDownloadResult,
  type CoverTarget,
  type DownloadedCover,
} from './open-library/download-cover';
import { prepareDownloadedCover, type PreparedCover } from './open-library/prepare-cover';
import {
  failedAttempt,
  startLookupRun,
  THROTTLE_WAIT_MS,
  type LookupProgress,
  type LookupRun,
  type LookupRunOptions,
} from './lookup-run';
import { ConnectivityService } from '../resources/connectivity-service';
import type { LibraryEvents } from '../resources/library-events';
import type { Repository } from '../resources/repository';
import { editionIdFromKey, isPlausibleIsbn, normalizeIsbn } from '../resources/open-library-ids';

export { THROTTLE_WAIT_MS };
export const MISSING_COVERS_CONCURRENCY = 4;

/** `lookups` counts the books asked for by ISBN, `written` lists the covers written. */
export type MissingCoversProgress = LookupProgress;
export type MissingCoversRun = LookupRun;

export interface MissingCoversDeps {
  repo: Pick<Repository, 'listBooksMissingCovers' | 'setCoverIfStillMissing'>;
  events: Pick<LibraryEvents, 'subscribe'>;
  connectivity: Pick<ConnectivityService, 'isOnline' | 'subscribe'>;
  download: (target: CoverTarget, signal: AbortSignal) => Promise<CoverDownloadResult>;
  prepare: (cover: DownloadedCover) => Promise<PreparedCover>;
  concurrency?: number;
}

/** What to ask for a book's cover with, in order; each is null when the book has none. */
export function coverLookups(book: { isbn: string | null; olid: string | null }): {
  edition: string | null;
  isbn: string | null;
} {
  const isbn = book.isbn === null ? '' : normalizeIsbn(book.isbn);
  return { edition: editionIdFromKey(book.olid), isbn: isPlausibleIsbn(isbn) ? isbn : null };
}

/** One run over the books without a cover (all of them, or `ids`). */
export function startMissingCovers(
  deps: MissingCoversDeps,
  opts: LookupRunOptions = {},
): MissingCoversRun {
  /** Books whose edition has no cover: they are not asked for by edition again after a pause. */
  const editionTried = new Set<number>();
  type Item = Awaited<ReturnType<Repository['listBooksMissingCovers']>>[number];
  const needsIsbn = (item: Item) => {
    const { edition, isbn } = coverLookups(item);
    return isbn !== null && (edition === null || editionTried.has(item.id));
  };
  return startLookupRun<Item>(
    {
      events: deps.events,
      connectivity: deps.connectivity,
      concurrency: Math.max(1, deps.concurrency ?? MISSING_COVERS_CONCURRENCY),
      list: (ids) => deps.repo.listBooksMissingCovers(ids),
      canAsk: (item) => {
        const { edition, isbn } = coverLookups(item);
        return edition !== null || isbn !== null;
      },
      // Open Library limits covers by ISBN, not by edition.
      isLimited: needsIsbn,
      async attempt(item, { signal, isWanted }) {
        const { edition, isbn } = coverLookups(item);
        const byIsbn = needsIsbn(item);
        const res = await deps.download(byIsbn ? { isbn } : { edition }, signal);
        if (!isWanted()) return 'ended';
        const unusable =
          res.kind === 'not-found' ||
          (res.kind === 'error' && (res.reason === 'bad-data' || res.reason === 'server'));
        if (unusable && !byIsbn && isbn !== null) {
          editionTried.add(item.id);
          return 'askAgain';
        }
        if (res.kind === 'not-found') return 'notFound';
        if (res.kind === 'error') return failedAttempt(res.reason);
        const prepared = await deps.prepare(res);
        if (!isWanted()) return 'ended';
        const written = await deps.repo.setCoverIfStillMissing(
          item.id,
          {
            isbn: item.isbn,
            ...(byIsbn ? {} : { olid: item.olid }),
            coversGeneration: item.generation,
          },
          prepared.bytes,
          prepared.blurHash,
          { stillWanted: isWanted },
        );
        if (written === 'cancelled') return 'ended';
        return written === 'written' ? 'found' : 'skipped';
      },
    },
    opts,
  );
}

/** The browser's dependencies: Open Library (and the shops), storage format and blurhash. */
export function browserMissingCoversDeps(
  repo: MissingCoversDeps['repo'],
  events: MissingCoversDeps['events'],
  shops: ShopSwitch,
): MissingCoversDeps {
  return {
    repo,
    events,
    connectivity: new ConnectivityService(),
    download: withShops((target, signal) => downloadCover(target, { signal }), shops),
    prepare: prepareDownloadedCover,
  };
}
