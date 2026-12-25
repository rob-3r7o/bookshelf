import { describe, expect, it } from 'vitest';
import { RequestFailed, type Ask, type Polite } from '../../../scripts/discover/http';
import {
  coverEditions,
  COVERS_ASKED,
  editionTitles,
  mostRead,
  PAGE,
  worksById,
  worksByIsbn,
  worksByTitle,
  type CoverEdition,
} from '../../../scripts/discover/open-library';
import { learn } from '../../../scripts/discover/state';
import { factsOf, namesOfPeople, writersOf } from '../../../scripts/discover/wikidata';
import { WITNESS } from '../../../scripts/discover/witness';
import { readWork } from '../../../scripts/discover/work-doc';

/** A server that answers with what `answer` makes of the question. */
function server(answer: (q: string, url: URL, ask: Ask) => unknown) {
  const asked: URL[] = [];
  const json = (address: string, ask: Ask = {}) => {
    const url = new URL(address);
    asked.push(url);
    try {
      return Promise.resolve(answer(url.searchParams.get('q') ?? '', url, ask));
    } catch (error) {
      return Promise.reject(error as Error);
    }
  };
  const client: Polite = {
    json,
    text: () => Promise.reject(new Error('not asked for')),
    bytes: () => Promise.reject(new Error('not asked for')),
  };
  return { client, asked };
}

const doc = (id: number, more: object = {}) => ({
  key: `/works/OL${id}W`,
  title: `Book ${id}`,
  author_key: ['OL1A'],
  author_name: ['Ann Lee'],
  ...more,
});

