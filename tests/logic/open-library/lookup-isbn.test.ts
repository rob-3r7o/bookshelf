import { describe, expect, it } from 'vitest';
import { lookupIsbn, type LookupIsbnResult } from '../../../src/logic/open-library/lookup-isbn';
import { resolveAuthorNames } from '../../../src/logic/open-library/resolve-authors';
import { defaults, fixture, hangingService, json, routedService } from './helpers';

const B = 'https://openlibrary.org';
const ISBN13 = '9780547928227';

const hobbitRoutes = {
  [`${B}/isbn/${ISBN13}.json`]: () => json(fixture('isbn-9780547928227')),
  [`${B}/works/OL27482W.json`]: () => json(fixture('work-hobbit')),
  [`${B}/authors/OL26320A.json`]: () => json(fixture('author-tolkien')),
};

function found(r: LookupIsbnResult) {
  if (r.kind !== 'found') throw new Error(`expected found, got ${JSON.stringify(r)}`);
  return r.prefill;
}

describe('lookupIsbn', () => {
  it('edition → work (no authors on the edition) → author name', async () => {
    const { service, calls } = routedService(hobbitRoutes);
    const prefill = found(await lookupIsbn(ISBN13, defaults, { service }));
    expect(calls).toEqual([
      `${B}/isbn/${ISBN13}.json`,
      `${B}/works/OL27482W.json`,
      `${B}/authors/OL26320A.json`,
    ]);
    expect(prefill.book.title).toBe('The Hobbit');
    expect(prefill.book.author).toBe('J.R.R. Tolkien');
    expect(prefill.book.isbn).toBe(ISBN13);
    expect(prefill.book.publisher).toBe('Mariner Books');
    expect(prefill.book.publicationYear).toBe(2012);
    expect(prefill.book.olid).toBe('OL33891995M');
    expect(prefill.coverId).toBe(12003329);
    expect(prefill.work).toBe('OL27482W');
  });

  it('hyphenated, spaced and ISBN-10 input is normalised before the request', async () => {
    const { service, calls } = routedService({
      ...hobbitRoutes,
      [`${B}/isbn/054792822X.json`]: () => json(fixture('isbn-9780547928227')),
    });
    found(await lookupIsbn(' 978-0-547-92822-7\n', defaults, { service }));
    expect(calls[0]).toBe(`${B}/isbn/${ISBN13}.json`);
    found(await lookupIsbn('0-547-92822-x', defaults, { service }));
    expect(calls.at(-1)).toBe(`${B}/authors/OL26320A.json`);
    expect(calls).toContain(`${B}/isbn/054792822X.json`);
  });

  it('an edition with authors skips the work; authors are requested at once', async () => {
    const edition = JSON.stringify({
      title: 'Two Authors',
      publish_date: '2000',
      authors: [{ key: '/authors/OL26320A' }, { key: '/authors/OL18319A' }],
      works: [{ key: '/works/OL1W' }],
      isbn_13: [ISBN13],
    });
    let inFlight = 0;
    let peak = 0;
    const slow = (body: string) => async () => {
      inFlight++;
      peak = Math.max(peak, inFlight);
      await new Promise((r) => setTimeout(r, 10));
      inFlight--;
      return json(body);
    };
    const { service, calls } = routedService({
      [`${B}/isbn/${ISBN13}.json`]: () => json(edition),
      [`${B}/authors/OL26320A.json`]: slow(fixture('author-tolkien')),
      [`${B}/authors/OL18319A.json`]: slow(fixture('author-twain')),
    });
    const prefill = found(await lookupIsbn(ISBN13, defaults, { service }));
    expect(calls.some((c) => c.includes('/works/'))).toBe(false);
    expect(peak).toBe(2);
    expect(prefill.book.author).toBe('J.R.R. Tolkien, Mark Twain');
  });

  it('a failing work or author request leaves the authors out but still finds the book', async () => {
    const { service } = routedService({
      ...hobbitRoutes,
      [`${B}/authors/OL26320A.json`]: () => json('{}', 429),
    });
    const prefill = found(await lookupIsbn(ISBN13, defaults, { service }));
    expect(prefill.book.author).toBe('');
    expect(prefill.book.title).toBe('The Hobbit');

    const noWork = routedService({
      [`${B}/isbn/${ISBN13}.json`]: () => json(fixture('isbn-9780547928227')),
      [`${B}/works/OL27482W.json`]: () => json('boom', 500),
    });
    expect(found(await lookupIsbn(ISBN13, defaults, { service: noWork.service })).book.author).toBe(
      '',
    );
  });

  describe('year: the edition’s own date wins, else the work’s first year', () => {
    const dated = (publish_date: string | null, authors: boolean) =>
      JSON.stringify({
        title: 'T',
        ...(publish_date === null ? {} : { publish_date }),
        ...(authors ? { authors: [{ key: '/authors/OL26320A' }] } : {}),
        works: [{ key: '/works/OL27482W' }],
      });
    const routes = (edition: string) =>
      routedService({
        [`${B}/isbn/${ISBN13}.json`]: () => json(edition),
        [`${B}/works/OL27482W.json`]: () => json(fixture('work-hobbit')),
        [`${B}/authors/OL26320A.json`]: () => json(fixture('author-tolkien')),
      });

    it('authors on the edition, no year: the work is fetched for its year only', async () => {
      const { service, calls } = routes(dated(null, true));
      const prefill = found(await lookupIsbn(ISBN13, defaults, { service }));
      expect(calls.filter((c) => c.includes('/works/'))).toHaveLength(1);
      expect(prefill.book.publicationYear).toBe(1938);
      expect(prefill.book.author).toBe('J.R.R. Tolkien');
    });

    it('authors on the edition and a year: the work is not fetched', async () => {
      const { service, calls } = routes(dated('May 2008', true));
      const prefill = found(await lookupIsbn(ISBN13, defaults, { service }));
      expect(calls.some((c) => c.includes('/works/'))).toBe(false);
      expect(prefill.book.publicationYear).toBe(2008);
    });

    it('authors via the work, no year: one work request gives both', async () => {
      const { service, calls } = routes(dated('undated', false));
      const prefill = found(await lookupIsbn(ISBN13, defaults, { service }));
      expect(calls.filter((c) => c.includes('/works/'))).toHaveLength(1);
      expect(prefill.book.publicationYear).toBe(1938);
      expect(prefill.book.author).toBe('J.R.R. Tolkien');
    });

    it('authors via the work, with a year: the edition’s year is kept', async () => {
      const { service } = routes(dated('1967-08', false));
      const prefill = found(await lookupIsbn(ISBN13, defaults, { service }));
      expect(prefill.book.publicationYear).toBe(1967);
      expect(prefill.book.author).toBe('J.R.R. Tolkien');
    });

    it('a failing work request leaves the year empty but still finds the book', async () => {
      const { service } = routedService({
        [`${B}/isbn/${ISBN13}.json`]: () => json(dated(null, true)),
        [`${B}/works/OL27482W.json`]: () => json('x', 500),
        [`${B}/authors/OL26320A.json`]: () => json(fixture('author-tolkien')),
      });
      const prefill = found(await lookupIsbn(ISBN13, defaults, { service }));
      expect(prefill.book.publicationYear).toBeNull();
      expect(prefill.book.author).toBe('J.R.R. Tolkien');
    });
  });

  it('keeps the looked-up ISBN when the edition lists none, and the title fallback is empty', async () => {
    const { service } = routedService({
      [`${B}/isbn/${ISBN13}.json`]: () => json('{"key":"/books/OL1M"}'),
    });
    const prefill = found(await lookupIsbn(ISBN13, defaults, { service }));
    expect(prefill.book.isbn).toBe(ISBN13);
    expect(prefill.book.title).toBe('');
    expect(prefill.coverId).toBeNull();
    expect(prefill.work).toBeNull();
  });

  it('malformed author and work keys from the data are never requested', async () => {
    const edition = JSON.stringify({
      title: 'Hostile',
      authors: [{ key: '@evil.example/x' }, { key: '/authors/../../etc' }],
      works: [{ key: '/works/OL1W/../../x' }],
    });
    const { service, calls } = routedService({ [`${B}/isbn/${ISBN13}.json`]: () => json(edition) });
    const prefill = found(await lookupIsbn(ISBN13, defaults, { service }));
    expect(calls).toEqual([`${B}/isbn/${ISBN13}.json`]);
    expect(prefill.book.author).toBe('');
    expect(prefill.work).toBeNull();
  });

  it('not-found: 404, an implausible ISBN (no request)', async () => {
    const { service, calls } = routedService({});
    expect(await lookupIsbn(ISBN13, defaults, { service })).toEqual({ kind: 'not-found' });
    expect(calls).toHaveLength(1);
    for (const bad of ['', '   ', 'abc', '123', '../../x', '9780547928227/../x']) {
      expect(await lookupIsbn(bad, defaults, { service })).toEqual({ kind: 'not-found' });
    }
    expect(calls).toHaveLength(1);
  });

  it('error variants carry the reason and offline', async () => {
    const reasons = [
      [429, 'throttled'],
      [403, 'throttled'],
      [500, 'server'],
      [503, 'server'],
    ] as const;
    for (const [status, reason] of reasons) {
      const { service } = routedService({ [`${B}/isbn/${ISBN13}.json`]: () => json('{}', status) });
      expect(await lookupIsbn(ISBN13, defaults, { service })).toEqual({
        kind: 'error',
        reason,
        offline: false,
      });
    }
    const bad = routedService({ [`${B}/isbn/${ISBN13}.json`]: () => json('<html>') });
    expect(await lookupIsbn(ISBN13, defaults, { service: bad.service })).toMatchObject({
      kind: 'error',
      reason: 'bad-data',
      offline: false,
    });
    const { OpenLibraryService } = await import('../../../src/resources/open-library-service');
    const down = new OpenLibraryService({
      fetch: () => Promise.reject(new TypeError('Failed to fetch')),
    });
    expect(await lookupIsbn(ISBN13, defaults, { service: down })).toEqual({
      kind: 'error',
      reason: 'network',
      offline: true,
    });
  });

  it('timeout and abort', async () => {
    const slow = hangingService(20);
    expect(await lookupIsbn(ISBN13, defaults, { service: slow.service })).toEqual({
      kind: 'error',
      reason: 'timeout',
      offline: false,
    });
    const hang = hangingService();
    const controller = new AbortController();
    const pending = lookupIsbn(ISBN13, defaults, {
      service: hang.service,
      signal: controller.signal,
    });
    controller.abort();
    expect(await pending).toEqual({ kind: 'error', reason: 'aborted', offline: false });
  });

  it('an abort between steps stops before the next request', async () => {
    const controller = new AbortController();
    const { service, calls } = routedService({
      ...hobbitRoutes,
      [`${B}/isbn/${ISBN13}.json`]: () => {
        controller.abort();
        return json(fixture('isbn-9780547928227'));
      },
    });
    const r = await lookupIsbn(ISBN13, defaults, { service, signal: controller.signal });
    expect(r).toMatchObject({ kind: 'error', reason: 'aborted' });
    expect(calls).toHaveLength(1);
  });
});

