// Port of lib/logic/cubit/edit_book_cubit.dart (EditBookCubit + EditBookCoverCubit) plus the save
// logic of add_book_screen.dart:112-191. One store per edit/new route (route-scoped draft,
// contract 3); the draft is replaced on every change, never mutated.
import { createStore, type StoreApi } from 'zustand/vanilla';
import type { BookFormat } from '../../core/constants/enums/book-format';
import type { BookStatus } from '../../core/constants/enums/book-status';
import { dartIntTryParse } from '../../core/helpers/csv/dart-number';
import type { Book } from '../../model/book';
import { DartDateTime } from '../../model/dart-date-time';
import { Reading } from '../../model/reading';
import type { ReadingTime } from '../../model/reading-time';
import type { CoverAction, Repository } from '../../resources/repository';
import type { Clock } from '../actions/book-actions';
import type { DownloadedCover } from '../open-library/download-cover';
import type { OpenLibraryDownloader } from '../open-library/downloader';

/**
 * Jobs a form prefilled from Open Library runs after it opens (plans/phase-3.md contract 4,
 * `add_book_screen.dart:392-414`): the cover by its Open Library id, the work's description.
 */
export interface PendingDownloads {
  coverId?: number | null;
  work?: string | null;
}

export type DraftSource =
  | { kind: 'new'; book: Book; cover?: Uint8Array | null; pending?: PendingDownloads }
  | { kind: 'edit'; snapshot: { book: Book; rev: number } };

/** What the store needs from outside to run download jobs (injected; tests pass fakes). */
export interface EditBookDeps {
  downloader?: OpenLibraryDownloader;
  /** Storage bytes and blurhash of a downloaded cover (storage rule + encode; needs the DOM). */
  prepareDownloaded?: (
    cover: DownloadedCover,
  ) => Promise<{ bytes: Uint8Array; blurHash: string | null }>;
}

/** Result of a cover job the user started (e.g. Open Library by ISBN). */
export type CoverJobResult =
  | { kind: 'applied' }
  | { kind: 'not-found' }
  | { kind: 'failed'; offline: boolean; reason?: string }
  /** A newer cover action, a save without the cover, or closing the form replaced it. */
  | { kind: 'superseded' };

export type ValidationError =
  'title_cannot_be_empty' | 'author_cannot_be_empty' | 'finish_date_before_start';

export type SaveResult =
  | { kind: 'saved'; id: number }
  | { kind: 'invalid'; error: ValidationError }
  | { kind: 'conflict' }
  | { kind: 'missing' }
  | { kind: 'busy' }
  /** A cover is still downloading: ask "wait" or "save without the cover" (contract 4). */
  | { kind: 'cover-downloading' }
  | { kind: 'failed'; error: Error };

export interface EditBookState {
  mode: 'new' | 'edit';
  draft: Book;
  /** Revision the draft was loaded at (edit mode); null for new books. */
  baseRev: number | null;
  coverAction: CoverAction;
  /** Bytes of a newly chosen cover, for the preview. */
  coverBytes: Uint8Array | null;
  /** True once the user changed something (a prefill and its downloads alone are not dirty). */
  dirty: boolean;
  saving: boolean;
  /** The cover job: the initial Open Library download or one the user started. */
  coverJob: 'idle' | 'downloading' | 'failed';
  /** Starts the source's pending downloads (once); returns the cleanup that aborts everything. */
  start(): () => void;
  /**
   * Runs a cover job (latest wins): `fetch` gets a signal; its cover is applied only if no newer
   * cover action, save-without or cleanup happened meanwhile.
   */
  runCoverJob(
    fetch: (
      signal: AbortSignal,
    ) => Promise<
      | { kind: 'found'; cover: DownloadedCover }
      | { kind: 'not-found' }
      | { kind: 'failed'; offline: boolean; reason?: string }
    >,
    opts?: { userAction?: boolean },
  ): Promise<CoverJobResult>;
  /** Resolves when no cover job is running (the "wait for downloading to finish" choice). */
  waitForCover(): Promise<void>;
  /**
   * Bytes for "edit current cover": a newly chosen cover's bytes, none after a removal, else the
   * stored cover (edit mode).
   */
  currentCoverBytes(repo: Pick<Repository, 'readCover'>): Promise<Uint8Array | null>;
  setTitle(v: string): void;
  setSubtitle(v: string): void;
  setAuthor(v: string): void;
  setDescription(v: string): void;
  setISBN(v: string): void;
  setOLID(v: string): void;
  setPublisher(v: string): void;
  setPages(v: string): void;
  setPublicationYear(v: string): void;
  setMyReview(v: string): void;
  setNotes(v: string): void;
  setStatus(s: BookStatus): void;
  setBookFormat(f: BookFormat): void;
  /** Stars (0.5 steps) → stored ×10, like Dart `(rating * 10).toInt()`. */
  setRating(stars: number): void;
  /** Bookshelf addition (decision 5): Dart can't clear a rating. */
  clearRating(): void;
  setFavourite(v: boolean): void;
  addTag(tag: string): void;
  removeTag(tag: string): void;
  addReading(): void;
  removeReading(index: number): void;
  setReadingStartDate(index: number, date: DartDateTime | null): void;
  setReadingFinishDate(index: number, date: DartDateTime | null): void;
  setCustomReadingTime(index: number, time: ReadingTime | null): void;
  /** A cover the user chose, with its blurhash (Phase 3 contract 1); supersedes any cover job. */
  setCover(bytes: Uint8Array, blurHash: string | null): void;
  removeCover(): void;
  /** `withoutPendingCover`: the user chose "save without the cover" (the job is dropped). */
  save(
    repo: Repository,
    clock: Clock,
    opts?: { withoutPendingCover?: boolean },
  ): Promise<SaveResult>;
  /** After a conflict: save the draft as is, without the revision check (user's explicit choice). */
  overwrite(repo: Repository, clock: Clock): Promise<SaveResult>;
}