describe('Open Library', () => {
  it('describes a work; what is missing or damaged is empty', () => {
    expect(
      readWork(
        doc(11, {
          subtitle: 'a  novel',
          first_publish_year: 2001,
          publish_year: [2005, 2001, 'x'],
          cover_i: -1,
          number_of_pages_median: 320,
          subject: ['Sailing'],
          language: ['eng'],
          readinglog_count: 40,
          series_name: ['Tides'],
          series_position: ['2'],
          id_goodreads: ['77', 'https://www.goodreads.com/book/show/78.Night_Tide'],
          editions: { docs: [{ title: 'Nachtflut', language: ['ger'] }] },
        }),
      ),
    ).toMatchObject({
      id: 11,
      subtitle: 'a novel',
      authors: [{ key: 'OL1A', name: 'Ann Lee' }],
      year: 2001,
      years: [2001, 2005],
      cover: 0,
      pages: 320,
      readers: 40,
      series: { name: 'Tides', number: 2 },
      goodreads: [77, 78],
      others: ['Nachtflut'],
    });
    expect(readWork({ key: '/works/OL11W' })).toBeNull();
    expect(readWork({ key: '/authors/OL11A', title: 'Ann Lee' })).toBeNull();
    expect(readWork(doc(12))).toMatchObject({ year: 0, cover: 0, series: null, languages: [] });
  });

  it('gives a list page by page, until it ends', async () => {
    const { client, asked } = server((_, url) => {
      const from = Number(url.searchParams.get('offset'));
      return {
        docs: Array.from({ length: from === 0 ? PAGE : 3 }, (__, at) => doc(from + at + 1)),
      };
    });
    expect(await mostRead(client, 'sailing', 5 * PAGE)).toHaveLength(PAGE + 3);
    expect(asked).toHaveLength(2);
    expect(await mostRead(client, 'sailing', PAGE)).toHaveLength(PAGE);
  });

  it('says which work has an ISBN', async () => {
    const { client } = server(() => ({
      docs: [doc(11, { isbn: ['9780439023481', '9780000000000'] }), doc(12)],
    }));
    const { works, found } = await worksByIsbn(client, ['9780439023481']);
    expect(works.map(({ id }) => id)).toEqual([11]);
    expect([...found]).toEqual([['9780439023481', [11]]]);
  });

  it('goes on when a question by title is too much for it, or when it is down', async () => {
    const books = Array.from({ length: 30 }, (_, at) => ({ title: `Book ${at}`, surname: 'lee' }));
    const some = server((q) => {
      if (q.includes('"Book 1"')) throw new RequestFailed('too much', 503);
      return { docs: [doc(11)] };
    });
    const answered: string[] = [];
    await worksByTitle(some.client, books, (asked) => answered.push(...asked.map((b) => b.title)));
    // Asked again in halves and quarters: none of its neighbours is lost with it.
    expect(books.map(({ title }) => title).filter((title) => !answered.includes(title))).toEqual([
      'Book 1',
    ]);
    // Without the titles of editions more books fit into one question.
    const plain = server(() => ({ docs: [] }));
    await worksByTitle(plain.client, books, () => undefined, { editions: false });
    expect(plain.asked.length).toBeLessThan(books.length / 4);
    expect(plain.asked[0]!.searchParams.get('fields')).not.toContain('editions.title');
    const none = server(() => {
      throw new RequestFailed('not tried', null);
    });
    await worksByTitle(none.client, books, () => answered.push('one more'));
    expect(answered).not.toContain('one more');
  });

  it('asks for a title without an author when there is none', async () => {
    const { client, asked } = server(() => ({ docs: [] }));
    await worksByTitle(
      client,
      [
        { title: 'Night "Tide"!', surname: 'lee' },
        { title: 'Beowulf', surname: '' },
      ],
      () => undefined,
    );
    expect(asked[0]!.searchParams.get('q')).toBe(
      '(title:"Night Tide" AND author:"lee") OR title:"Beowulf"',
    );
  });

  it('gives titles of editions in one language only', async () => {
    const edition = (title: string, language: string[]) => ({
      editions: { docs: [{ title, language }] },
    });
    const { client } = server(() => ({
      docs: [
        doc(11, {
          editions: { docs: [{ title: 'Marea notturna', language: ['ita'], cover_i: 9 }] },
        }),
        doc(12, edition('Night Tide / Marea notturna', ['ita', 'eng'])),
        doc(13, edition('Low Tide', ['eng'])),
        doc(14),
      ],
    }));
    expect([...(await editionTitles(client, [11, 12, 13, 14], 'it'))]).toEqual([
      [11, { title: 'Marea notturna', subtitle: '', cover: 9 }],
    ]);
  });

  it('says of which editions the covers are', async () => {
    const { client, asked } = server(() => ({
      'OLID:OL5M': { details: { title: 'La marée', languages: [{ key: '/languages/fre' }] } },
      'OLID:OL6M': {
        details: { languages: [{ key: '/languages/ger' }, { key: '/languages/eng' }] },
      },
      'OLID:OL7M': { details: {} },
    }));
    expect([...(await coverEditions(client, [5, 6, 7, 8]))]).toEqual([
      [5, { title: 'La marée', languages: ['fre'] }],
      [6, { title: '', languages: ['ger', 'eng'] }],
      [7, { title: '', languages: [] }],
    ]);
    expect(asked[0]!.searchParams.get('bibkeys')).toMatch(
      /^OLID:OL5M,OLID:OL6M,OLID:OL7M,OLID:OL8M,/,
    );
  });

  it('asks again in halves when it has nothing to say of editions that it has', async () => {
    const [ids, gone] = [Array.from({ length: COVERS_ASKED }, (_, at) => at + 1), 7];
    const { client, asked } = server((_, url) => {
      const keys = url.searchParams.get('bibkeys')!.split(',');
      const there = keys.filter((key) => key !== `OLID:OL${gone}M`);
      const details = { title: 'Low Tide', languages: [{ key: '/languages/eng' }] };
      // In trouble, for as long as the question is a large one.
      return keys.length > 60 ? {} : Object.fromEntries(there.map((key) => [key, { details }]));
    });
    const known = new Map<number, CoverEdition | null>();
    const settings = { today: '2026-12-25', refresh: false, size: COVERS_ASKED };
    const ask = (wanted: number[]) => coverEditions(client, wanted);
    expect(await learn(known, ids, settings, ask)).toBe(0);
    expect(asked).toHaveLength(3);
    expect([...known].filter(([, edition]) => edition === null)).toEqual([[gone, null]]);
    expect(known.size).toBe(COVERS_ASKED);
    // One that it really does not know is settled, too, and not asked again.
    known.delete(gone);
    expect(await learn(known, [gone], settings, ask)).toBe(0);
    expect(known.get(gone)).toBeNull();
    expect(await learn(known, [gone], settings, ask)).toBe(0);
    expect(asked).toHaveLength(4);
  });

  it('takes an answer without even the best known book for none', async () => {
    const { client, asked } = server((_, __, { body }) =>
      body === undefined ? { docs: [] } : { results: { bindings: [] } },
    );
    expect(await worksById(client, [11, 12])).toEqual({ works: [], open: [11, 12] });
    for (const answer of [
      editionTitles(client, [11], 'it'),
      factsOf(client, [11]),
      factsOf(client, [77], 'goodreads'),
      writersOf(client, ['OL1A']),
      namesOfPeople(client, ['OL1A']),
      mostRead(client, 'sailing', PAGE),
    ])
      await expect(answer).rejects.toThrow(RequestFailed);
    expect(asked[0]!.searchParams.get('q')).toContain(`/works/OL${WITNESS.work}W`);
    // With it the others are really unknown.
    const only = server(() => ({ docs: [doc(WITNESS.work)] }));
    expect(await worksById(only.client, [11, 12])).toEqual({ works: [], open: [] });
    expect((await editionTitles(only.client, [11], 'it')).size).toBe(0);
  });

  it('notices when a list ends before all of it was there', async () => {
    let hollow = 1;
    const { client } = server((_, url) => {
      const from = Number(url.searchParams.get('offset'));
      const length = from < 2 * PAGE ? PAGE : 3;
      if (from === PAGE && hollow-- > 0) return { numFound: 0, docs: [] };
      const docs = Array.from({ length }, (__, at) => doc(from + at + 1));
      return { numFound: 2 * PAGE + 3, docs };
    });
    expect(await mostRead(client, 'sailing', 5 * PAGE)).toHaveLength(2 * PAGE + 3);
    // One that has lost a book meanwhile ends with a full page.
    const shorter = server((_, url) => {
      const from = Number(url.searchParams.get('offset'));
      const docs = Array.from({ length: from === 0 ? PAGE : 0 }, (__, at) => doc(at + 1));
      return { numFound: from === 0 ? PAGE + 1 : PAGE, docs };
    });
    expect(await mostRead(shorter.client, 'sailing', 5 * PAGE)).toHaveLength(PAGE);
    expect(shorter.asked).toHaveLength(2);
  });

  it('asks for a page of a list once more when it fails, and must have it in the end', async () => {
    let failures = 1;
    const { client } = server((_, url) => {
      const from = Number(url.searchParams.get('offset'));
      if (from === PAGE && failures-- > 0) throw new RequestFailed('too much', 503);
      return {
        docs: Array.from({ length: from < 2 * PAGE ? PAGE : 3 }, (__, at) => doc(from + at + 1)),
      };
    });
    const works = await mostRead(client, 'sailing', 5 * PAGE);
    expect(works.map(({ id }) => id)).toEqual(
      Array.from({ length: 2 * PAGE + 3 }, (_, at) => at + 1),
    );
    failures = 2;
    await expect(mostRead(client, 'sailing', 5 * PAGE)).rejects.toThrow('too much');
  });

  it('must not answer with something else', async () => {
    const { client } = server(() => ({ error: 'no' }));
    await expect(mostRead(client, 'x', 10)).rejects.toThrow('an answer without works');
  });
});

