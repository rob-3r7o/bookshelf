// "For later" on a suggestion: the book goes into the library at once, without a form, its cover
// follows, and the message can take it back (plans/phase-10.md contract 9). No Dart counterpart.
import { BookStatus } from '../../core/constants/enums/book-status';
import { currentCoverGeneration, type Library } from '../../core/helpers/backup/backup-general';
import type { SqlRow } from '../../database/sql-db';
import type { Book } from '../../model/book';
import { LEAST_COVER_WIDTH } from '../../model/discover/cover-size';
import { plainText, similarAuthors, titleKey } from '../../model/discover/text-key';
import { readCoverOf } from '../../resources/covers';
import { canonicalIsbn } from '../../resources/open-library-ids';
import { Repository } from '../../resources/repository';
import type { AppStores } from '../../ui/app-shell/app-stores';
import { listSlug } from '../../ui/app-shell/routes';
import { newBookDefaults } from '../../ui/search-ol-screen/new-book-defaults';
import {
  downloadCover,
  type CoverDownloadResult,
  type CoverTarget,
  type DownloadedCover,
} from '../open-library/download-cover';
import { FORM_LIMITS } from '../open-library/form-limits';
import { prepareDownloadedCover, type PreparedCover } from '../open-library/prepare-cover';
import type { NewBookDefaults } from '../open-library/types';
import type { DiscoverBook } from './contract';
import { suggestedBook } from './suggestion-prefill';

export type AddedSuggestion =
  /**
   * `cover` settles once the cover is stored, or when there is none to be had; it never rejects.
   * Without a connection it is 'failed' at once, and the cover comes when the connection does, as
   * long as the app is open.
   */
  | { kind: 'added'; id: number; cover: Promise<'stored' | 'none' | 'failed'> }
  /** The library has it already (any list, not the trash). */
  | { kind: 'present'; id: number };

/** A book added here and not taken back: what `undoAdd` compares it with. */
interface Added {
  /** The book as stored, without its cover. */
  asAdded: string;
  isbn: string | null;
  olid: string | null;
  /** The covers generation: a restore makes another one. */
  generation: string;
  /** The cover meant for the book; `stored` once the book has it. */
  cover: Uint8Array | null;
  stored: boolean;
  /** Taken back, or gone: a cover on its way is dropped. */
  removed: boolean;
  abort: AbortController;
  /** Ends the wait for a connection. */
  wait: AbortController;
}

export interface AddSuggestionDeps {
  repo: Pick<Repository, 'write' | 'setCoverIfStillMissing'>;
  lib: Pick<Library, 'db' | 'covers'>;
  /** What a new book starts from, read when the reader acts. */
  defaults(): NewBookDefaults;
  download(target: CoverTarget, signal: AbortSignal): Promise<CoverDownloadResult>;
  prepare(cover: DownloadedCover): Promise<PreparedCover>;
  /** The books added and not taken back, by id. */
  added: Map<number, Added>;
}

/** By library, so that every page's deps see the same books. */
const addedBooks = new WeakMap<object, Map<number, Added>>();
/** So many of the latest can be taken back: each keeps its cover in memory. */
const UNDOABLE = 20;

/** Collects what adding needs from the app's stores. */
export function addSuggestionDeps(
  stores: Pick<AppStores, 'listsOrder' | 'tabIndex' | 'defaultFormat' | 'defaultTags'>,
  lib: Library,
): AddSuggestionDeps {
  let added = addedBooks.get(lib);
  if (!added) addedBooks.set(lib, (added = new Map<number, Added>()));
  return {
    repo: new Repository(lib),
    lib,
    defaults: () => newBookDefaults(stores, listSlug(BookStatus.forLater)),
    download: (target, signal) => downloadCover(target, { signal }),
    prepare: prepareDownloadedCover,
    added,
  };
}

/** No text may hold the separator of backup files: the database would refuse the book. */
const storable = (text: string): string => text.replace(/@{5,}/g, '@@@@');

function withoutSeparators(book: Book): Book {
  return book.copyWith({
    title: storable(book.title),
    author: storable(book.author),
    publisher: book.publisher === null ? null : storable(book.publisher),
    series: book.series === null ? null : storable(book.series),
    description: book.description === null ? null : storable(book.description),
  });
}

/**
 * The library's copy of the suggestion, as `OwnBook` rows of the books that are not in the trash
 * show it: the book the engine saw, the same work or ISBN, or the same title by the same author.
 * In doubt it is another book: a second copy can be deleted.
 */
function presentId(rows: SqlRow[], suggestion: DiscoverBook, book: Book): number | null {
  const title = titleKey(book.title);
  const author = plainText(book.author);
  const isbn = canonicalIsbn(suggestion.chart?.isbn ?? null);
  const row = rows.find((row) => {
    const itsTitle = String(row.title);
    const itsAuthor = String(row.author);
    return (
      row.id === suggestion.own?.id ||
      (suggestion.work !== null && row.olid === suggestion.work) ||
      (isbn !== null && typeof row.isbn === 'string' && canonicalIsbn(row.isbn) === isbn) ||
      (itsTitle === book.title && itsAuthor === book.author) ||
      (title !== '' &&
        titleKey(itsTitle) === title &&
        (plainText(itsAuthor) === author || similarAuthors(book.author, itsAuthor)))
    );
  });
  return row ? Number(row.id) : null;
}

