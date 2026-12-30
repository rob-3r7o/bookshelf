// Book actions that live in Dart widgets (plans/phase-2-inventory.md §2.3): new-book defaults
// (home_screen.dart:89-101, Book.empty), duplicate (book_screen_app_bar.dart:204-226),
// start/finish (book_screen.dart:77-116), favourite, soft delete / restore / permanent delete
// (book_screen_app_bar.dart:106-139).
//
// Small actions act on the CURRENT stored row (contract 3): they read a snapshot and save it
// with updateBookIfUnchanged, retrying a few times on conflict, so a stale screen copy can never
// undo a concurrent change.
import { t } from '../../core/i18n/en';
import type { BookFormat } from '../../core/constants/enums/book-format';
import { BookStatus } from '../../core/constants/enums/book-status';
import { Book } from '../../model/book';
import { DartDateTime } from '../../model/dart-date-time';
import type { Quote } from '../../model/quote';
import { progressToString, type ProgressEntry } from '../../model/progress-entry';
import { Reading } from '../../model/reading';
import type { Repository } from '../../resources/repository';
import { withProgress } from '../progress';

export type Clock = () => number;

/** `Book.empty(status, bookFormat)`: dates are "now" when the new book is created (Dart). */
export function newBookDraftSource(status: BookStatus, bookFormat: BookFormat, clock: Clock): Book {
  const now = DartDateTime.now(clock);
  return new Book({
    id: null,
    title: '',
    author: '',
    status,
    favourite: false,
    deleted: false,
    bookFormat,
    hasCover: false,
    readings: [],
    tags: null,
    dateAdded: now,
    dateModified: now,
  });
}

/**
 * Duplicate (decision 5): title + " copy" (Dart `copy_book` key), readings emptied, rating null
 * (Dart stored 0), not deleted (duplicating from Trash gives a normal book), new uuid, dates now;
 * status, favourite and tags kept; progress, quotes and other versions stay with the original. The
 * cover is copied by the caller with a `set` action.
 */
export function duplicateDraftSource(source: Book, clock: Clock): Book {
  const now = DartDateTime.now(clock);
  return source.copyWith({
    id: null,
    uuid: null,
    title: `${source.title} ${t('copy_book')}`,
    readings: [],
    rating: null,
    progress: [],
    quotes: [],
    versions: [],
    deleted: false,
    hasCover: false,
    dateAdded: now,
    dateModified: now,
  });
}

/** Today at 00:00 local, like Dart `DateTime(now.year, now.month, now.day)`. */
function today(clock: Clock): DartDateTime {
  const now = DartDateTime.now(clock);
  return DartDateTime.local(now.year, now.month, now.day);
}

/**
 * Re-read → change → guarded save, retried on conflict. Returns false if the book is gone or
 * `change` returned null (the stored row no longer fits the action: nothing is written). The
 * revision check at write time makes that decision hold when the write happens.
 */
export async function applyToCurrent(
  repo: Repository,
  id: number,
  change: (b: Book) => Book | null,
): Promise<boolean> {
  for (let attempt = 0; attempt < 5; attempt++) {
    const snap = await repo.getBookSnapshot(id);
    if (!snap) return false;
    const next = change(snap.book);
    if (next === null) return false;
    const res = await repo.updateBookIfUnchanged(next, snap.rev, { kind: 'keep' });
    if (res.kind === 'saved') return true;
    if (res.kind === 'missing') return false;
  }
  throw new Error('The book kept changing; please try again.');
}

/** Replace reading 0's field, or add a first reading (Dart `_changeStatusAction`). */
function withFirstReading(
  book: Book,
  patch: { startDate?: DartDateTime; finishDate?: DartDateTime },
): Reading[] {
  const [first, ...rest] = book.readings;
  if (!first) return [new Reading(patch.startDate ?? null, patch.finishDate ?? null)];
  return [first.copyWith(patch), ...rest];
}

/**
 * "Start reading" from for later / unfinished. Does nothing (false) when the stored book has
 * another status meanwhile, so a stale screen never overwrites a newer status.
 */