describe('Wikidata', () => {
  const text = (value: string, language?: string) =>
    language === undefined ? { value } : { value, 'xml:lang': language };
  const answer = (rows: object[]) => ({ results: { bindings: rows } });

  it('gives titles, the first year and the place in a series', async () => {
    const { client } = server((_, __, ask) => {
      const query = new URLSearchParams(ask.body).get('query')!;
      expect(query).toContain('"OL11W" "OL12W"');
      const id = text('OL11W');
      return query.includes('?date')
        ? answer([
            { id, item: text('Q1'), date: text('2003-05-01T00:00:00Z') },
            {
              id,
              item: text('Q1'),
              date: text('2001-01-01T00:00:00Z'),
              series: text('Tides (novels)', 'en'),
              ordinal: text('2'),
            },
          ])
        : answer([
            { id, item: text('Q1'), label: text('Night Tide (novel)', 'en') },
            { id, item: text('Q1'), label: text('Marea notturna', 'it') },
            { id, item: text('Q1'), article: text('Marée de nuit (roman)', 'fr') },
            { id, item: text('Q2'), label: text('Night Tide and others', 'en') },
          ]);
    });
    const facts = await factsOf(client, [11, 12]);
    expect([...facts]).toEqual([
      [
        11,
        {
          labels: { en: 'Night Tide', it: 'Marea notturna' },
          articles: { fr: 'Marée de nuit' },
          year: 2001,
          series: { name: 'Tides', number: 2 },
        },
      ],
    ]);
  });

  it("finds works by Goodreads' numbers as well", async () => {
    const { client } = server((_, __, ask) => {
      const query = new URLSearchParams(ask.body).get('query')!;
      expect(query).toContain('VALUES ?id { "77" "78" ');
      expect(query).toContain('?item wdt:P8383 ?id');
      return query.includes('?date')
        ? answer([])
        : answer([{ id: text('77'), item: text('Q1'), label: text('Marea', 'it') }]);
    });
    expect([...(await factsOf(client, [77, 78], 'goodreads'))]).toEqual([
      [77, { labels: { it: 'Marea' }, articles: {}, year: null, series: null }],
    ]);
  });

  it('gives the languages of authors', async () => {
    const { client } = server(() =>
      answer([
        { ol: text('OL1A'), known: text('12'), name: text('Ann Lee', 'en'), codes: text('en it') },
        {
          ol: text('OL1A'),
          known: text('3'),
          name: text('Another Ann Lee', 'en'),
          codes: text(''),
        },
      ]),
    );
    expect([...(await writersOf(client, ['OL1A']))]).toEqual([
      ['OL1A', { name: 'Ann Lee', languages: ['en', 'it'], known: 12 }],
    ]);
  });
});

describe('the names of a person', () => {
  it('are the main one, the pen names and the others that Wikidata has', async () => {
    const value = (text: string) => ({ value: text });
    const ol = value('OL1A');
    const { client } = server(() => ({
      results: {
        bindings: [
          { ol, pen: value('A. Tide') },
          { ol, name: value('Ann Lee') },
          { pen: value('Nobody') },
        ],
      },
    }));
    expect([...(await namesOfPeople(client, ['OL1A', 'OL2A']))]).toEqual([
      ['OL1A', { name: 'Ann Lee', pens: ['A. Tide'] }],
    ]);
  });
});
