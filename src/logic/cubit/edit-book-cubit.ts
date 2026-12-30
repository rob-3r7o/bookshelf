// Port of lib/logic/cubit/edit_book_cubit.dart (EditBookCubit + EditBookCoverCubit) plus the save
// logic of add_book_screen.dart:112-191. One store per edit/new route (route-scoped draft,
// contract 3); the draft is replaced on every change, never mutated.
import { createStore, type StoreApi } from 'zustand/vanilla';
import type { BookFormat } from '../../core/constants/enums/book-format';
import type { BookStatus } from '../../core/constants/enums/book-status';
import { dartIntTryParse } from '../../core/helpers/csv/dart-number';
import { seriesNumberOrNull, type Book } from '../../model/book';
import {
  countGenres,
  genreKey,
  listedGenre,
  MAX_GENRES,
  sortedGenres,
  type BookGenre,
} from '../../model/book-genre';
import { DartDateTime } from '../../model/dart-date-time';
import { Reading } from '../../model/reading';
import type { ReadingTime } from '../../model/reading-time';
import type { CoverAction, Repository } from '../../resources/repository';
import type { Clock } from '../actions/book-actions';
import { defaultGenres } from '../open-library/default-genres';
import type { CoverTarget, DownloadedCover } from '../open-library/download-cover';
import type { OpenLibraryDownloader } from '../open-library/downloader';
import type { DescriptionResult } from '../open-library/fetch-description';
import { prepareDownloadedCover, type PreparedCover } from '../open-library/prepare-cover';
import { withCleanSeries, type FormTexts, type UnfinishedForm } from '../unfinished/form-snapshot';

/**
 * Jobs a form prefilled from Open Library runs after it opens (plans/phase-3.md contract 4,
 * `add_book_screen.dart:392-414`): the cover by its Open Library id, the work's description. A
 * suggestion of Discover can have Apple's picture instead, and its own way to the description.
 */
export interface PendingDownloads {
  coverId?: number | null;
  appleCover?: string | null;
  work?: string | null;
  /** In place of the work's description; never rejects. */
  describe?: (signal: AbortSignal) => Promise<DescriptionResult>;
  /**
   * The genres to start with, there at once. Those of the work take their place when it is asked for
   * and its subjects name some.
   */
  genres?: readonly BookGenre[];
  /** Who names them; by default Open Library. */
  genresFrom?: GenreSource;
}

/** Whose suggestion the genres of a new book are, until the reader changes something. */
export type GenreSource = 'openlibrary' | 'discover';

/** The cover the form downloads, if it has one to download. */
function pendingCover(pending: PendingDownloads | undefined): CoverTarget | null {
  if (pending?.coverId != null) return { coverId: pending.coverId };
  return pending?.appleCover != null ? { apple: pending.appleCover } : null;
}

export type DraftSource =
  | { kind: 'new'; book: Book; cover?: Uint8Array | null; pending?: PendingDownloads }
  | { kind: 'edit'; snapshot: { book: Book; rev: number } }
  /** A form that was open when the app was closed; it has unsaved changes from the start. */
  | { kind: 'unfinished'; form: UnfinishedForm };

