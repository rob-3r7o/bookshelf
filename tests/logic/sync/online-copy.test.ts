import { gzipSync } from 'node:zlib';
import { describe, expect, test } from 'vitest';
import {
  canonicalBook,
  canonicalText,
  CopyError,
  MAX_COPY_BYTES,
  MAX_ENTRIES,
  MAX_UNPACKED_BYTES,
  packCopy,
  readCopy,
  schemaFor,
  type LibraryContent,
} from '../../../src/logic/sync/online-copy';
import { TAG_SEPARATOR } from '../../../src/model/book';
import { YearlyChallenge } from '../../../src/model/yearly-challenge';
import { book, progress, readings, uuid } from '../../core/merge/books';

const content = (part: Partial<LibraryContent> = {}): LibraryContent => ({
  books: [],
  goals: [],
  gone: new Map(),
  ...part,
});
const quote = (text: string, page: number | null, added: string) => ({ text, page, added });
const note = (text: string) => ({ values: { notes: text }, changed: '' });
const full = () =>
  book({
    uuid: uuid(1),
    title: 'Città; "invisibili" 🌆',
    subtitle: 'line\none',
    rating: 37,
    pages: 412,
    favourite: true,
    deleted: true,
    tags: ['b', 'a'].join(TAG_SEPARATOR),
    notes: ' kept as typed\r\n',
    series: 'Dune',
    seriesNumber: 1.5,
    readings: readings('1-5', '7-'),
    progress: progress('3:50', '3:end', '3:5'),
    quotes: [quote('later', 3, '2026-01-02'), quote('first', null, '2026-01-01')],
    versions: [note('z'), note('a')],
  });
const pack = (json: unknown) =>
  new Uint8Array(gzipSync(typeof json === 'string' ? json : JSON.stringify(json)));
const kindOf = (copy: Uint8Array<ArrayBuffer>) =>
  readCopy(copy).then(
    () => 'read',
    (error: unknown) => (error instanceof CopyError ? error.kind : error),
  );

describe('the copy online', () => {
  test('comes back as the same library, and says the same again', async () => {
    const library = content({
      books: [book({ uuid: uuid(2) }), full()],
      goals: [new YearlyChallenge(2026, 12, null, { books: 1, pages: null })],
      gone: new Map([[uuid(9), 1_700_000_000_000]]),
    });
    const text = await canonicalText(library);
    const read = await readCopy((await packCopy(library, text)) as Uint8Array<ArrayBuffer>);
    expect(await canonicalText(read)).toBe(text);
    expect(read.books.map((b) => b.uuid)).toEqual([uuid(1), uuid(2)]);
    expect(read.books[0]!.notes).toBe(' kept as typed\r\n');
    expect(read.books[0]!.progress).toEqual(full().progress);
    expect(read.gone).toEqual(library.gone);
    expect(read.goals).toEqual(library.goals);
  });

  test('is the same text whatever the order, the ids and the covers of the device', async () => {
    const one = content({
      books: [full(), book({ uuid: uuid(2), rating: 0, subtitle: '' })],
      goals: [new YearlyChallenge(2025, 5, null), new YearlyChallenge(2026, 6, null)],
      gone: new Map([
        [uuid(8), 1],
        [uuid(9), 2],
      ]),
    });
    const mine = full();
    const other = content({
      books: [
        book({ uuid: uuid(2), hasCover: true, blurHash: 'x' }),
        mine.copyWith({
          uuid: uuid(1).toUpperCase(),
          tags: ['a', 'b'].join(TAG_SEPARATOR),
          quotes: [...mine.quotes].reverse(),
          versions: [...mine.versions].reverse(),
        }),
      ],
      goals: [
        new YearlyChallenge(2026, 6, null),
        new YearlyChallenge(2026, 7, null), // never shown
        new YearlyChallenge(2025, 5, null),
        new YearlyChallenge(2024, null, null),
      ],
      gone: new Map([...one.gone].reverse()),
    });
    expect(await canonicalText(other)).toBe(await canonicalText(one));
  });

  test('tells every difference that matters', () => {
    const texts = [
      full(),
      full().copyWith({ rating: 38 }),
      full().copyWith({ deleted: false }),
      full().copyWith({ notes: 'other' }),
      full().copyWith({ progress: progress('3:5', '3:end', '3:50') }),
      full().copyWith({ status: 0, versions: [] }),
      full().copyWith({ seriesNumber: 0 }),
      full().copyWith({ quotes: [] }),
    ].map(canonicalBook);
    expect(new Set(texts).size).toBe(texts.length);
  });

  test('does not touch the book it is made from', () => {
    const mine = full();
    const before = JSON.stringify(mine);
    canonicalBook(mine);
    expect(JSON.stringify(mine)).toBe(before);
  });
});

