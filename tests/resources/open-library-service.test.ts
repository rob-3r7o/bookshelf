import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { OLSearchType } from '../../src/core/constants/enums/enums';
import {
  OpenLibraryService,
  buildAuthorUrl,
  buildCoverUrl,
  buildEditionByIsbnUrl,
  buildEditionUrl,
  buildSearchUrl,
  buildWorkUrl,
  searchTypeParam,
} from '../../src/resources/open-library-service';

function fixture(name: string): string {
  return readFileSync(new URL(`../fixtures/openlibrary/${name}.json`, import.meta.url), 'utf8');
}

const FIELDS =
  'key,title,subtitle,author_key,author_name,editions,number_of_pages_median,first_publish_year,isbn,edition_key,cover_edition_key,cover_i';
const TAIL = `&limit=10&offset=0&mode=everything&fields=${FIELDS}`;

function search(query: string, searchType: OLSearchType = OLSearchType.general): string {
  return buildSearchUrl({ query, offset: 0, limit: 10, searchType });
}

type FetchMock = ReturnType<typeof vi.fn<typeof fetch>>;

function jsonResponse(body: string, status = 200): Response {
  return new Response(body, { status, headers: { 'content-type': 'application/json' } });
}

function service(handler: (url: string, init?: RequestInit) => Response | Promise<Response>): {
  svc: OpenLibraryService;
  fetchMock: FetchMock;
} {
  const fetchMock = vi.fn<typeof fetch>((input, init) =>
    Promise.resolve(handler(input as string, init)),
  );
  return { svc: new OpenLibraryService({ fetch: fetchMock }), fetchMock };
}

/** A fetch that never answers but, like the real one, rejects when its signal aborts. */
function hangingFetch(): FetchMock {
  return vi.fn<typeof fetch>(
    (_input, init) =>
      new Promise((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () =>
          reject(new DOMException('fetch aborted', 'AbortError')),
        );
      }),
  );
}

