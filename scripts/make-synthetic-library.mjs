// Writes a large synthetic Openreads v5 backup (default 3,000 books) for performance and UI tests
// (P2-12, P2-13). Everything is invented from word lists; the output is deterministic (seeded
// PRNG: same arguments, same bytes) and is NOT committed, it goes to a scratch path.
//
// The JSON uses Openreads' own key order and value rules, like scripts/make-synthetic-backup.mjs
// (which documents them): Book.toJSON key order, statuses 0..3, rating 0..50, readings
// "start|finish|customReadingTimeMs" joined by ";", dates as Dart toIso8601String.
//
// Usage: node scripts/make-synthetic-library.mjs [count=3000] [outPath] [seed=1] [--real-covers[=dir]] [--status=N] [--no-deleted]
//   default outPath: <os tmpdir>/bookshelf-synthetic-<count>.backup
//   --real-covers: use the 1024 px JPEGs in dir (default tests/fixtures/perf, made by
//   scripts/make-perf-covers.py), rotating, instead of the tiny 8x12 ones. Each book's copy gets
//   its own JPEG comment segment so the bytes differ per book. Write the dir as
//   `--real-covers=dir` or `--real-covers dir` (an existing directory right after the flag).
//   --status=N (0 read, 1 in progress, 2 planned, 3 abandoned): every book gets that status;
//   --no-deleted: nothing in the trash. Together: one list that shows all `count` books.
import { Buffer } from 'node:buffer';
import console from 'node:console';
import process from 'node:process';
import { mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { strToU8, zipSync } from 'fflate';

// 8x12 baseline JPEG (same bytes as make-synthetic-backup.mjs); each cover gets a COM segment
// with its book id so covers differ.
const BASE_JPEG = Buffer.from(
  '/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAA0JCgsKCA0LCgsODg0PEyAVExISEyccHhcgLikxMC4pLSwzOko+MzZGNywtQFdBRkxOUlNSMj5aYVpQYEpRUk//2wBDAQ4ODhMREyYVFSZPNS01T09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT0//wAARCAAMAAgDASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9oADAMBAAIRAxEAPwCCiiiu45T/2Q==',
  'base64',
);
// Inserts a COM segment with the book id right after the SOI marker of `jpeg`.
function withComment(jpeg, id) {
  const text = Buffer.from(`bookshelf synthetic cover ${id}`, 'latin1');
  const com = Buffer.alloc(4);
  com.writeUInt16BE(0xfffe, 0);
  com.writeUInt16BE(text.length + 2, 2);
  return new Uint8Array(Buffer.concat([jpeg.subarray(0, 2), com, text, jpeg.subarray(2)]));
}
const cover = (id) => withComment(BASE_JPEG, id);
const BLUR_HASH = 'LEHV6nWB2yk8pyo0adR*.7kCMdnj';

// mulberry32: small seeded PRNG.
function prng(seed) {
  let a = seed >>> 0;
  const next = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return {
    next,
    int: (lo, hi) => lo + Math.floor(next() * (hi - lo + 1)), // inclusive
    chance: (p) => next() < p,
    pick: (arr) => arr[Math.floor(next() * arr.length)],
  };
}

const ADJECTIVES = [
  'Quiet',
  'Hollow',
  'Amber',
  'Silver',
  'Forgotten',
  'Northern',
  'Last',
  'Hidden',
  'Brittle',
  'Crimson',
  'Wandering',
  'Gentle',
  'Distant',
  'Salt',
  'Paper',
  'Midnight',
  'Winter',
  'Borrowed',
  'Velvet',
  'Restless',
  'Éphémère',
  'Último',
  'Grüne',
  'Ñandú',
  'Žlutý',
  'Łagodny',
  'Östlig',
];
const NOUNS = [
  'Lighthouse',
  'Orchard',
  'Cartographer',
  'Harbor',
  'Garden',
  'Clockmaker',
  'River',
  'Library',
  'Winter',
  'Atlas',
  'Violin',
  'Meridian',
  'Almanac',
  'Station',
  'Bridge',
  'Archive',
  'Lantern',
  'Season',
  'Island',
  'Letter',
  'Café',
  'Señora',
  'Straße',
  'Marché',
  'Teahouse',
  'Kite',
];
const PLACES = [
  'Quillan Bay',
  'Marrow Fen',
  'Oakhollow',
  'Port Elderly',
  'the Salt Road',
  'Vennmoor',
  'Little Brindle',
  'Tessaly',
  'Aldermere',
  'Cinder Hill',
  'São Ventura',
  'Zürichsee',
];
const ARTICLES = ['The', 'A', 'An', 'Il', 'La', 'Les', 'Der', 'El'];
const CJK_TITLES = ['星の図書館', '静かな港', '紙の季節', '遠い灯台', '夜の庭園', '冬の地図'];
const EMOJI = ['🌱', '📚', '🌊', '🔥', '🌙'];
const FIRST = [
  'Maren',
  'Lucia',
  'Tomas',
  'Ines',
  'Dara',
  'Pip',
  'Odile',
  'Bram',
  'Sunniva',
  'Kofi',
  'Elodie',
  'Mateusz',
  'Yara',
  'Henrik',
  'Noor',
  'Åsa',
  'Íñigo',
  'Zoë',
  'Anselm',
  'Mirela',
  'Takumi',
  'Cormac',
  'Léa',
  'Radek',
  'Ottilie',
];
const LAST = [
  'Holloway',
  'Ferrandi',
  'Reyes-Lind',
  'Oyelaran',
  'Quint',
  'Marchetti',
  'Vasseur',
  'Okonkwo',
  'Brandt',
  'Nakamura',
  "O'Rourke",
  'Śliwa',
  'Lindqvist',
  'Haddad',
  'Moreau',
  'Castañeda',
  'Petrović',
  'Ashdown',
  'Verhoeven',
  'Kowalczyk',
  'Dubois',
  'Mäkinen',
  'Fontaine',
  'Iyer',
];
const PUBLISHERS = [
  'Harbor & Pine',
  'Small Hours Press',
  'Lantern Row Books',
  'Quillfeather',
  'North Fen Editions',
  'Éditions du Marais',
  'Verlag Grüner Hund',
  'Casa Editrice Aurora',
  'Paper Kite',
  'Amber Ledger',
  'Tidewater House',
  'Hollow Oak',
  'Salt & Sage',
  'Midnight Annex',
  'Brindle Books',
  'Cinder Press',
  'Meridian Works',
  'Velvet Spine',
  'Orchard Lane',
  'Zenit Kiadó',
  'Wanderer Publishing',
  'Brittle Leaf',
  'Last Light Editions',
  'Gentle Giant Books',
];
const TAGS = [
  'fiction',
  'non-fiction',
  'sea',
  'favourites',
  'to read',
  'classic',
  'mystery',
  'sci-fi',
  'fantasy',
  'history',
  'biography',
  'poetry',
  'short stories',
  'travel',
  'cooking',
  'science',
  'philosophy',
  'gift',
  'borrowed',
  'book club',
  'series',
  'comics',
  'essays',
  'thriller',
  'romance',
  'young adult',
  'horror',
  'humour',
  'art',
  'nature',
  'politics',
  'language',
  'reread',
  'signed',
  'café reads',
  'Ünicode tag',
  '日本語',
  'a-very-long-tag-name-to-test-wrapping',
  'ebook only',
  'unfinished business',
];
const FORMATS = ['paperback', 'hardcover', 'ebook', 'audiobook'];
const SENTENCES = [
  'A slow, careful story about people who rarely say what they mean.',
  'Two families, one house, and a letter that arrives forty years late.',
  'Shortlisted for nothing, loved by a few.',
  'The middle drags, the ending lands.',
  'Maps, weather and small betrayals — in that order.',
  'Quotes: "it was never about the boat".',
  'Re-read before the sequel.',
];

const pad = (n, w = 2) => String(n).padStart(w, '0');

// Dart DateTime.toIso8601String for a local time: ".mmm", or ".mmmuuu" when microseconds != 0.
function iso(ms, micro = 0) {
  const d = new Date(ms); // UTC fields are used as wall-clock fields; no time zone involved
  const base = `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}T${pad(
    d.getUTCHours(),
  )}:${pad(d.getUTCMinutes())}:${pad(d.getUTCSeconds())}.${pad(d.getUTCMilliseconds(), 3)}`;
  return micro ? base + pad(micro, 3) : base;
}

// Book.toJSON key order. `null` where Openreads writes null.
const bookJson = (b) => ({
  id: b.id,
  title: b.title,
  subtitle: b.subtitle ?? null,
  author: b.author,
  description: b.description ?? null,
  status: b.status,
  rating: b.rating ?? null,
  favourite: b.favourite ? 1 : 0,
  deleted: b.deleted ? 1 : 0,
  pages: b.pages ?? null,
  publisher: b.publisher ?? null,
  publication_year: b.publication_year ?? null,
  isbn: b.isbn ?? null,
  olid: b.olid ?? null,
  tags: b.tags ?? null,
  my_review: b.my_review ?? null,
  notes: b.notes ?? null,
  blur_hash: b.blur_hash ?? null,
  has_cover: b.has_cover ? 1 : 0,
  book_type: b.book_type,
  readings: b.readings,
  date_added: b.date_added,
  date_modified: b.date_modified,
});

const DAY = 86_400_000;
const START = Date.UTC(2014, 0, 1);
const END = Date.UTC(2026, 11, 14);

function makeTitle(r) {
  const roll = r.next();
  if (roll < 0.01) {
    // Up to 255 characters (Openreads' title limit is not enforced on import, but keep it valid).
    let t = `${r.pick(ARTICLES)} ${r.pick(ADJECTIVES)} ${r.pick(NOUNS)}`;
    while (t.length < 240)
      t += ` and the ${r.pick(ADJECTIVES)} ${r.pick(NOUNS)} of ${r.pick(PLACES)}`;
    return t.slice(0, r.int(240, 255)).trimEnd();
  }
  if (roll < 0.04) return `${r.pick(CJK_TITLES)} ${r.int(1, 12)}`;
  if (roll < 0.06) return `${r.pick(NOUNS)} ${r.pick(EMOJI)}`;
  switch (r.int(0, 3)) {
    case 0:
      return `${r.pick(ARTICLES)} ${r.pick(ADJECTIVES)} ${r.pick(NOUNS)}`;
    case 1:
      return `${r.pick(NOUNS)} of ${r.pick(PLACES)}`;
    case 2:
      return `${r.pick(ARTICLES)} ${r.pick(NOUNS)} at ${r.pick(PLACES)}`;
    default:
      return `${r.pick(ADJECTIVES)} ${r.pick(NOUNS)}`;
  }
}

function makeAuthor(r, authorPool) {
  // A pool of authors so similar-books and author sorting have repeated values.
  if (authorPool.length < 400 || r.chance(0.35)) {
    const a = `${r.pick(FIRST)} ${r.pick(LAST)}`;
    if (authorPool.length < 400) authorPool.push(a);
    return a;
  }
  return r.pick(authorPool);
}

function makeTags(r) {
  const roll = r.next();
  const n = roll < 0.3 ? 0 : roll < 0.8 ? r.int(1, 3) : roll < 0.97 ? r.int(4, 8) : r.int(12, 20);
  const set = new Set();
  while (set.size < n) set.add(r.pick(TAGS));
  return n ? [...set].join('|||||') : null;
}

function makeReadings(r, status, addedMs) {
  // Each reading: [startMs|null, finishMs|null, customMs|null]
  const list = [];
  const span = () => r.int(2, 60) * DAY + r.int(0, DAY - 1);
  const tryDate = (from) => Math.min(from, END);
  const finished = () => {
    const start = tryDate(addedMs + r.int(0, 200) * DAY + r.int(0, DAY - 1));
    const finish = tryDate(start + span());
    return [start, finish, r.chance(0.12) ? r.int(1, 90) * 3_600_000 : null];
  };
  if (status === 0) {
    list.push(finished());
    if (r.chance(0.25)) list.push(finished());
    if (r.chance(0.05)) list.push(finished());
    if (r.chance(0.08)) list.push([null, null, r.int(1, 3000) * 60_000]); // reading time only
  } else if (status === 1) {
    list.push([tryDate(addedMs + r.int(0, 100) * DAY), null, null]);
    if (r.chance(0.2)) list.push(finished());
  } else if (status === 3) {
    if (r.chance(0.7)) list.push([tryDate(addedMs + r.int(0, 100) * DAY), null, null]);
  } else if (r.chance(0.04)) {
    list.push([null, null, r.int(1, 600) * 60_000]);
  }
  // Order Openreads stores (Book._sortReadings): unfinished first, then newest finish first.
  list.sort((a, b) => {
    if (a[1] === null && b[1] === null) return 0;
    if (a[1] === null) return -1;
    if (b[1] === null) return 1;
    return b[1] - a[1];
  });
  return list
    .map(([s, f, c]) => `${s === null ? '' : iso(s)}|${f === null ? '' : iso(f)}|${c ?? ''}`)
    .join(';');
}

/**
 * Builds the library. Returns the backup bytes (zip) and a few counts.
 * `realCovers`: JPEG files (bytes) used in rotation instead of the tiny default cover. They do
 * not touch the random stream, so books are the same with or without them.
 * @param {{count?: number, seed?: number, realCovers?: Uint8Array[] | null}} [opts]
 */
// `onlyStatus` (0..3) gives every book that status and `noDeleted` keeps all of them out of the
// trash: a library whose single list shows `count` books. The random draws are made either way,
// so the rest of a library does not change with these options.
export function generateSyntheticLibrary({
  count = 3000,
  seed = 1,
  realCovers = null,
  onlyStatus = null,
  noDeleted = false,
} = {}) {
  if (realCovers?.length === 0) throw new Error('realCovers is empty');
  let coverIndex = 0;
  const r = prng(seed);
  const authorPool = [];
  const books = [];
  const files = {};
  const mtime = new Date(
    2026,
    11,
    15,
    10,
    0,
    0,
  ); /* local: zip stores local DOS time, so this is TZ-independent */
  const stats = { books: 0, deleted: 0, covers: 0, tagged: 0, statuses: [0, 0, 0, 0] };

  let id = 0;
  for (let i = 0; i < count; i++) {
    id += r.chance(0.02) ? r.int(2, 5) : 1; // gaps in ids, as after deletions
    const drawnStatus = r.pick([0, 0, 0, 0, 1, 1, 2, 2, 3]); // mostly read
    const status = onlyStatus ?? drawnStatus;
    const addedMs = START + Math.floor(r.next() * (END - START - 400 * DAY));
    const addedMicro = r.chance(0.5) ? r.int(1, 999) : 0;
    const modifiedMs = r.chance(0.4) ? addedMs : addedMs + r.int(1, 400) * DAY + r.int(0, DAY);
    const hasCover = r.chance(0.7);
    const deleted = r.chance(0.05) && !noDeleted;
    const tags = makeTags(r);
    const title = makeTitle(r);
    const book = {
      id,
      title,
      subtitle: r.chance(0.2)
        ? `${r.pick(ADJECTIVES)} ${r.pick(NOUNS)}, volume ${r.int(1, 9)}`
        : null,
      author: makeAuthor(r, authorPool),
      description: r.chance(0.5)
        ? Array.from({ length: r.int(1, 4) }, () => r.pick(SENTENCES)).join(
            r.chance(0.2) ? '\n' : ' ',
          )
        : null,
      status,
      rating: r.chance(0.3) ? null : r.int(0, 10) * 5,
      favourite: r.chance(0.12),
      deleted,
      pages: r.chance(0.15) ? null : r.int(40, 1200),
      publisher: r.chance(0.25) ? null : r.pick(PUBLISHERS),
      publication_year: r.chance(0.2) ? null : r.int(1850, 2026),
      isbn: r.chance(0.4) ? null : `97800${pad(r.int(0, 99_999_999), 8)}`,
      olid: r.chance(0.8) ? null : `OL${r.int(1, 9_999_999)}M`,
      tags,
      my_review: r.chance(0.15) ? r.pick(SENTENCES) : null,
      notes: r.chance(0.1) ? `${r.pick(SENTENCES)} ${r.pick(EMOJI)}` : null,
      blur_hash: hasCover && r.chance(0.5) ? BLUR_HASH : null,
      has_cover: hasCover,
      book_type: r.pick(FORMATS),
      readings: makeReadings(r, status, addedMs),
      date_added: iso(addedMs, addedMicro),
      date_modified: iso(modifiedMs, modifiedMs === addedMs ? addedMicro : 0),
    };
    books.push(book);
    stats.books++;
    stats.statuses[status]++;
    if (deleted) stats.deleted++;
    if (tags) stats.tagged++;
    if (hasCover) {
      files[`${id}.jpg`] = [
        realCovers
          ? withComment(Buffer.from(realCovers[coverIndex++ % realCovers.length]), id)
          : cover(id),
        { mtime },
      ];
      stats.covers++;
    }
  }

  files['books.backup'] = [
    strToU8(books.map((b) => JSON.stringify(bookJson(b))).join('@@@@@')),
    { mtime },
  ];
  files['challenges.backup'] = [
    strToU8(
      [
        { year: 2025, books: 40, pages: null },
        { year: 2026, books: 60, pages: 20000 },
      ]
        .map((c) => JSON.stringify(c))
        .join('|||||'),
    ),
    { mtime },
  ];
  files['info.txt'] = [strToU8('App version: 2.13.0\nBackup version: 5'), { mtime }];
  return { bytes: zipSync(files), stats };
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;

const DEFAULT_COVERS_DIR = resolve(
  dirname(fileURLToPath(import.meta.url)),
  '../tests/fixtures/perf',
);

function fail(message) {
  console.error(message);
  console.error(
    'usage: node scripts/make-synthetic-library.mjs [count=3000] [outPath] [seed=1] [--real-covers[=dir]] [--status=0..3] [--no-deleted]',
  );
  process.exit(2);
}

function isDirectory(p) {
  try {
    return statSync(p).isDirectory();
  } catch {
    return false;
  }
}

function readCoverDir(dir) {
  const names = isDirectory(dir)
    ? readdirSync(dir)
        .filter((n) => /\.jpe?g$/i.test(n))
        .sort()
    : [];
  if (names.length === 0) fail(`no .jpg files in ${dir} (run scripts/make-perf-covers.py)`);
  return names.map((n) => new Uint8Array(readFileSync(join(dir, n))));
}

if (isMain) {
  const args = [];
  let coversDir = null;
  let onlyStatus = null;
  let noDeleted = false;
  const argv = process.argv.slice(2);
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--real-covers') {
      const next = argv[i + 1];
      if (next !== undefined && !next.startsWith('--') && isDirectory(next)) {
        coversDir = resolve(next);
        i++;
      } else coversDir = DEFAULT_COVERS_DIR;
    } else if (a.startsWith('--real-covers='))
      coversDir = resolve(a.slice('--real-covers='.length));
    else if (a.startsWith('--status=')) {
      onlyStatus = Number.parseInt(a.slice('--status='.length), 10);
      if (![0, 1, 2, 3].includes(onlyStatus)) fail('--status must be 0, 1, 2 or 3');
    } else if (a === '--no-deleted') noDeleted = true;
    else if (a.startsWith('--')) fail(`unknown option ${a}`);
    else args.push(a);
  }
  const count = Number.parseInt(args[0] ?? '3000', 10);
  if (!Number.isInteger(count) || count < 0) fail('count must be a non-negative integer');
  const out = args[1] ?? join(tmpdir(), `bookshelf-synthetic-${count}.backup`);
  const seed = Number.parseInt(args[2] ?? '1', 10);
  if (!Number.isInteger(seed)) fail('seed must be an integer');
  const realCovers = coversDir ? readCoverDir(coversDir) : null;
  const { bytes, stats } = generateSyntheticLibrary({
    count,
    seed,
    realCovers,
    onlyStatus,
    noDeleted,
  });
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, bytes);
  console.log(
    `wrote ${out}: ${stats.books} books (${stats.deleted} deleted, ${stats.covers} covers` +
      `${realCovers ? ' from real files' : ''}, ${stats.tagged} tagged), ${(bytes.length / 1e6).toFixed(1)} MB`,
  );
}