describe('resolveAuthorNames', () => {
  it('returns names in key order, leaving out failures, blanks, bad keys and duplicates', async () => {
    const { service, calls } = routedService({
      [`${B}/authors/OL26320A.json`]: () => json(fixture('author-tolkien')),
      [`${B}/authors/OL18319A.json`]: () => json(fixture('author-twain')),
      [`${B}/authors/OL3A.json`]: () => json('{"name":"  "}'),
      [`${B}/authors/OL4A.json`]: () => json('oops', 500),
    });
    const names = await resolveAuthorNames(
      [
        '/authors/OL18319A',
        '/authors/OL3A',
        'junk',
        '/authors/OL4A',
        '/authors/OL26320A',
        '/authors/OL18319A',
        '/authors/OL5A',
      ],
      { service },
    );
    expect(names).toEqual(['Mark Twain', 'J.R.R. Tolkien']);
    expect(calls).toHaveLength(5);
  });

  it('asks for at most 20 authors and nothing for an empty list', async () => {
    const { service, calls } = routedService({});
    await resolveAuthorNames(
      Array.from({ length: 50 }, (_, i) => `/authors/OL${i + 1}A`),
      { service },
    );
    expect(calls).toHaveLength(20);
    expect(await resolveAuthorNames([], { service })).toEqual([]);
    expect(calls).toHaveLength(20);
  });
});

