import { gzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import {
  buildCatalogue,
  fillGenres,
  type BuildOptions,
  type Services,
} from '../../../scripts/discover/build';
import { RequestFailed, type Ask, type Polite } from '../../../scripts/discover/http';
import { numbersOf } from '../../../scripts/discover/report';
import { noState, readState, stateText, type State } from '../../../scripts/discover/state';
import { WITNESS } from '../../../scripts/discover/witness';
import { parseCatalogue, type Catalogue } from '../../../src/model/discover/catalogue';
import { authorsOf } from '../../../src/model/discover/finder';
import { genreMask, genresOf } from '../../../src/model/discover/genres';

const TODAY = '2026-12-25';

/** What a made-up book is like, for all the sources at once. */
interface Made {
  work: number;
  title: string;
  author: string;
  taste: 'fantasy' | 'crime' | 'cooking';
  /** Its number in the ratings; books without one are only at Open Library. */
  rated?: number;
  /** How the ratings write it, when that differs from Open Library. */
  full?: string;
  year?: number;
  languages?: string[];
  readers?: number;
  subjects?: string[];
  /** Not among the most read: found by this kind of question alone. */
  hidden?: 'isbn' | 'title';
}

const SUBJECTS = {
  fantasy: ['Fiction, fantasy, general', 'Fiction', 'Dragons'],
  crime: ['Detective and mystery stories', 'Fiction', 'Murder, fiction'],
  cooking: ['Cooking', 'Recipes', 'Nonfiction'],
};
const TASTES = ['fantasy', 'crime', 'cooking'] as const;
const WRITERS = {
  fantasy: ['Mira Holloway', 'Jon Reed', 'Ada Bellamy', 'Otto Brandt'],
  crime: ['Clara Voss', 'Paul Rey', 'Nadia Lund', 'Edwin Marsh'],
  cooking: ['Tom Baker', 'Ines Costa', 'Karl Ofen', 'Lucy Mill'],
};
const NOUNS = ['Crown', 'River', 'Winter', 'Garden', 'Mirror', 'Window', 'Island', 'Letter'];
const ADJECTIVES = { fantasy: 'Silver', crime: 'Silent', cooking: 'Golden' };

/** Eight rated books of each taste, by four authors. */
const RATED: Made[] = TASTES.flatMap((taste, t) =>
  NOUNS.map((noun, n) => ({
    work: 100 + t * 10 + n,
    title: `The ${ADJECTIVES[taste]} ${noun}`,
    author: WRITERS[taste][n % 4]!,
    taste,
    rated: t * 8 + n + 1,
  })),
);
RATED[1]!.full = 'The Silver River (The Silver Crown, #2)';
RATED[0]!.full = 'The Silver Crown (The Silver Crown, #1)';
RATED[2]!.hidden = 'isbn';
RATED[3]!.hidden = 'title';

const OTHERS: Made[] = [
  ...TASTES.flatMap((taste, t) =>
    ['Harbour', 'Bridge', 'Lantern'].map((noun, n) => ({
      work: 200 + t * 10 + n,
      title: `The ${ADJECTIVES[taste]} ${noun}`,
      author: WRITERS[taste][n]!,
      taste,
    })),
  ),
  { work: 301, title: 'Embers of the North', author: 'Rosa Keil', taste: 'fantasy', year: 2025 },
  {
    work: 302,
    title: 'Il sentiero nascosto',
    author: 'Gianna Riva',
    taste: 'crime',
    languages: ['ita'],
  },
  { work: 303, title: 'The Silver Crown', author: 'Mira Holloway', taste: 'fantasy', readers: 5 },
  { work: 304, title: 'Study Guide: The Silver Crown', author: 'Ann Lee', taste: 'fantasy' },
  { work: 305, title: 'Silent Box Set', author: 'Clara Voss', taste: 'crime' },
];

const csv = (rows: (string | number)[][]) =>
  `${rows.map((row) => row.map((cell) => `"${cell}"`).join(',')).join('\n')}\n`;

/** Thirty readers of each taste, who like all its books but one, and some other books a little. */
function ratingsFile(): string {
  const rows: (string | number)[][] = [];
  TASTES.forEach((_, t) => {
    for (let r = 0; r < 30; r++)
      for (let n = 0; n < 8; n++) {
        const reader = t * 30 + r + 1;
        if (n !== r % 8) rows.push([reader, t * 8 + n + 1, 4 + (r % 2)]);
        if (n === r % 8) rows.push([reader, ((t + 1) % 3) * 8 + n + 1, 2]);
      }
  });
  return `user_id,book_id,rating\n${rows.map((row) => row.join(',')).join('\n')}\n`;
}

const isbnOf = (rated: number) => `97800000${String(rated * 10).padStart(5, '0')}`;
const isbn10Of = (rated: number) => `00000${String(rated).padStart(4, '0')}`;

/**
 * The three services; `asked` counts the questions by kind, those of `down` have no answer. `rows` is
 * what Wikidata says besides, by Open Library's number.
 */
function world(
  down: readonly string[] = [],
  rows: readonly (readonly [id: string, kind: 'label' | 'article', title: string])[] = [
    ['OL110W', 'label', 'La corona muta'],
  ],
): {
  services: Services;
  asked: Record<string, number>;
} {
  const asked: Record<string, number> = {};
  const count = (kind: string) => {
    asked[kind] = (asked[kind] ?? 0) + 1;
    if (down.includes(kind)) throw new RequestFailed(`no answer about ${kind}`, 503);
  };
  const files: Record<string, string> = {
    books: csv([
      'book_id goodreads_book_id best_book_id work_id isbn authors original_publication_year original_title title language_code work_ratings_count'.split(
        ' ',
      ),
      ...RATED.map((book) => [
        book.rated!,
        book.rated! * 1000,
        book.rated! * 1000,
        book.rated! + 500,
        `${isbn10Of(book.rated!)}0`,
        book.author,
        '2001.0',
        book.title,
        book.full ?? book.title,
        'eng',
        2_000_000 - book.rated! * 50_000,
      ]),
    ]),
    tags: 'tag_id,tag_name\n1,fantasy\n2,mystery\n3,cookbooks\n4,to-read\n5,fiction\n',
    book_tags: `goodreads_book_id,tag_id,count\n${RATED.flatMap((book) => [
      `${book.rated! * 1000},${TASTES.indexOf(book.taste) + 1},900`,
      `${book.rated! * 1000},4,5000`,
    ]).join('\n')}\n`,
    ratings: ratingsFile(),
    to_read: 'user_id,book_id\n1,9\n2,10\n',
  };
  const doc = (book: Made) => ({
    key: `/works/OL${book.work}W`,
    title: book.title,
    author_key: [`OL${[...book.author].reduce((sum, c) => sum * 3 + c.charCodeAt(0), 0) % 1e6}A`],
    author_name: [book.author],
    first_publish_year: book.year ?? 2001,
    publish_year: [book.year ?? 2001],
    cover_i: book.work,
    // The covers of the first two books are of translations.
    cover_edition_key: `OL${book.work}M`,
    number_of_pages_median: 300,
    subject: book.subjects ?? SUBJECTS[book.taste],
    language: book.languages ?? ['eng', 'ita'],
    readinglog_count: book.readers ?? 900 - book.work,
    already_read_count: 100,
    edition_count: 10,
  });
  const search = (url: URL) => {
    const q = url.searchParams.get('q')!;
    const all = [...RATED, ...OTHERS];
    const isForeign = (book: Made) => book.languages !== undefined;
    if (q.startsWith('readinglog_count:')) {
      count('most read');
      return all.filter((book) => book.hidden === undefined && !isForeign(book)).map(doc);
    }
    if (q.startsWith('first_publish_year:')) return all.filter((b) => b.year === 2025).map(doc);
    if (q.startsWith('subject:')) return [doc(OTHERS[0]!)];
    if (q.startsWith('language:')) return all.filter(isForeign).map(doc);
    if (q.startsWith('isbn:')) {
      count('isbn');
      return RATED.filter(
        (b) => b.hidden === 'isbn' && q.includes(isbnOf(b.rated!).slice(0, 12)),
      ).map((book) => ({
        ...doc(book),
        isbn: [/97800000\d+/.exec(q.slice(q.indexOf(isbnOf(book.rated!).slice(0, 12))))![0]],
      }));
    }
    if (q.includes('title:')) {
      count('title');
      return all.filter((b) => b.hidden === 'title' && q.includes(`"${b.title}"`)).map(doc);
    }
    const witness = { key: `/works/OL${WITNESS.work}W` };
    if (url.searchParams.has('lang')) {
      count('editions');
      if (q.endsWith('language:eng'))
        return [
          witness,
          {
            ...doc(RATED[0]!),
            editions: { docs: [{ title: 'X', language: ['eng'], cover_i: 7 }] },
          },
        ];
      const found = all
        .filter((b) => q.includes(`/OL${b.work}W`) && q.endsWith('language:ita') && b.work === 101)
        .map((book) => ({
          ...doc(book),
          editions: { docs: [{ title: 'Il fiume d’argento', language: ['ita'] }] },
        }));
      return [witness, ...found];
    }
    count('works');
    return [witness, ...all.filter((book) => q.includes(`/OL${book.work}W`)).map(doc)];
  };
  const languages = () => {
    count('covers');
    const of = (work: number, code: string) => [
      `OLID:OL${work}M`,
      { details: { languages: [{ key: `/languages/${code}` }] } },
    ];
    return Object.fromEntries([of(100, 'fre'), of(101, 'ger'), of(102, 'eng')]) as object;
  };
  const value = (text: string, language?: string) =>
    language === undefined ? { value: text } : { value: text, 'xml:lang': language };
  const wikidata = (query: string) => {
    if (query.includes('?codes')) {
      count('writers');
      return [...query.matchAll(/"(OL\d+A)"/g)].map(([, key]) => ({
        ol: value(key!),
        known: value('9'),
        codes: value('it'),
      }));
    }
    count('facts');
    if (query.includes('?date')) return [];
    // The first book by Goodreads' number; at Open Library's stands a film that nobody asks for.
    return [
      { id: value('501'), item: value('Q1'), label: value('The Silver Crown', 'en') },
      { id: value('501'), item: value('Q1'), label: value('La corona d’argento', 'it') },
      { id: value('OL100W'), item: value('Q2'), label: value('Corona, il film', 'it') },
      ...[`OL${WITNESS.work}W`, String(WITNESS.goodreads)].map((id) => ({
        id: value(id),
        item: value('Q4'),
        label: value('1984', 'it'),
      })),
      ...rows.map(([id, kind, title]) => ({
        id: value(id),
        item: value('Q3'),
        [kind]: value(title, 'it'),
      })),
    ].filter((row) => query.includes(`"${row.id.value}"`));
  };
  const polite = (json: (url: string, ask: Ask) => unknown): Polite => ({
    json: (url, ask = {}) =>
      new Promise((resolve) => {
        resolve(json(url, ask));
      }),
    text: () => Promise.reject(new Error('not asked for')),
    bytes: (url) => {
      const name = /(\w+)\.csv$/.exec(url)![1]!;
      return Promise.resolve(new TextEncoder().encode(files[name]));
    },
  });
  return {
    asked,
    services: {
      goodbooks: polite(() => null),
      openLibrary: polite((address) => {
        const url = new URL(address);
        return url.pathname === '/api/books' ? languages() : { docs: search(url) };
      }),
      wikidata: polite((_, ask) => ({
        results: { bindings: wikidata(new URLSearchParams(ask.body).get('query')!) },
      })),
    },
  };
}

async function build(
  state: State = noState(),
  options: Partial<BuildOptions> = {},
  down: readonly string[] = [],
  rows?: Parameters<typeof world>[1],
) {
  const { services, asked } = world(down, rows);
  const built = await buildCatalogue(services, state, { today: TODAY, ...options });
  const { catalogue } = built;
  const placeOf = (work: number) => catalogue.work.indexOf(work);
  const likedBy = (work: number) => catalogue.like[placeOf(work)]!.map((at) => catalogue.work[at]!);
  return { ...built, asked, placeOf, likedBy };
}

/** The taste of a book of the catalogue. */
const tasteOf = (work: number) => [...RATED, ...OTHERS].find((book) => book.work === work)!.taste;

describe('the catalogue', () => {
  it('has every rated book with its own work, and the others that are books', async () => {
    const { catalogue, leftOut, how, sources, placeOf } = await build();
    expect(parseCatalogue(JSON.stringify(catalogue))).toEqual(catalogue);
    for (const { work, title, author } of RATED) {
      expect(catalogue.title[placeOf(work)], title).toBe(title);
      expect(authorsOf(catalogue, placeOf(work))).toBe(author);
    }
    expect(how).toMatchObject({ 'by the ISBN': 1, 'by title and author': 1 });
    expect(sources.size).toBe(catalogue.work.length);
    expect([100, 200, 301, 302].map((work) => sources.get(work))).toEqual([
      'rated',
      'known',
      'new',
      'foreign',
    ]);
    for (const work of [303, 304, 305]) expect(placeOf(work)).toBe(-1);
    expect(leftOut.titles.get('other: a double')).toEqual(['The Silver Crown']);
    // The most read come first.
    expect(catalogue.work[0]).toBe(100);
    expect(catalogue.readers[0]).toBeGreaterThan(catalogue.readers.at(-1)!);
  });

  it('says of each book what it is', async () => {
    const { catalogue, placeOf } = await build();
    const [crown, river, guide] = [placeOf(100), placeOf(101), placeOf(120)];
    expect(catalogue.titles.it?.[crown]).toBe('La corona d’argento');
    expect(catalogue.titles.it?.[river]).toBe('Il fiume d’argento');
    expect(catalogue.titles.it?.[placeOf(110)]).toBe('La corona muta');
    expect(catalogue.inSeries.map(([at, , number]) => [at, number])).toEqual([
      [crown, 1],
      [river, 2],
    ]);
    expect(genresOf(catalogue.genre[crown]!)).toEqual(['fantasy']);
    expect(genresOf(catalogue.genre[guide]!)).toEqual(['leisure']);
    expect(genresOf(catalogue.genre[placeOf(302)]!)).toContain('crime');
    expect([catalogue.year[crown], catalogue.pages[crown]]).toEqual([2001, 300]);
    // The work's cover is French, so it has that of the English edition; the second one's is
    // German, but no English edition has a cover; the third one's is English.
    expect([crown, river, placeOf(102)].map((at) => catalogue.cover[at])).toEqual([7, 101, 102]);
    expect(catalogue.title[placeOf(302)]).toBe('Il sentiero nascosto');
  });

  it('puts books beside each other that the same readers like', async () => {
    const { catalogue, likedBy } = await build();
    for (const { work, taste } of RATED) {
      const list = likedBy(work);
      expect(list.length).toBeGreaterThan(3);
      expect(list.filter((other) => tasteOf(other) !== taste)).toEqual([]);
    }
    // Those that nobody has rated, too: the known ones lead to them.
    for (const work of [200, 211, 222, 301]) {
      expect(likedBy(work).length).toBeGreaterThan(3);
      expect(likedBy(work).filter((other) => tasteOf(other) !== tasteOf(work))).toEqual([]);
    }
    const reached = new Set(catalogue.like.flat().map((at) => catalogue.work[at]!));
    expect(reached.has(301)).toBe(true);
  });

  it('asks the second time only for what may have changed', async () => {
    const state = noState();
    const first = await build(state);
    expect(first.asked).toMatchObject({ isbn: 1, title: 1, facts: 4 });
    const second = await build(readState(stateText(state)), { today: '2026-12-26' });
    expect(second.asked.isbn).toBeUndefined();
    expect(second.asked.title).toBeUndefined();
    expect(second.how).toEqual({
      'found before': 24,
      'among the most read': 0,
      'by the ISBN': 0,
      'by title and author': 0,
      'by the title of an edition': 0,
    });
    expect(second.catalogue).toEqual({ ...first.catalogue, made: '2026-12-26' });
  });

  it('is made without the answers that do not come, and asks for them the next time', async () => {
    const state = noState();
    const first = await build(state, {}, ['title', 'isbn', 'covers', 'editions']);
    expect(first.catalogue.work).toContain(100);
    expect(first.catalogue.cover[first.placeOf(100)]).toBe(100);
    expect(first.catalogue.titles.it?.[first.placeOf(101)]).toBeUndefined();
    expect(first.placeOf(103)).toBe(-1);
    expect(first.open).toBeGreaterThan(20);
    const second = await build(state);
    const whole = await build();
    expect(second.open).toBe(0);
    expect(second.catalogue).toEqual(whole.catalogue);
    // Without these there would be too little to choose from.
    for (const kind of ['most read', 'writers', 'facts'])
      await expect(build(noState(), {}, [kind]), kind).rejects.toThrow();
  });

  it('asks again about a cover of which nothing was known', async () => {
    const state = noState();
    const { catalogue } = await build(state);
    for (const edition of state.covers.keys()) state.covers.set(edition, null);
    state.editions.en.clear();
    const old = readState(stateText(state).replace('"format":2', '"format":1'));
    expect((await build(old)).catalogue).toEqual(catalogue);
    expect(old.covers.get(100)).toMatchObject({ languages: ['fre'] });
  });

  it('keeps the work of a book when Open Library does not say how it is today', async () => {
    const state = noState();
    await build(state);
    const { catalogue } = await build(state, {}, ['works']);
    expect(catalogue.work).not.toContain(103);
    expect(state.works.get(4)).toBe(103);
    expect((await build(state)).catalogue.work).toContain(103);
  });

  describe('that has a last one', () => {
    /** Runs on these days, each after the other; gives the Italian title of one book on each day. */
    const titlesOn = async (
      days: readonly [today: string, rows: Parameters<typeof world>[1], down?: string[]][],
    ) => {
      const state = noState();
      let before: Catalogue | null = null;
      const shown: (string | undefined)[] = [];
      for (const [today, rows, down] of days) {
        const made = await build(state, { today, before }, down ?? [], rows);
        before = made.catalogue;
        shown.push(before.titles.it?.[made.placeOf(110)]);
      }
      return { shown, waiting: [...state.waiting] };
    };
    const label = (title: string) => [['OL110W', 'label', title] as const];
    // Two months in which it is the turn of this book to be asked about, and the ones after them.
    const [first, turn, next] = ['2026-12-25', '2027-02-10', '2027-03-10'];

    it('never shows what was only there for a month', async () => {
      const { shown, waiting } = await titlesOn([
        [first, label('La corona muta')],
        [turn, label('yea')],
        [next, label('La corona muta')],
      ]);
      expect(shown).toEqual(['La corona muta', 'La corona muta', 'La corona muta']);
      expect(waiting).toEqual([]);
      const none = await titlesOn([
        [first, []],
        [turn, label('yea')],
        [next, []],
      ]);
      expect(none.shown).toEqual([undefined, undefined, undefined]);
    });

    it('shows a new title of one source a run later, when the source says it again', async () => {
      const { shown, waiting } = await titlesOn([
        [first, []],
        [turn, label('La corona muta')],
        ['2027-02-20', label('La corona muta')],
        // Without an answer nothing is confirmed. Later it is asked, though it is not its turn.
        [next, label('La corona muta'), ['facts']],
        ['2027-03-11', label('La corona muta')],
      ]);
      expect(shown).toEqual([undefined, undefined, undefined, undefined, 'La corona muta']);
      expect(waiting).toEqual([]);
    });

    it('fills the gaps of a first one at once only when it is told to', async () => {
      const second = async (titlesAtOnce: boolean) => {
        const state = noState();
        const { catalogue: before, placeOf } = await build(state, {}, ['editions']);
        expect(before.titles.it?.[placeOf(101)]).toBeUndefined();
        // One that waits already is not forgotten either.
        const rows = label('La corona nuova');
        state.facts.delete(110);
        state.ratedFacts.clear();
        state.waiting.set('110 it', { title: 'La corona nuova', since: first });
        const made = await build(state, { before, titlesAtOnce, today: '2026-12-26' }, [], rows);
        const titles = [101, 110].map((work) => made.catalogue.titles.it?.[made.placeOf(work)]);
        return { titles, waiting: [...state.waiting.keys()].sort() };
      };
      expect(await second(true)).toEqual({
        titles: ['Il fiume d’argento', 'La corona nuova'],
        waiting: [],
      });
      const { titles, waiting } = await second(false);
      expect(titles).toEqual([undefined, 'La corona muta']);
      expect(waiting).toEqual(expect.arrayContaining(['101 it', '110 it']));
    });

    it('shows the title of an article at once', async () => {
      const { shown } = await titlesOn([
        [first, []],
        [turn, [['OL110W', 'article', 'La corona muta']]],
      ]);
      expect(shown).toEqual([undefined, 'La corona muta']);
    });
  });

  it('leaves out readers, whose ratings then test it', async () => {
    const { readers } = await build(noState(), { readersLeftOut: 90 });
    expect(readers).toHaveLength(90);
    const [first, second] = readers;
    expect(first!.id).toBe(1);
    expect(first!.ratings).toHaveLength(8);
    // The fourth and the ninth book of the ratings, as works.
    expect(first!.ratings).toContainEqual([103, 4]);
    expect(first!.later).toEqual([110]);
    expect(second!.later).toEqual([111]);
    const { catalogue } = await build(noState(), { readersLeftOut: 90 });
    // Nobody is left to learn from: only what is said about the books connects them.
    expect(numbersOf(catalogue).neighbours).toBeLessThan(
      numbersOf((await build()).catalogue).neighbours!,
    );
  });

  it('leaves out the least known books when the file becomes too large', async () => {
    const whole = await build();
    const bytes = (catalogue: Catalogue) =>
      gzipSync(JSON.stringify(catalogue), { level: 6 }).length;
    const { catalogue } = await build(noState(), { mostBytes: bytes(whole.catalogue) - 60 });
    expect(bytes(catalogue)).toBeLessThanOrEqual(bytes(whole.catalogue) - 60);
    expect(catalogue.work.length).toBeLessThan(whole.catalogue.work.length);
    for (const { work } of RATED) expect(catalogue.work).toContain(work);
    // New books were chosen for being new, so they stay longest.
    expect(catalogue.work).toContain(301);
    // The next one has the same books: titles that wait leave no room for others.
    const state = noState();
    const mostBytes = bytes(whole.catalogue) - 60;
    const { catalogue: before } = await build(state, { mostBytes });
    expect((await build(state, { mostBytes, before })).catalogue).toEqual(before);
  });
});

describe('a book without a genre', () => {
  const book = (author: string, key: string, ...genres: Parameters<typeof genreMask>[0][]) => ({
    work: { authors: [{ key, name: author }] },
    authors: [author],
    genre: genreMask(genres.flatMap((each) => [...each])),
  });
  /** What the first of the books is, after that. */
  const genreOf = (list: ReturnType<typeof book>[]) => {
    fillGenres(list);
    return genresOf(list[0]!.genre);
  };

  it('gets those that three books of its author have in common', () => {
    const [none, crime] = [book('Ann Lee', 'OL1A'), book('Ann Lee', 'OL1A', ['crime'])];
    expect(genreOf([{ ...none }, crime, crime, crime])).toEqual(['crime']);
    expect(genreOf([{ ...none }, crime, crime])).toEqual([]);
  });

  it('is never taken for a book for children, nor for one of a namesake', () => {
    const story = book('Ann Lee', 'OL1A', ['children', 'youngadult', 'fantasy']);
    expect(genreOf([book('Ann Lee', 'OL1A'), story, story, story])).toEqual(['fantasy']);
    expect(genreOf([book('Ann Lee', 'OL2A'), story, story, story])).toEqual([]);
  });
});
