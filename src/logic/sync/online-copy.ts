// The copy of a library that is kept online (plans/sync/protocol.md): gzipped JSON, which only the
// devices read. Two libraries that say the same make the same text, on every device: that is how a
// device knows that it has nothing to send. No Dart counterpart.
import { runInSlices } from '../../core/helpers/in-slices';
import { WEB_SCHEMA_VERSION } from '../../database/web-migrations';
import { Book, TAG_SEPARATOR, type BookJSON } from '../../model/book';
import { versionsToString } from '../../model/other-version';
import { quotesToString } from '../../model/quote';
import { YearlyChallenge } from '../../model/yearly-challenge';
import { readLimited } from '../../resources/read-limited';

export const COPY_FORMAT = 1;
/** As the server has it (server/sync-protocol.ts). */
export const MAX_COPY_BYTES = 5 * 1024 * 1024;
export const MAX_UNPACKED_BYTES = 40 * 1024 * 1024;
export const MAX_BOOKS = 50_000;
export const MAX_GONE = 100_000;
/** Tags, readings, progress, quotes, genres and other versions of all books: each takes far more room when read. */
export const MAX_ENTRIES = 300_000;
/** The first schema that was ever sent. A later one must still read the copies from here on. */
const FIRST_SCHEMA = 9;
/** From here on books have genres. */
const GENRES_SCHEMA = 10;

export interface LibraryContent {
  /** Each with its own uuid. */
  readonly books: readonly Book[];
  readonly goals: readonly YearlyChallenge[];
  /** Books that were deleted for good: uuid and when (ms). */
  readonly gone: ReadonlyMap<string, number>;
}

/** `newer`: written by a later version of the app. */
export class CopyError extends Error {
  constructor(readonly kind: 'damaged' | 'newer' | 'too-big') {
    super(`Online copy: ${kind}`);
    this.name = 'CopyError';
  }
}

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
/** The database refuses this in a text: it separates the books of a backup. */
const SEPARATOR = '@@@@@';

const compare = <T extends string | number>(a: T, b: T) => (a < b ? -1 : a > b ? 1 : 0);

type CopiedBook = Omit<BookJSON, 'id' | 'has_cover' | 'blur_hash'>;

/** Without what is only this device's: the id and the cover, which is not in the copy. */
function copiedBook(book: Book): CopiedBook {
  const copied: Partial<BookJSON> & CopiedBook = book.toJSON();
  delete copied.id;
  delete copied.has_cover;
  delete copied.blur_hash;
  if (book.uuid === null) throw new Error('Online copy: a book without a uuid');
  copied.uuid = book.uuid.toLowerCase();
  // Two ways to say nothing are one.
  for (const column of NULLABLE_TEXTS) if (copied[column] === '') copied[column] = null;
  for (const column of NULLABLE_NUMBERS) if (copied[column] === 0) copied[column] = null;
  // Lists whose order says nothing. Readings and progress keep theirs.
  if (copied.tags !== null) copied.tags = book.tagList.sort(compare).join(TAG_SEPARATOR);
  const quotes = quotesToString(
    [...book.quotes].sort(
      (a, b) =>
        compare(a.added, b.added) || compare(a.text, b.text) || compare(a.page ?? -1, b.page ?? -1),
    ),
  );
  if (quotes !== null) copied.bs_quotes = quotes;
  const versions = versionsToString(
    book.versions
      .map((version) => ({ version, text: versionsToString([version])! }))
      .sort((a, b) => compare(a.text, b.text))
      .map(({ version }) => version),
  );
  if (versions !== null) copied.bs_versions = versions;
  return copied;
}
const NULLABLE_TEXTS = [
  'subtitle',
  'description',
  'publisher',
  'isbn',
  'olid',
  'tags',
  'my_review',
  'notes',
] as const;
const NULLABLE_NUMBERS = ['rating', 'pages', 'publication_year'] as const;

/**
 * The schema that the copy of `content` needs. Devices with an older app go on with a copy as long as
 * nothing is in it that they do not know: a library without genres is written as it always was. The
 * server takes no older schema than that of the copy which is there (`online`; 0 without one).
 */
export const schemaFor = ({ books }: LibraryContent, online: number): number =>
  Math.max(online, books.some(({ genres }) => genres.length > 0) ? GENRES_SCHEMA : FIRST_SCHEMA);

/** One text for each book, which is the same for two books that say the same. */
export const canonicalBook = (book: Book): string => JSON.stringify(copiedBook(book));

/** Of two goals for a year the app shows the first; one that sets nothing is none. */
function copiedGoals(goals: readonly YearlyChallenge[]): YearlyChallenge[] {
  const byYear = new Map<number, YearlyChallenge>();
  for (const goal of goals) if (!byYear.has(goal.year)) byYear.set(goal.year, goal);
  return [...byYear.values()]
    .filter(({ books, pages, monthly }) => books !== null || pages !== null || monthly !== null)
    .sort((a, b) => a.year - b.year);
}

function* canonicalSteps(
  { books, goals, gone }: LibraryContent,
  schema: number,
): Generator<void, string> {
  const texts: [uuid: string, text: string][] = [];
  for (const book of books) {
    texts.push([book.uuid?.toLowerCase() ?? '', canonicalBook(book)]);
    yield;
  }
  texts.sort(([a], [b]) => compare(a, b));
  const markers = [...gone].sort(([a], [b]) => compare(a, b));
  return (
    `{"format":${COPY_FORMAT},"schema":${schema},` +
    `"books":[${texts.map(([, text]) => text).join(',')}],` +
    `"goals":${JSON.stringify(copiedGoals(goals))},"gone":${JSON.stringify(markers)}}`
  );
}