describe('URLs (Dart Uri.parse of the interpolated string)', () => {
  it('search: parameter name per search type, limit/offset/mode/fields in Dart order', () => {
    expect(search('the hobbit')).toBe(`https://openlibrary.org/search.json?q=the%20hobbit${TAIL}`);
    expect(search('dune', OLSearchType.title)).toBe(
      `https://openlibrary.org/search.json?title=dune${TAIL}`,
    );
    expect(search('le guin', OLSearchType.author)).toBe(
      `https://openlibrary.org/search.json?author=le%20guin${TAIL}`,
    );
    expect(search('9780547928227', OLSearchType.isbn)).toBe(
      `https://openlibrary.org/search.json?isbn=9780547928227${TAIL}`,
    );
    expect(search('OL123M', OLSearchType.openlibraryId)).toBe(
      `https://openlibrary.org/search.json?q=OL123M${TAIL}`,
    );
  });

  it('searchTypeParam', () => {
    expect([0, 1, 2, 3, 4].map((t) => searchTypeParam(t as OLSearchType))).toEqual([
      'q',
      'title',
      'author',
      'isbn',
      'q',
    ]);
  });

  it('limit and offset are interpolated as given', () => {
    expect(
      buildSearchUrl({ query: 'x', offset: 40, limit: 20, searchType: OLSearchType.general }),
    ).toBe(
      `https://openlibrary.org/search.json?q=x&limit=20&offset=40&mode=everything&fields=${FIELDS}`,
    );
  });

  it('spaces become %20, non-ASCII is UTF-8 percent-encoded', () => {
    expect(search('a b  c')).toContain('?q=a%20b%20%20c&limit=10');
    expect(search('Brontë')).toContain('?q=Bront%C3%AB&limit=10');
    expect(search('日本')).toContain('?q=%E6%97%A5%E6%9C%AC&limit=10');
    expect(search('😀')).toContain('?q=%F0%9F%98%80&limit=10');
    expect(search('é\n\t')).toContain('?q=%C3%A9%0A%09&limit=10');
  });

  it('& is not encoded: it starts a new parameter, as in Dart', () => {
    expect(search('war & peace')).toBe(
      `https://openlibrary.org/search.json?q=war%20&%20peace${TAIL}`,
    );
    expect(search('a&limit=99')).toContain('?q=a&limit=99&limit=10&');
  });

  it('+ and = are kept as they are (the server reads + as a space)', () => {
    expect(search('c++')).toContain('?q=c++&limit=10');
    expect(search('a=b')).toContain('?q=a=b&limit=10');
  });

  it('# starts the fragment: it and the rest of the URL are dropped, as in Dart', () => {
    expect(search('c#')).toBe('https://openlibrary.org/search.json?q=c');
    expect(search('a#b&c')).toBe('https://openlibrary.org/search.json?q=a');
    expect(search('#')).toBe('https://openlibrary.org/search.json?q=');
  });

  it('percent escapes: valid ones kept (hex upper-cased), unreserved ones decoded, bad ones escaped', () => {
    expect(search('a%20b')).toContain('?q=a%20b&');
    expect(search('%e2%82%ac')).toContain('?q=%E2%82%AC&');
    expect(search('%41%7e%2D')).toContain('?q=A~-&');
    expect(search('100%')).toContain('?q=100%25&');
    expect(search('50%off')).toContain('?q=50%25off&');
    expect(search('%4')).toContain('?q=%254&');
    expect(search('%zz')).toContain('?q=%25zz&');
  });

  it('characters outside the query set are escaped, delimiters allowed in a query are not', () => {
    expect(search('a"b<c>d')).toContain('?q=a%22b%3Cc%3Ed&');
    expect(search('a[1]')).toContain('?q=a%5B1%5D&');
    expect(search('a\\b^c`d{e|f}')).toContain('?q=a%5Cb%5Ec%60d%7Be%7Cf%7D&');
    expect(search("it's (a) *!$;,:@/?")).toContain("?q=it's%20(a)%20*!$;,:@/?&");
    expect(search('~_.-')).toContain('?q=~_.-&');
  });

  it('an empty query still builds a URL', () => {
    expect(search('')).toBe(`https://openlibrary.org/search.json?q=${TAIL}`);
  });

  it('edition uses /books/ (not Dart’s /works/)', () => {
    expect(buildEditionUrl('OL7353617M')).toBe('https://openlibrary.org/books/OL7353617M.json');
  });

  it('work and author keys keep their leading slash, so a work URL has a double slash like Dart’s', () => {
    expect(buildWorkUrl('/works/OL27482W')).toBe('https://openlibrary.org//works/OL27482W.json');
    expect(buildAuthorUrl('/authors/OL26320A')).toBe(
      'https://openlibrary.org/authors/OL26320A.json',
    );
  });

  it('ISBN lookups and covers', () => {
    expect(buildEditionByIsbnUrl('9780547928227')).toBe(
      'https://openlibrary.org/isbn/9780547928227.json',
    );
    expect(buildCoverUrl('9780547928227')).toBe(
      'https://covers.openlibrary.org/b/isbn/9780547928227-L.jpg',
    );
  });

  it('paths: spaces escaped, backslash becomes /, dot segments removed, ? and # end the path', () => {
    expect(buildEditionByIsbnUrl('978 054')).toBe('https://openlibrary.org/isbn/978%20054.json');
    expect(buildEditionByIsbnUrl('a\\b')).toBe('https://openlibrary.org/isbn/a/b.json');
    expect(buildAuthorUrl('/authors/../x/./y')).toBe('https://openlibrary.org/x/y.json');
    expect(buildEditionByIsbnUrl('1?x=2')).toBe('https://openlibrary.org/isbn/1?x=2.json');
    expect(buildEditionByIsbnUrl('1#2')).toBe('https://openlibrary.org/isbn/1');
    expect(buildEditionByIsbnUrl('é')).toBe('https://openlibrary.org/isbn/%C3%A9.json');
  });
});