/** What the store needs from outside to run download jobs (injected; tests pass fakes). */
export interface EditBookDeps {
  downloader?: OpenLibraryDownloader;
  /**
   * Storage bytes and blurhash of a downloaded cover. Defaults to `prepareDownloadedCover` (storage
   * rule + encode, needs the DOM); tests inject a fake.
   */
  prepareDownloaded?: (cover: DownloadedCover) => Promise<PreparedCover>;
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

export interface SaveOptions {
  /** The user chose "save without the cover": the running cover job is dropped. */
  withoutPendingCover?: boolean;
  /** Names the form (keep-form.ts): the save leaves a receipt for its snapshot. */
  formToken?: string;
}

export interface EditBookState {
  mode: 'new' | 'edit';
  draft: Book;
  /**
   * The text in fields whose text is not the draft's value: "-" is a year being typed, "007" pages
   * shown as typed, and a tag or a genre is not added yet.
   */
  texts: FormTexts;
  /** The draft's genres are not the reader's choice but a suggestion of this one's. */
  genresFrom: GenreSource | null;
  /** The reader has changed the genres in this form. */
  genresChosen: boolean;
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
  /**
   * Starts the source's pending downloads; returns the cleanup that aborts everything. Restartable
   * (StrictMode effect replay): a job that finished, or that the user replaced, is not run again.
   */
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
  /** Claim a user crop action without changing the cover, so Cancel preserves its bytes. */
  beginUserCoverAction(): void;
  setTexts(changes: Partial<FormTexts>): void;
  setTitle(v: string): void;
  setSubtitle(v: string): void;
  setAuthor(v: string): void;
  setDescription(v: string): void;
  setISBN(v: string): void;
  setOLID(v: string): void;
  setPublisher(v: string): void;
  setPages(v: string): void;
  setSeries(v: string): void;
  /** What is no number clears it. */
  setSeriesNumber(v: string): void;
  setPublicationYear(v: string): void;
  setMyReview(v: string): void;
  setNotes(v: string): void;
  setStatus(s: BookStatus): void;
  setBookFormat(f: BookFormat): void;
  /** As stored: stars x 10, a whole number from 1 to 50 (37 is 3.7 stars). */
  setRating(tenths: number): void;
  /** Bookshelf addition (decision 5): Dart can't clear a rating. */
  clearRating(): void;
  setFavourite(v: boolean): void;
  addTag(tag: string): void;
  removeTag(tag: string): void;
  /** Not one that is there already, nor one too many: the field says so (logic/genre-lookup.ts). */
  addGenre(genre: BookGenre): void;
  removeGenre(genre: BookGenre): void;
  addReading(): void;
  removeReading(index: number): void;
  setReadingStartDate(index: number, date: DartDateTime | null): void;
  setReadingFinishDate(index: number, date: DartDateTime | null): void;
  setCustomReadingTime(index: number, time: ReadingTime | null): void;
  /** A cover the user chose, with its blurhash (Phase 3 contract 1); supersedes any cover job. */
  setCover(bytes: Uint8Array, blurHash: string | null): void;
  removeCover(): void;
  save(repo: Repository, clock: Clock, opts?: SaveOptions): Promise<SaveResult>;
  /** After a conflict: save the draft as is, without the revision check (user's explicit choice). */
  overwrite(repo: Repository, clock: Clock, opts?: SaveOptions): Promise<SaveResult>;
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

const numberText = (n: number | null) => (n === null ? '' : String(n));
const textsOf = (book: Book): FormTexts => ({
  tag: '',
  genre: '',
  pages: numberText(book.pages),
  year: numberText(book.publicationYear),
  seriesNumber: numberText(book.seriesNumber),
});

type Initial = Pick<
  EditBookState,
  | 'mode'
  | 'draft'
  | 'texts'
  | 'genresFrom'
  | 'genresChosen'
  | 'baseRev'
  | 'coverAction'
  | 'coverBytes'
  | 'dirty'
>;

function initialState(source: DraftSource): Initial {
  const start = (book: Book, coverAction: CoverAction) => ({
    draft: book,
    texts: textsOf(book),
    coverAction,
    coverBytes: coverAction.kind === 'set' ? coverAction.bytes : null,
    dirty: false,
    genresFrom: null,
    genresChosen: false,
  });
  switch (source.kind) {
    case 'new': {
      const { genres = [], genresFrom = 'openlibrary' } = source.pending ?? {};
      const isSuggested = genres.length > 0;
      return {
        ...start(
          isSuggested ? source.book.copyWith({ genres: sortedGenres(genres) }) : source.book,
          source.cover ? { kind: 'set', bytes: source.cover } : { kind: 'keep' },
        ),
        genresFrom: isSuggested ? genresFrom : null,
        mode: 'new',
        baseRev: null,
      };
    }
    case 'edit':
      return {
        ...start(source.snapshot.book, { kind: 'keep' }),
        mode: 'edit',
        baseRev: source.snapshot.rev,
      };
    case 'unfinished': {
      const { book, coverAction, mode, baseRev, texts, genresChosen } = source.form;
      return {
        ...start(book, coverAction),
        mode: mode === 'edit' ? 'edit' : 'new',
        baseRev,
        texts,
        genresChosen: genresChosen ?? false,
        dirty: true,
      };
    }
  }
}

export function createEditBookDraft(
  source: DraftSource,
  deps: EditBookDeps = {},
): StoreApi<EditBookState> {
  const initial = initialState(source);

  return createStore<EditBookState>((set, get) => {
    // Cover supersession (contract 4): every cover action takes a new token; a job's result
    // applies only while its token is still the latest. Its controller is aborted when replaced.
    let coverToken = 0;
    let coverAbort: AbortController | null = null;
    const coverWaiters: (() => void)[] = [];
    // Lifecycle: `start()` opens a session, its cleanup closes it; jobs of a closed session are
    // discarded. The initial jobs run until they finish or the user replaces them.
    let session = 0;
    let stopped = false;
    let openCleanup: (() => void) | null = null;
    let descriptionAbort: AbortController | null = null;
    const pending = source.kind === 'new' ? source.pending : undefined;
    let initialCoverWanted = pendingCover(pending) !== null;
    let descriptionWanted = !!(pending?.work || pending?.describe);
    // The description arrives later; it fills the field only if the user hasn't touched it.
    let descriptionTouched = false;
    // So do the genres; a word begun in their field counts as well.
    let genresTouched = false;
    let isSaved = false;
    const prepare = deps.prepareDownloaded ?? prepareDownloadedCover;
    /** Ends the running cover job. Waiters are released unless a new job takes over. */
    const supersedeCover = (releaseWaiters = true) => {
      coverToken++;
      coverAbort?.abort();
      coverAbort = null;
      if (get().coverJob === 'downloading') set({ coverJob: 'idle' });
      if (releaseWaiters) for (const w of coverWaiters.splice(0)) w();
    };
    /** A cover the user chose replaces the prefill's download for good. */
    const userCoverAction = () => {
      initialCoverWanted = false;
      supersedeCover();
    };

    // While a save runs the draft is read-only: the screen disables its inputs, and any change
    // that still arrives is ignored, so nothing typed during a save can be silently dropped by the
    // save's result.
    const edit = (change: (b: Book) => Book) => {
      if (get().saving) return;
      set({ draft: change(get().draft), dirty: true });
    };
    const editGenres = (genres: readonly BookGenre[]) => {
      if (get().saving) return;
      genresTouched = true;
      set({ genresFrom: null, genresChosen: true });
      edit((b) => b.copyWith({ genres: sortedGenres(genres) }));
    };
    /** Not a user edit, like the description: the prefill stays clean. */
    const suggestGenres = async (subjects: readonly string[], isCurrent: () => boolean) => {
      const genres = await defaultGenres(subjects, initial.draft.pages);
      if (genres.length === 0 || genresTouched || isSaved || get().saving || !isCurrent()) return;
      set({
        draft: get().draft.copyWith({ genres: sortedGenres(genres.map(listedGenre)) }),
        genresFrom: 'openlibrary',
      });
    };
    const readings = (f: (rs: Reading[]) => Reading[]) =>
      edit((b) => b.copyWith({ readings: f([...b.readings]) }));
    const atIndex = (i: number, f: (r: Reading) => Reading) =>
      readings((rs) => rs.map((r, j) => (j === i ? f(r) : r)));

    // Validation and the pending-cover question come before the save starts, so no cover job is
    // ever running while a save writes.
    const finishSave = async (
      opts: SaveOptions,
      run: () => Promise<SaveResult>,
    ): Promise<SaveResult> => {
      if (get().saving) return { kind: 'busy' };
      const error = validateDraft(get().draft);
      if (error) return { kind: 'invalid', error };
      if (get().coverJob === 'downloading') {
        if (!opts.withoutPendingCover) return { kind: 'cover-downloading' };
        userCoverAction(); // a late download is discarded
      }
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
      saving: false,
      setTexts: (changes) => {
        if (changes.genre) {
          genresTouched = true;
          set({ genresFrom: null });
        }
        set({ texts: { ...get().texts, ...changes } });
      },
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
      setSeries: (v) => edit((b) => b.copyWith({ series: emptyToNull(v) })),
      setSeriesNumber: (v) =>
        edit((b) => b.copyWith({ seriesNumber: v === '' ? null : seriesNumberOrNull(Number(v)) })),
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
      setRating: (tenths) => edit((b) => b.copyWith({ rating: tenths })),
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
      addGenre: (genre) => {
        const { genres } = get().draft;
        const key = genreKey(genre);
        if (countGenres(genres) >= MAX_GENRES || genres.some((each) => genreKey(each) === key))
          return;
        editGenres([...genres, genre]);
      },
      removeGenre: (genre) => {
        const { genres } = get().draft;
        // With every spelling of it that two libraries together have given the book.
        const others = genres.filter((each) => genreKey(each) !== genreKey(genre));
        if (others.length < genres.length) editGenres(others);
      },
      addReading: () => readings((rs) => [...rs, new Reading()]),
      removeReading: (i) => readings((rs) => rs.filter((_, j) => j !== i)),
      setReadingStartDate: (i, startDate) => atIndex(i, (r) => r.copyWith({ startDate })),
      setReadingFinishDate: (i, finishDate) => atIndex(i, (r) => r.copyWith({ finishDate })),
      setCustomReadingTime: (i, customReadingTime) =>
        atIndex(i, (r) => r.copyWith({ customReadingTime })),
      coverJob: 'idle',
      start: () => {
        if (openCleanup) return openCleanup; // already started, not yet cleaned up
        const mine = ++session;
        stopped = false;
        const downloader = deps.downloader;
        const cover = pendingCover(pending);
        if (downloader && cover && initialCoverWanted) {
          void get()
            .runCoverJob(async (signal) => {
              const r = await downloader.downloadCover(cover, signal);
              if (r.kind === 'found') return { kind: 'found', cover: r };
              if (r.kind === 'not-found') return { kind: 'not-found' };
              return { kind: 'failed', offline: r.offline, reason: r.reason };
            })
            .then((r) => {
              if (r.kind !== 'superseded') initialCoverWanted = false;
            });
        }
        const work = pending?.work;
        const ownText = pending?.describe;
        const ask = ownText
          ? async (signal: AbortSignal) => ({ description: await ownText(signal), subjects: [] })
          : downloader && work
            ? (signal: AbortSignal) => downloader.fetchWorkDetails(work, signal)
            : undefined;
        if (ask && descriptionWanted) {
          const controller = new AbortController();
          descriptionAbort = controller;
          const isCurrent = () => mine === session && !stopped;
          void ask(controller.signal).then(({ description: r, subjects }) => {
            if (!isCurrent()) return;
            descriptionWanted = false;
            void suggestGenres(subjects, isCurrent);
            if (descriptionTouched || r.kind !== 'found') return;
            // Not a user edit: the prefill stays clean (decision 8).
            set({ draft: get().draft.copyWith({ description: r.description }) });
          });
        }
        openCleanup = () => {
          if (mine !== session || stopped) return; // an older session's cleanup, or a repeat
          stopped = true;
          openCleanup = null;
          supersedeCover();
          descriptionAbort?.abort();
          descriptionAbort = null;
        };
        return openCleanup;
      },
      runCoverJob: async (fetch, opts = {}) => {
        if (stopped || get().saving) return { kind: 'superseded' };
        if (opts.userAction) initialCoverWanted = false;
        supersedeCover(false); // waiters wait for this job instead
        const token = coverToken;
        const controller = new AbortController();
        coverAbort = controller;
        set({ coverJob: 'downloading' });
        const current = () => token === coverToken;
        let result: CoverJobResult;
        try {
          const r = await fetch(controller.signal);
          if (!current()) return { kind: 'superseded' };
          if (r.kind === 'found') {
            const prepared = await prepare(r.cover);
            if (!current()) return { kind: 'superseded' };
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
      beginUserCoverAction: () => {
        if (!get().saving) userCoverAction();
      },
      setCover: (bytes, blurHash) => {
        if (get().saving) return;
        userCoverAction();
        set({
          coverAction: { kind: 'set', bytes },
          coverBytes: bytes,
          draft: get().draft.copyWith({ hasCover: true, blurHash }),
          dirty: true,
        });
      },
      removeCover: () => {
        if (get().saving) return;
        userCoverAction();
        set({
          coverAction: { kind: 'remove' },
          coverBytes: null,
          draft: get().draft.copyWith({ hasCover: false, blurHash: null }),
          dirty: true,
        });
      },
      save: (repo, clock, opts = {}) =>
        finishSave(opts, async () => {
          const { mode, baseRev, coverAction } = get();
          const draft = withCleanSeries(get().draft);
          if (mode === 'new') {
            const id = await repo.addBook(draft, coverAction, opts.formToken);
            isSaved = true;
            set({ dirty: false });
            return { kind: 'saved', id };
          }
          // Only the edit screen's Save sets date_modified (add_book_screen.dart:175).
          const book = draft.copyWith({ dateModified: DartDateTime.now(clock) });
          const res = await repo.updateBookIfUnchanged(book, baseRev!, coverAction, opts.formToken);
          if (res.kind === 'saved') {
            set({ draft: book, baseRev: res.rev, coverAction: { kind: 'keep' }, dirty: false });
            return { kind: 'saved', id: book.id! };
          }
          return res.kind === 'missing' ? { kind: 'missing' } : { kind: 'conflict' };
        }),
      overwrite: (repo, clock, opts = {}) =>
        finishSave(opts, async () => {
          const { coverAction, genresChosen } = get();
          const book = withCleanSeries(get().draft).copyWith({
            dateModified: DartDateTime.now(clock),
          });
          // The revision comes from the same locked write, so it always matches this content.
          const res = await repo.overwriteBook(book, coverAction, opts.formToken, {
            genresChosen,
          });
          if (res.kind === 'missing') return { kind: 'missing' };
          set({ draft: res.book, baseRev: res.rev, coverAction: { kind: 'keep' }, dirty: false });
          return { kind: 'saved', id: book.id! };
        }),
    };
  });
}