export const startReading = (repo: Repository, id: number, clock: Clock) =>
  applyToCurrent(repo, id, (b) =>
    b.status !== BookStatus.forLater && b.status !== BookStatus.unfinished
      ? null
      : b.copyWith({
          status: BookStatus.inProgress,
          readings: withFirstReading(b, { startDate: today(clock) }),
        }),
  );

/**
 * "Finish reading" from in progress. `rating` from the quick-rating dialog: null = Skip, which
 * keeps the previous rating (Dart `copyWith(rating: null)` keeps it; decision 5). Does nothing
 * (false) when the stored book is not in progress any more.
 */
export const finishReading = (repo: Repository, id: number, rating: number | null, clock: Clock) =>
  applyToCurrent(repo, id, (b) =>
    b.status !== BookStatus.inProgress
      ? null
      : b.copyWith({
          status: BookStatus.read,
          ...(rating === null ? {} : { rating }),
          readings: withFirstReading(b, { finishDate: today(clock) }),
        }),
  );

/**
 * Where the reader is today, in a book in progress; false when it is not in progress any more.
 * `seen`: the progress that the reader was shown. When it is another one meanwhile nothing is written
 * and the book is given back as it is now: the mark of a day would take the place of an unseen one.
 */
export async function noteProgress(
  repo: Repository,
  id: number,
  now: { unit: 'page' | 'percent'; value: number },
  clock: Clock,
  seen: readonly ProgressEntry[],
): Promise<boolean | Book> {
  const other: { book?: Book } = {};
  const saved = await applyToCurrent(repo, id, (b) => {
    delete other.book;
    if (b.status !== BookStatus.inProgress) return null;
    if (progressToString(b.progress) !== progressToString(seen)) {
      other.book = b;
      return null;
    }
    return b.copyWith({ progress: withProgress(b, now, new Date(clock())) });
  });
  return other.book ?? saved;
}

/** The stored quote that `quote` was read from: another tab may have moved or changed it. */
export const indexOfQuote = (book: Book, quote: Quote): number =>
  book.quotes.findIndex(
    (q) => q.added === quote.added && q.text === quote.text && q.page === quote.page,
  );

export const addQuote = (repo: Repository, id: number, quote: Quote) =>
  applyToCurrent(repo, id, (b) => b.copyWith({ quotes: [...b.quotes, quote] }));

/** False when the quote is not there any more, or not as it was. */
export const changeQuote = (repo: Repository, id: number, old: Quote, next: Quote) =>
  applyToCurrent(repo, id, (b) => {
    const at = indexOfQuote(b, old);
    return at < 0 ? null : b.copyWith({ quotes: b.quotes.map((q, i) => (i === at ? next : q)) });
  });

export const removeQuote = (repo: Repository, id: number, quote: Quote) =>
  applyToCurrent(repo, id, (b) => {
    const at = indexOfQuote(b, quote);
    return at < 0 ? null : b.copyWith({ quotes: b.quotes.filter((_, i) => i !== at) });
  });

/** Undoes `removeQuote`, at the place it had; once, even if Undo was pressed twice. */
export const restoreQuote = (repo: Repository, id: number, quote: Quote, index: number) =>
  applyToCurrent(repo, id, (b) => {
    if (indexOfQuote(b, quote) >= 0) return b;
    const at = index < 0 ? b.quotes.length : index;
    return b.copyWith({ quotes: [...b.quotes.slice(0, at), quote, ...b.quotes.slice(at)] });
  });

export const toggleFavourite = (repo: Repository, id: number) =>
  applyToCurrent(repo, id, (b) => b.copyWith({ favourite: !b.favourite }));

export const softDeleteBook = (repo: Repository, id: number) =>
  repo.bulkSetDeleted(new Set([id]), true);
export const restoreBook = (repo: Repository, id: number) =>
  repo.bulkSetDeleted(new Set([id]), false);
export const deleteBookPermanently = (repo: Repository, id: number) =>
  repo.deleteBooksAndCovers(new Set([id]));

/**
 * Permanent delete after a confirmation: re-reads the book under the library lock and deletes
 * it only if it is still in the trash (it may have been restored while the question was open).
 */
export const deleteBookPermanentlyIfStillDeleted = (repo: Repository, id: number) =>
  repo.deleteBookIfStillDeleted(id);