describe('requests', () => {
  it('passes the built URL and an AbortSignal to fetch', async () => {
    const { svc, fetchMock } = service(() => jsonResponse(fixture('search-q')));
    await svc.getResults({
      query: 'the hobbit',
      offset: 0,
      limit: 10,
      searchType: OLSearchType.general,
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe(`https://openlibrary.org/search.json?q=the%20hobbit${TAIL}`);
    expect(init?.signal).toBeInstanceOf(AbortSignal);
  });

  it('uses the global fetch when none is injected, looked up at call time', async () => {
    const stub = vi.fn<typeof fetch>(() =>
      Promise.resolve(jsonResponse(fixture('author-tolkien'))),
    );
    vi.stubGlobal('fetch', stub);
    try {
      const a = await new OpenLibraryService().getAuthor({ key: '/authors/OL26320A' });
      expect(a?.name).toBe('J.R.R. Tolkien');
      expect(stub).toHaveBeenCalledWith(
        'https://openlibrary.org/authors/OL26320A.json',
        expect.anything(),
      );
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('refuses URLs that leave the service origin (e.g. a malicious author key)', async () => {
    const { svc, fetchMock } = service(() => jsonResponse('{}'));
    await expect(svc.getAuthor({ key: '@evil.example/x' })).rejects.toThrow(/Refusing/);
    await expect(svc.getWork('x')).resolves.toBeDefined(); // same origin: fine
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0]![0]).not.toContain('evil');
  });
});

describe('getResults', () => {
  it('parses the recorded search response', async () => {
    const { svc } = service(() => jsonResponse(fixture('search-q')));
    const r = await svc.getResults({
      query: 'the hobbit',
      offset: 0,
      limit: 10,
      searchType: OLSearchType.general,
    });
    expect(r.numFound).toBe(469);
    expect(r.docs).toHaveLength(10);
    expect(r.docs[0]?.title).toBe('The Hobbit');
  });

  const params = { query: 'x', offset: 0, limit: 10, searchType: OLSearchType.general };

  it('does not look at the status code (Dart parses the body regardless)', async () => {
    const { svc } = service(() => jsonResponse(fixture('search-isbn'), 500));
    expect((await svc.getResults(params)).docs).toHaveLength(1);
  });

  it('throws when the body is not JSON', async () => {
    const { svc } = service(() => jsonResponse('<html>Bad gateway</html>', 502));
    await expect(svc.getResults(params)).rejects.toThrow(SyntaxError);
  });

  it('throws when docs is missing (error bodies of the API)', async () => {
    const { svc } = service(() => jsonResponse('{"error":"bad"}', 422));
    await expect(svc.getResults(params)).rejects.toThrow(/docs/);
  });

  it('propagates network failures', async () => {
    const svc = new OpenLibraryService({
      fetch: () => Promise.reject(new TypeError('Failed to fetch')),
    });
    await expect(svc.getResults(params)).rejects.toThrow(TypeError);
  });
});

describe('getEdition / getWork', () => {
  it('getEdition fetches /books/<OLID>.json and parses', async () => {
    const { svc, fetchMock } = service(() => jsonResponse(fixture('edition-fantastic-mr-fox')));
    const e = await svc.getEdition('OL7353617M');
    expect(fetchMock.mock.calls[0]![0]).toBe('https://openlibrary.org/books/OL7353617M.json');
    expect(e.title).toBe('Fantastic Mr. Fox');
    expect(e.covers).toEqual([15152634, 8739161, -1]);
  });

  it('getEdition ignores the status and throws on bad JSON', async () => {
    expect((await service(() => jsonResponse('{}', 404)).svc.getEdition('OL1M')).title).toBeNull();
    await expect(
      service(() => jsonResponse('not json', 200)).svc.getEdition('OL1M'),
    ).rejects.toThrow(SyntaxError);
  });

  it('getWork fetches <baseUrl>/<key>.json and parses both description shapes', async () => {
    const hobbit = service(() => jsonResponse(fixture('work-hobbit')));
    const w = await hobbit.svc.getWork('/works/OL27482W');
    expect(hobbit.fetchMock.mock.calls[0]![0]).toBe('https://openlibrary.org//works/OL27482W.json');
    expect(w.description).toContain('tale of high adventure');
    expect(w.authorKeys).toEqual(['/authors/OL26320A']);

    const fox = await service(() => jsonResponse(fixture('work-fantastic-mr-fox'))).svc.getWork(
      '/works/OL45804W',
    );
    expect(fox.description).toContain('Fantastic Mr. Fox');
  });

  it('getWork throws on bad JSON, a non-object body and a bad description', async () => {
    await expect(service(() => jsonResponse('')).svc.getWork('/works/x')).rejects.toThrow(
      SyntaxError,
    );
    await expect(service(() => jsonResponse('[]')).svc.getWork('/works/x')).rejects.toThrow();
    await expect(
      service(() => jsonResponse('{"description":5}')).svc.getWork('/works/x'),
    ).rejects.toThrow(/description/);
  });
});

describe('getEditionByISBN', () => {
  it('parses a 200 (the redirect to /books/ is followed by fetch)', async () => {
    const { svc, fetchMock } = service(() => jsonResponse(fixture('isbn-9780547928227')));
    const e = await svc.getEditionByISBN({ isbn: '9780547928227' });
    expect(fetchMock.mock.calls[0]![0]).toBe('https://openlibrary.org/isbn/9780547928227.json');
    expect(e?.key).toBe('/books/OL33891995M');
    expect(e?.isbn13).toEqual(['9780547928227']);
  });

  it.each([201, 301, 400, 404, 500, 503])('returns null for status %i', async (status) => {
    const { svc } = service(() =>
      jsonResponse(status === 404 ? '{"error":"notfound"}' : 'x', status),
    );
    await expect(svc.getEditionByISBN({ isbn: '1' })).resolves.toBeNull();
  });

  it('a 200 with bad JSON throws', async () => {
    const { svc } = service(() => jsonResponse('oops'));
    await expect(svc.getEditionByISBN({ isbn: '1' })).rejects.toThrow(SyntaxError);
  });
});

describe('getAuthor', () => {
  it('parses a 200 into name and key', async () => {
    const { svc, fetchMock } = service(() => jsonResponse(fixture('author-twain')));
    const a = await svc.getAuthor({ key: '/authors/OL18319A' });
    expect(fetchMock.mock.calls[0]![0]).toBe('https://openlibrary.org/authors/OL18319A.json');
    expect(a?.name).toBe('Mark Twain');
    expect(a?.key).toBe('/authors/OL18319A');
  });

  it.each([404, 500])('returns null for status %i', async (status) => {
    const { svc } = service(() => jsonResponse('not json', status));
    await expect(svc.getAuthor({ key: '/authors/OL1A' })).resolves.toBeNull();
  });

  it('a 200 with bad JSON or a wrong type throws', async () => {
    await expect(
      service(() => jsonResponse('{')).svc.getAuthor({ key: '/authors/OL1A' }),
    ).rejects.toThrow(SyntaxError);
    await expect(
      service(() => jsonResponse('{"name":3}')).svc.getAuthor({ key: '/authors/OL1A' }),
    ).rejects.toThrow(/name/);
  });
});

describe('getCover', () => {
  function bytesResponse(length: number, status = 200): Response {
    return new Response(new Uint8Array(length).fill(7), { status });
  }

  it('returns the bytes when there are at least 500', async () => {
    const { svc, fetchMock } = service(() => bytesResponse(500));
    const bytes = await svc.getCover('9780547928227');
    expect(fetchMock.mock.calls[0]![0]).toBe(
      'https://covers.openlibrary.org/b/isbn/9780547928227-L.jpg',
    );
    expect(bytes).toBeInstanceOf(Uint8Array);
    expect(bytes).toHaveLength(500);
    expect(bytes?.[0]).toBe(7);
  });

  it.each([0, 43, 499])('returns null for a %i byte body', async (length) => {
    const { svc } = service(() => bytesResponse(length));
    await expect(svc.getCover('1')).resolves.toBeNull();
  });

  it('does not check the status (Dart only looks at the length)', async () => {
    const { svc } = service(() => bytesResponse(800, 404));
    await expect(svc.getCover('1')).resolves.toHaveLength(800);
  });

  it('returns null on any error', async () => {
    const failing = new OpenLibraryService({ fetch: () => Promise.reject(new TypeError('net')) });
    await expect(failing.getCover('1')).resolves.toBeNull();
    const brokenBody = service(
      () =>
        ({
          status: 200,
          arrayBuffer: () => Promise.reject(new Error('reset')),
        }) as unknown as Response,
    );
    await expect(brokenBody.svc.getCover('1')).resolves.toBeNull();
  });
});

describe('timeout and abort', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  const params = { query: 'x', offset: 0, limit: 10, searchType: OLSearchType.general };

  async function rejection(p: Promise<unknown>): Promise<unknown> {
    return p.then(
      () => {
        throw new Error('expected a rejection');
      },
      (e: unknown) => e,
    );
  }

  it('rejects with an AbortError after the timeout and aborts the fetch signal', async () => {
    const fetchMock = hangingFetch();
    const svc = new OpenLibraryService({ fetch: fetchMock, timeoutMs: 1000 });
    const p = rejection(svc.getResults(params));
    await vi.advanceTimersByTimeAsync(999);
    expect(fetchMock.mock.calls[0]![1]?.signal?.aborted).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    const e = (await p) as DOMException;
    expect(e).toBeInstanceOf(DOMException);
    expect(e.name).toBe('AbortError');
    expect(e.message).toMatch(/timed out after 1000 ms/);
    expect(fetchMock.mock.calls[0]![1]?.signal?.aborted).toBe(true);
  });

  it('the default timeout is 30 s', async () => {
    const svc = new OpenLibraryService({ fetch: hangingFetch() });
    const p = rejection(svc.getEdition('OL1M'));
    await vi.advanceTimersByTimeAsync(29_999);
    let settled = false;
    void p.then(() => (settled = true));
    await vi.advanceTimersByTimeAsync(0);
    expect(settled).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect(((await p) as DOMException).name).toBe('AbortError');
  });

  it('times out even if fetch ignores its signal', async () => {
    const svc = new OpenLibraryService({ fetch: () => new Promise(() => {}), timeoutMs: 50 });
    const p = rejection(svc.getWork('/works/x'));
    await vi.advanceTimersByTimeAsync(50);
    expect(((await p) as DOMException).name).toBe('AbortError');
  });

  it('the timeout also covers reading the body', async () => {
    const stuckBody = {
      status: 200,
      text: () => new Promise<string>(() => {}),
    } as unknown as Response;
    const svc = new OpenLibraryService({ fetch: () => Promise.resolve(stuckBody), timeoutMs: 50 });
    const p = rejection(svc.getAuthor({ key: '/authors/OL1A' }));
    await vi.advanceTimersByTimeAsync(50);
    expect(((await p) as DOMException).name).toBe('AbortError');
  });

  it('a caller abort rejects with an AbortError', async () => {
    const fetchMock = hangingFetch();
    const svc = new OpenLibraryService({ fetch: fetchMock });
    const ac = new AbortController();
    const p = rejection(svc.getEditionByISBN({ isbn: '1' }, { signal: ac.signal }));
    await vi.advanceTimersByTimeAsync(10);
    ac.abort();
    const e = (await p) as DOMException;
    expect(e.name).toBe('AbortError');
    expect(e.message).toMatch(/aborted/);
    expect(fetchMock.mock.calls[0]![1]?.signal?.aborted).toBe(true);
  });

  it('an already aborted signal rejects without calling fetch', async () => {
    const fetchMock = hangingFetch();
    const svc = new OpenLibraryService({ fetch: fetchMock });
    const ac = new AbortController();
    ac.abort();
    const e = (await rejection(svc.getResults(params, { signal: ac.signal }))) as DOMException;
    expect(e.name).toBe('AbortError');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('every JSON method rejects with AbortError when aborted', async () => {
    const svc = new OpenLibraryService({ fetch: hangingFetch() });
    const ac = new AbortController();
    const calls = [
      svc.getResults(params, { signal: ac.signal }),
      svc.getEdition('OL1M', { signal: ac.signal }),
      svc.getWork('/works/OL1W', { signal: ac.signal }),
      svc.getEditionByISBN({ isbn: '1' }, { signal: ac.signal }),
      svc.getAuthor({ key: '/authors/OL1A' }, { signal: ac.signal }),
    ].map((p) => rejection(p));
    ac.abort();
    for (const e of await Promise.all(calls)) expect((e as DOMException).name).toBe('AbortError');
  });

  it('getCover resolves null on timeout and on abort (Dart catches everything)', async () => {
    const svc = new OpenLibraryService({ fetch: hangingFetch(), timeoutMs: 100 });
    const timedOut = svc.getCover('1');
    await vi.advanceTimersByTimeAsync(100);
    await expect(timedOut).resolves.toBeNull();

    const ac = new AbortController();
    const aborted = svc.getCover('1', { signal: ac.signal });
    ac.abort();
    await expect(aborted).resolves.toBeNull();

    const pre = new AbortController();
    pre.abort();
    await expect(svc.getCover('1', { signal: pre.signal })).resolves.toBeNull();
  });

  it('clears its timer after a normal response and after a failure', async () => {
    const ok = service(() => jsonResponse(fixture('author-tolkien')));
    await ok.svc.getAuthor({ key: '/authors/OL26320A' });
    expect(vi.getTimerCount()).toBe(0);
    const failing = new OpenLibraryService({ fetch: () => Promise.reject(new TypeError('x')) });
    await expect(failing.getWork('/works/x')).rejects.toThrow(TypeError);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('a late timeout does not affect a completed request', async () => {
    const ok = service(() => jsonResponse(fixture('author-tolkien')));
    const a = await ok.svc.getAuthor({ key: '/authors/OL26320A' });
    await vi.advanceTimersByTimeAsync(60_000);
    expect(a?.name).toBe('J.R.R. Tolkien');
  });
});