describe('genres of the edition', () => {
  it('come from its own subjects, without another request', async () => {
    const edition = JSON.stringify({
      title: 'Soups',
      publish_date: '2000',
      authors: [{ key: '/authors/OL26320A' }],
      subjects: ['Cooking', 4, 'Cooking (Soups)'],
    });
    const { service, calls } = routedService({
      ...hobbitRoutes,
      [`${B}/isbn/${ISBN13}.json`]: () => json(edition),
    });
    expect(found(await lookupIsbn(ISBN13, defaults, { service })).genres).toEqual(['leisure']);
    expect(calls).toHaveLength(2);
  });

  it('come from the work rather, when that is asked anyway', async () => {
    const lookup = async (subjects: string[]) => {
      const { service } = routedService({
        ...hobbitRoutes,
        [`${B}/isbn/${ISBN13}.json`]: () =>
          json(
            JSON.stringify({
              title: 'Soups',
              authors: [{ key: '/authors/OL26320A' }],
              works: [{ key: '/works/OL9W' }],
              subjects: ['Cooking', 'Cooking (Soups)'],
            }),
          ),
        [`${B}/works/OL9W.json`]: () => json(JSON.stringify({ title: 'Soups', subjects })),
      });
      return found(await lookupIsbn(ISBN13, defaults, { service })).genres;
    };
    expect(await lookup(['Fantasy fiction', 'Dragons'])).toEqual(['fantasy']);
    expect(await lookup([])).toEqual(['leisure']);
  });
});