describe('a copy that cannot be used is refused whole', () => {
  const valid = async (change: (copy: Record<string, unknown[]>) => void) => {
    const json = JSON.parse(
      await canonicalText(content({ books: [full(), book({ uuid: uuid(2) })] })),
    ) as Record<string, unknown[]>;
    change(json);
    return kindOf(pack(json));
  };
  const first = (json: Record<string, unknown[]>) => json.books![0] as Record<string, unknown>;

  test('a newer app wrote it', async () => {
    expect(await valid(() => undefined)).toBe('read');
    expect(await valid((copy) => Object.assign(copy, { format: 2 }))).toBe('newer');
    expect(await valid((copy) => Object.assign(copy, { schema: 9999 }))).toBe('newer');
    expect(await valid((copy) => Object.assign(copy, { schema: 8 }))).toBe('damaged');
  });

  test.each<[string, (copy: Record<string, unknown[]>) => void]>([
    ['no books', (copy) => delete copy.books],
    ['a book without a uuid', (copy) => delete first(copy).uuid],
    ['the same book twice', (copy) => copy.books!.push(copy.books![0])],
    ['a book that is also gone', (copy) => copy.gone!.push([uuid(1), 5])],
    ['no date', (copy) => delete first(copy).date_added],
    ['a wrong type', (copy) => Object.assign(first(copy), { pages: 'many' })],
    ['a wrong reading', (copy) => Object.assign(first(copy), { readings: 'x|y|z' })],
    ['a text the database refuses', (copy) => Object.assign(first(copy), { notes: 'a@@@@@b' })],
    ['format 0', (copy) => Object.assign(copy, { format: 0 })],
    ['notes missing', (copy) => delete first(copy).notes],
    ['quotes that cannot be read', (copy) => Object.assign(first(copy), { bs_quotes: '[{' })],
    [
      'genres in a copy of a schema without them',
      (copy) =>
        Object.assign(copy, { schema: 9 }) &&
        Object.assign(first(copy), { bs_genres: '["g:crime"]' }),
    ],
    [
      'genres in another order',
      (copy) => Object.assign(first(copy), { bs_genres: '["g:crime","c:A"]' }),
    ],
    ['half a quote', (copy) => Object.assign(first(copy), { bs_quotes: '[{"text":1}]' })],
    ['a version of nothing', (copy) => Object.assign(first(copy), { bs_versions: '[{}]' })],
    ['progress cut off', (copy) => Object.assign(first(copy), { bs_progress: '2026-01-01|' })],
    ['something nobody knows', (copy) => Object.assign(first(copy), { extra: 1 })],
    ['a wrong marker', (copy) => copy.gone!.push([uuid(3), 'yesterday'])],
    ['a wrong goal', (copy) => copy.goals!.push({ year: 'x' })],
  ])('%s', async (_name, change) => {
    expect(await valid(change)).toBe('damaged');
  });

  test('not a copy at all, or half of one', async () => {
    expect(await kindOf(new Uint8Array([1, 2, 3]))).toBe('damaged');
    expect(await kindOf(pack('null'))).toBe('damaged');
    expect(await kindOf(pack('{"format":1'))).toBe('damaged');
    const whole = pack(await canonicalText(content({ books: [full()] })));
    expect(await kindOf(whole.slice(0, -9))).toBe('damaged');
  });

  test('small when packed, far too long when read', async () => {
    const bomb = pack(' '.repeat(MAX_UNPACKED_BYTES + 1));
    expect(bomb.byteLength).toBeLessThan(MAX_COPY_BYTES);
    expect(await kindOf(bomb)).toBe('too-big');
  });

  test('one book with endless readings is refused before they are read', async () => {
    const many = (json: Record<string, unknown[]>) =>
      Object.assign(first(json), { readings: '||1;'.repeat(MAX_ENTRIES + 1) });
    expect(await valid(many)).toBe('too-big');
    // The last one has no mark behind it.
    const oneMore = (json: Record<string, unknown[]>) =>
      Object.assign(first(json), {
        readings: Array(MAX_ENTRIES + 1)
          .fill('||1')
          .join(';'),
        tags: null,
        bs_progress: null,
        bs_quotes: null,
        bs_versions: null,
      });
    expect(await valid(oneMore)).toBe('too-big');
  });

  test('one that is too big is not sent', async () => {
    const library = content({ books: [full()] });
    await expect(packCopy(library, 'x'.repeat(MAX_UNPACKED_BYTES + 1))).rejects.toThrow('too-big');
    const noise = () =>
      Buffer.from(crypto.getRandomValues(new Uint8Array(65536))).toString('base64');
    const long = Array.from({ length: 90 }, noise).join('');
    await expect(packCopy(library, long)).rejects.toThrow('too-big');
  });
});

test('without a genre it is written as before there were any, for devices with an older app', async () => {
  const plain = content({ books: [full()] });
  expect(schemaFor(plain, 0)).toBe(9);
  expect(await canonicalText(plain, 9)).not.toContain('genres');
  const genres = content({ books: [full().copyWith({ genres: ['c:Epic', 'g:fantasy'] })] });
  expect(schemaFor(genres, 9)).toBe(10);
  // And never back: the server would refuse it.
  expect(schemaFor(plain, 10)).toBe(10);
  const read = await readCopy(
    (await packCopy(genres, await canonicalText(genres))) as Uint8Array<ArrayBuffer>,
  );
  expect(read.books[0]!.genres).toEqual(['c:Epic', 'g:fantasy']);
  await expect(packCopy(genres, await canonicalText(genres, 9))).rejects.toThrow('damaged');
});