/** What a book is apart from its cover, which this module adds itself. */
const asStored = (book: Book): string =>
  JSON.stringify(book.copyWith({ hasCover: false, blurHash: null }).toJSON(false));

/** Settles when the browser reports a connection again; never once `signal` is aborted. */
const backOnline = (signal: AbortSignal): Promise<void> =>
  new Promise((resolve) =>
    window.addEventListener('online', () => resolve(), { once: true, signal }),
  );

/** One try to download and store the cover; 'offline' when there was no connection for it. */
async function tryCover(
  id: number,
  cover: NonNullable<DiscoverBook['cover']>,
  record: Added,
  deps: AddSuggestionDeps,
): Promise<'stored' | 'none' | 'failed' | 'offline'> {
  try {
    const target = cover.from === 'openlibrary' ? { coverId: cover.id } : { apple: cover.path };
    const result = await deps.download(target, record.abort.signal);
    if (record.removed || result.kind === 'not-found') return 'none';
    if (result.kind === 'error') {
      return result.offline || navigator.onLine === false ? 'offline' : 'failed';
    }
    if (result.width < LEAST_COVER_WIDTH) return 'none';
    const prepared = await deps.prepare(result);
    record.cover = prepared.bytes;
    // Not if the book is gone, restored, edited as to its ISBN or work, or has a cover of its own.
    const written = await deps.repo.setCoverIfStillMissing(
      id,
      { isbn: record.isbn, olid: record.olid, coversGeneration: record.generation },
      prepared.bytes,
      prepared.blurHash,
      { stillWanted: () => !record.removed },
    );
    record.stored = written === 'written';
    return record.stored ? 'stored' : 'none';
  } catch (e) {
    if (record.removed) return 'none';
    console.warn('The cover of a suggested book was not stored', e);
    return 'failed';
  }
}

async function fetchCover(
  id: number,
  cover: DiscoverBook['cover'],
  record: Added,
  deps: AddSuggestionDeps,
): Promise<'stored' | 'none' | 'failed'> {
  if (cover === null) return 'none';
  const outcome = await tryCover(id, cover, record, deps);
  if (outcome !== 'offline') return outcome;
  // Once more when the connection is back; nobody is kept waiting for that.
  void backOnline(record.wait.signal).then(() => tryCover(id, cover, record, deps));
  return 'failed';
}

/** Puts the book on the list for later, at once; its cover follows. */
export async function addForLater(
  suggestion: DiscoverBook,
  deps: AddSuggestionDeps,
  extra: { description?: string | null } = {},
): Promise<AddedSuggestion> {
  const description = extra.description
    ?.trim()
    .slice(0, FORM_LIMITS.description)
    .replace(/[\ud800-\udbff]$/, ''); // no half of a character
  const book = withoutSeparators(
    suggestedBook(suggestion, BookStatus.forLater, deps.defaults()).copyWith({
      description: description || null,
    }),
  );
  // Looked for and inserted under one lock, so two quick taps add the book once.
  const result = await deps.repo.write(
    async (c) => {
      const rows = await deps.lib.db.select(
        'SELECT id, title, author, isbn, olid FROM booksTable WHERE deleted = 0',
      );
      const present = presentId(rows, suggestion, book);
      if (present !== null) return { id: present, record: null };
      const id = await c.createBook(book);
      const stored = (await c.getBook(id))!;
      const record: Added = {
        asAdded: asStored(stored),
        isbn: stored.isbn,
        olid: stored.olid,
        generation: await currentCoverGeneration(deps.lib.db),
        cover: null,
        stored: false,
        removed: false,
        abort: new AbortController(),
        wait: new AbortController(),
      };
      return { id, record };
    },
    ({ id, record }) => (record ? [id] : null),
  );
  const { id, record } = result;
  if (record === null) return { kind: 'present', id };
  deps.added.set(id, record);
  if (deps.added.size > UNDOABLE) {
    const [oldest, { wait }] = deps.added.entries().next().value!;
    wait.abort();
    deps.added.delete(oldest);
  }
  return { kind: 'added', id, cover: fetchCover(id, suggestion.cover, record, deps) };
}

/** Whether nobody has changed the book since it was added, apart from the cover that came after. */
async function unchanged(book: Book, record: Added, deps: AddSuggestionDeps): Promise<boolean> {
  // A restore brought other books: nothing is taken back after it.
  if ((await currentCoverGeneration(deps.lib.db)) !== record.generation) return false;
  if (asStored(book) !== record.asAdded) return false;
  if (!book.hasCover) return !record.stored; // else the reader removed the cover
  const bytes = await readCoverOf(deps.lib, book.id!);
  return (
    record.cover !== null &&
    bytes?.length === record.cover.length &&
    bytes.every((byte, i) => byte === record.cover![i])
  );
}

/** Takes back a book that was just added, for good, unless somebody has changed it since. */
export async function undoAdd(
  id: number,
  deps: AddSuggestionDeps,
): Promise<'removed' | 'changed' | 'missing'> {
  const record = deps.added.get(id);
  const outcome = await deps.repo.write(
    async (c) => {
      const book = await c.getBook(id);
      if (book === null) return 'missing';
      if (record === undefined || !(await unchanged(book, record, deps))) return 'changed';
      await c.deleteBooks(new Set([id]));
      return 'removed';
    },
    (result) => (result === 'removed' ? [id] : null),
  );
  if (outcome !== 'changed' && record) {
    record.removed = true;
    record.abort.abort();
    record.wait.abort();
    deps.added.delete(id);
  }
  return outcome;
}