/** The text of the copy. Two libraries say the same exactly when these are equal. */
export const canonicalText = (
  content: LibraryContent,
  schema = WEB_SCHEMA_VERSION,
): Promise<string> => runInSlices(canonicalSteps(content, schema));

/**
 * Throws `CopyError('too-big')` for what no device would read, or the server not take. It is read
 * back before it leaves: a copy that no device can read would stop them all.
 */
export async function packCopy(content: LibraryContent, text: string): Promise<Uint8Array> {
  if (content.books.length > MAX_BOOKS || content.gone.size > MAX_GONE)
    throw new CopyError('too-big');
  const plain = new Blob([text]);
  if (plain.size > MAX_UNPACKED_BYTES) throw new CopyError('too-big');
  const packed = await readLimited(
    new Response(plain.stream().pipeThrough(new CompressionStream('gzip'))),
    MAX_COPY_BYTES,
  );
  if (packed === null) throw new CopyError('too-big');
  await readCopy(packed as Uint8Array<ArrayBuffer>);
  return packed;
}

/**
 * Reads all of a copy or nothing of it: throws `CopyError`. The models forgive what is damaged and
 * leave it out, which here would delete it on every device. So what was read has to say exactly
 * what the copy says.
 */
export async function readCopy(packed: Uint8Array<ArrayBuffer>): Promise<LibraryContent> {
  if (packed.byteLength > MAX_COPY_BYTES) throw new CopyError('too-big');
  let text: string;
  let json: unknown;
  try {
    const plain = await readLimited(
      new Response(new Blob([packed]).stream().pipeThrough(new DecompressionStream('gzip'))),
      MAX_UNPACKED_BYTES,
    );
    if (plain === null) throw new CopyError('too-big');
    text = new TextDecoder('utf-8', { fatal: true }).decode(plain);
    json = JSON.parse(text);
  } catch (error) {
    throw error instanceof CopyError ? error : new CopyError('damaged');
  }
  if (typeof json !== 'object' || json === null) throw new CopyError('damaged');
  const { format, schema, books, goals, gone } = json as Record<string, unknown>;
  if (!isCount(format) || !isCount(schema)) throw new CopyError('damaged');
  if (format > COPY_FORMAT || schema > WEB_SCHEMA_VERSION) throw new CopyError('newer');
  if (format !== COPY_FORMAT || schema < FIRST_SCHEMA) throw new CopyError('damaged');
  if (!Array.isArray(books) || !Array.isArray(goals) || !Array.isArray(gone))
    throw new CopyError('damaged');
  if (books.length > MAX_BOOKS || gone.length > MAX_GONE) throw new CopyError('too-big');
  try {
    const content = await runInSlices(contentSteps(books, goals, gone));
    // An app of that schema would refuse it, and nothing would tell it that it is too old.
    if (schemaFor(content, 0) > schema) throw new Error('schema');
    if ((await canonicalText(content, schema)) !== text) throw new Error('not as it is written');
    return content;
  } catch (error) {
    throw error instanceof CopyError ? error : new CopyError('damaged');
  }
}

const isCount = (value: unknown): value is number =>
  Number.isSafeInteger(value) && (value as number) >= 0;

/** Throws at the first thing that is not as this app writes it: half a library is worse than none. */
function* contentSteps(
  books: readonly unknown[],
  goals: readonly unknown[],
  gone: readonly unknown[],
): Generator<void, LibraryContent> {
  const uuids = new Set<string>();
  const take = (uuid: unknown): string => {
    if (typeof uuid !== 'string' || !UUID.test(uuid) || uuids.has(uuid)) throw new Error('uuid');
    uuids.add(uuid);
    return uuid;
  };
  const read: Book[] = [];
  let entries = 0;
  for (const item of books) {
    const entry = record(item);
    take(entry.uuid);
    // Before they are read.
    entries += entriesIn(entry);
    if (entries > MAX_ENTRIES) throw new CopyError('too-big');
    // Without a date the clock of this device would be asked, and each would say something else.
    if (typeof entry.date_added !== 'string' || typeof entry.date_modified !== 'string')
      throw new Error('date');
    if (Object.values(entry).some((v) => typeof v === 'string' && v.includes(SEPARATOR)))
      throw new Error('separator');
    read.push(Book.fromJSON({ ...entry, id: null, has_cover: 0, blur_hash: null }));
    yield;
  }
  const markers = new Map<string, number>();
  for (const item of gone) {
    if (!Array.isArray(item) || item.length !== 2 || !isCount(item[1])) throw new Error('gone');
    markers.set(take(item[0]), item[1]);
  }
  return {
    books: read,
    goals: goals.map((goal) => YearlyChallenge.fromJSON(record(goal))),
    gone: markers,
  };
}

/** At least as many as the lists of the book have. */
function entriesIn({
  tags,
  readings,
  bs_progress,
  bs_quotes,
  bs_versions,
  bs_genres,
}: Record<string, unknown>) {
  let count = 0;
  // Between entries: there is one more than marks.
  for (const list of [tags, readings, bs_progress, bs_genres])
    if (typeof list === 'string' && list) count++;
  for (const [list, mark] of [
    [tags, TAG_SEPARATOR],
    [readings, ';'],
    [bs_progress, ';'],
    [bs_quotes, '{'],
    [bs_versions, '{'],
    [bs_genres, '","'],
  ] as const)
    if (typeof list === 'string')
      for (let at = list.indexOf(mark); at >= 0; at = list.indexOf(mark, at + mark.length)) count++;
  return count;
}

function record(value: unknown): Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) throw new Error('entry');
  return value as Record<string, unknown>;
}