const emptyToNull = (v: string) => (v.length > 0 ? v : null);
const TAG_SEPARATOR = '|||||';

/** Tag normalisation (decision 5): no '|' (Dart removes it), trimmed, never empty. */
export function normalizeTag(tag: string): string | null {
  const t = tag.replaceAll('|', '').trim();
  return t.length > 0 ? t : null;
}

/** `add_book_screen.dart:112-136` `_validate`. */
export function validateDraft(book: Book): ValidationError | null {
  if (book.title.length === 0) return 'title_cannot_be_empty';
  if (book.author.length === 0) return 'author_cannot_be_empty';
  for (const r of book.readings) {
    if (r.startDate && r.finishDate && r.finishDate.isBefore(r.startDate)) {
      return 'finish_date_before_start';
    }
  }
  return null;
}

export function createEditBookDraft(
  source: DraftSource,
  deps: EditBookDeps = {},
): StoreApi<EditBookState> {
  const initial =
    source.kind === 'new'
      ? {
          mode: 'new' as const,
          draft: source.book,
          baseRev: null,
          coverAction: source.cover
            ? ({ kind: 'set', bytes: source.cover } as CoverAction)
            : ({ kind: 'keep' } as CoverAction),
          coverBytes: source.cover ?? null,
        }
      : {
          mode: 'edit' as const,
          draft: source.snapshot.book,
          baseRev: source.snapshot.rev,
          coverAction: { kind: 'keep' } as CoverAction,
          coverBytes: null,
        };

  return createStore<EditBookState>((set, get) => {
    // Cover supersession (contract 4): every cover action takes a new token; a job's result
    // applies only while its token is still the latest. Its controller is aborted when replaced.
    let coverToken = 0;
    let coverAbort: AbortController | null = null;
    const coverWaiters: (() => void)[] = [];
    const descriptionAbort = new AbortController();
    let started = false;
    let disposed = false;
    // The description arrives later; it fills the field only if the user hasn't touched it.
    let descriptionTouched = false;
    const supersedeCover = () => {
      coverToken++;
      coverAbort?.abort();
      coverAbort = null;
      if (get().coverJob === 'downloading') set({ coverJob: 'idle' });
      for (const w of coverWaiters.splice(0)) w();
    };

    // While a save runs the draft is read-only: the screen disables its inputs, and any change
    // that still arrives is ignored, so nothing typed during a save can be silently dropped by the
    // save's result.
    const edit = (change: (b: Book) => Book) => {
      if (get().saving) return;
      set({ draft: change(get().draft), dirty: true });
    };
    const readings = (f: (rs: Reading[]) => Reading[]) =>
      edit((b) => b.copyWith({ readings: f([...b.readings]) }));
    const atIndex = (i: number, f: (r: Reading) => Reading) =>
      readings((rs) => rs.map((r, j) => (j === i ? f(r) : r)));

    const finishSave = async (run: () => Promise<SaveResult>): Promise<SaveResult> => {
      if (get().saving) return { kind: 'busy' };
      set({ saving: true });
      try {
        return await run();
      } catch (e) {
        return { kind: 'failed', error: e instanceof Error ? e : new Error(String(e)) };
      } finally {
        set({ saving: false });
      }
    };

    return {
      ...initial,
      dirty: false,
      saving: false,
      setTitle: (v) => edit((b) => b.copyWith({ title: v })),
      setSubtitle: (v) => edit((b) => b.copyWith({ subtitle: emptyToNull(v) })),
      setAuthor: (v) => edit((b) => b.copyWith({ author: v })),
      setDescription: (v) => {
        if (get().saving) return;
        descriptionTouched = true;
        edit((b) => b.copyWith({ description: emptyToNull(v) }));
      },
      setISBN: (v) => edit((b) => b.copyWith({ isbn: emptyToNull(v) })),
      setOLID: (v) => edit((b) => b.copyWith({ olid: emptyToNull(v) })),
      setPublisher: (v) => edit((b) => b.copyWith({ publisher: emptyToNull(v) })),
      setPages: (v) => {
        if (v.length === 0) return edit((b) => b.copyWith({ pages: null }));
        const n = dartIntTryParse(v); // Dart int.parse: the field only accepts digits
        if (n === null) throw new Error(`Not a page count: ${v}`);
        edit((b) => b.copyWith({ pages: n }));
      },
      setPublicationYear: (v) =>
        edit((b) => b.copyWith({ publicationYear: v.length === 0 ? null : dartIntTryParse(v) })),
      setMyReview: (v) => edit((b) => b.copyWith({ myReview: emptyToNull(v) })),
      setNotes: (v) => edit((b) => b.copyWith({ notes: emptyToNull(v) })),
      setStatus: (status) => edit((b) => b.copyWith({ status })),
      setBookFormat: (bookFormat) => edit((b) => b.copyWith({ bookFormat })),
      setRating: (stars) => edit((b) => b.copyWith({ rating: Math.trunc(stars * 10) })),
      clearRating: () => edit((b) => b.copyWith({ rating: null })),
      setFavourite: (favourite) => edit((b) => b.copyWith({ favourite })),
      addTag: (tag) => {
        const t = normalizeTag(tag);
        if (t === null) return;
        const tags = get().draft.tags?.split(TAG_SEPARATOR) ?? [];
        if (tags.includes(t)) return;
        edit((b) => b.copyWith({ tags: [...tags, t].join(TAG_SEPARATOR) }));
      },
      removeTag: (tag) => {
        const tags = get().draft.tags?.split(TAG_SEPARATOR) ?? [];
        const i = tags.indexOf(tag);
        if (i < 0) return;
        tags.splice(i, 1);
        edit((b) => b.copyWith({ tags: tags.length > 0 ? tags.join(TAG_SEPARATOR) : null }));
      },
      addReading: () => readings((rs) => [...rs, new Reading()]),
      removeReading: (i) => readings((rs) => rs.filter((_, j) => j !== i)),
      setReadingStartDate: (i, startDate) => atIndex(i, (r) => r.copyWith({ startDate })),
      setReadingFinishDate: (i, finishDate) => atIndex(i, (r) => r.copyWith({ finishDate })),
      setCustomReadingTime: (i, customReadingTime) =>
        atIndex(i, (r) => r.copyWith({ customReadingTime })),
      coverJob: 'idle',
      start: () => {
        if (!started && !disposed && source.kind === 'new' && source.pending) {
          started = true;
          const { coverId, work } = source.pending;
          const downloader = deps.downloader;
          if (downloader && coverId != null) {
            void get().runCoverJob(async (signal) => {
              const r = await downloader.downloadCover({ coverId }, signal);
              if (r.kind === 'found') return { kind: 'found', cover: r };
              if (r.kind === 'not-found') return { kind: 'not-found' };
              return { kind: 'failed', offline: r.offline, reason: r.reason };
            });
          }
          if (downloader && work) {
            void downloader.fetchDescription(work, descriptionAbort.signal).then((r) => {
              if (disposed || descriptionTouched || r.kind !== 'found') return;
              // Not a user edit: the prefill stays clean (decision 8).
              set({ draft: get().draft.copyWith({ description: r.description }) });
            });
          }
        }
        return () => {
          disposed = true;
          supersedeCover();
          descriptionAbort.abort();
        };
      },
      runCoverJob: async (fetch, opts = {}) => {
        if (disposed || get().saving) return { kind: 'superseded' };
        supersedeCover();
        const token = coverToken;
        const controller = new AbortController();
        coverAbort = controller;
        set({ coverJob: 'downloading' });
        const current = () => token === coverToken && !disposed;
        let result: CoverJobResult;
        try {
          const r = await fetch(controller.signal);
          if (!current()) return { kind: 'superseded' };
          if (r.kind === 'found') {
            const prepared = deps.prepareDownloaded
              ? await deps.prepareDownloaded(r.cover)
              : { bytes: r.cover.bytes, blurHash: null };
            if (!current() || get().saving) return { kind: 'superseded' };
            set({
              coverAction: { kind: 'set', bytes: prepared.bytes },
              coverBytes: prepared.bytes,
              draft: get().draft.copyWith({ hasCover: true, blurHash: prepared.blurHash }),
              // A user's own cover action is an edit; the prefill's initial download is not.
              ...(opts.userAction ? { dirty: true } : {}),
            });
            result = { kind: 'applied' };
          } else {
            result =
              r.kind === 'not-found'
                ? { kind: 'not-found' }
                : { kind: 'failed', offline: r.offline, reason: r.reason };
          }
        } catch (e) {
          if (!current()) return { kind: 'superseded' };
          result = {
            kind: 'failed',
            offline: false,
            reason: e instanceof Error ? e.message : String(e),
          };
        }
        coverAbort = null;
        set({ coverJob: result.kind === 'failed' ? 'failed' : 'idle' });
        for (const w of coverWaiters.splice(0)) w();
        return result;
      },
      waitForCover: () =>
        get().coverJob === 'downloading'
          ? new Promise<void>((resolve) => coverWaiters.push(resolve))
          : Promise.resolve(),
      currentCoverBytes: async (repo) => {
        const { coverAction, draft, mode } = get();
        if (coverAction.kind === 'set') return coverAction.bytes;
        if (coverAction.kind === 'remove' || mode === 'new' || draft.id === null) return null;
        return repo.readCover(draft.id);
      },
      setCover: (bytes, blurHash) => {
        if (get().saving) return;
        supersedeCover();
        set({
          coverAction: { kind: 'set', bytes },
          coverBytes: bytes,
          draft: get().draft.copyWith({ hasCover: true, blurHash }),
          dirty: true,
        });
      },
      removeCover: () => {
        if (get().saving) return;
        supersedeCover();
        set({
          coverAction: { kind: 'remove' },
          coverBytes: null,
          draft: get().draft.copyWith({ hasCover: false, blurHash: null }),
          dirty: true,
        });
      },
      save: (repo, clock, opts = {}) =>
        finishSave(async () => {
          const error0 = validateDraft(get().draft);
          if (error0) return { kind: 'invalid', error: error0 };
          if (get().coverJob === 'downloading') {
            if (!opts.withoutPendingCover) return { kind: 'cover-downloading' };
            supersedeCover(); // a late download is discarded
          }
          const { draft, mode, baseRev, coverAction } = get();
          const error = validateDraft(draft);
          if (error) return { kind: 'invalid', error };
          if (mode === 'new') {
            const id = await repo.addBook(draft, coverAction);
            set({ dirty: false });
            return { kind: 'saved', id };
          }
          // Only the edit screen's Save sets date_modified (add_book_screen.dart:175).
          const book = draft.copyWith({ dateModified: DartDateTime.now(clock) });
          const res = await repo.updateBookIfUnchanged(book, baseRev!, coverAction);
          if (res.kind === 'saved') {
            set({ draft: book, baseRev: res.rev, coverAction: { kind: 'keep' }, dirty: false });
            return { kind: 'saved', id: book.id! };
          }
          return res.kind === 'missing' ? { kind: 'missing' } : { kind: 'conflict' };
        }),
      overwrite: (repo, clock) =>
        finishSave(async () => {
          const { draft, coverAction } = get();
          const error = validateDraft(draft);
          if (error) return { kind: 'invalid', error };
          const book = draft.copyWith({ dateModified: DartDateTime.now(clock) });
          // The revision comes from the same locked write, so it always matches this content.
          const res = await repo.overwriteBook(book, coverAction);
          if (res.kind === 'missing') return { kind: 'missing' };
          set({ draft: book, baseRev: res.rev, coverAction: { kind: 'keep' }, dirty: false });
          return { kind: 'saved', id: book.id! };
        }),
    };
  });
}
