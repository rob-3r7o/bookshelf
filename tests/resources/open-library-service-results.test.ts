// Status-preserving variants (`tryGet…`) of the Open Library service (plans/phase-3.md contract 5).
import { describe, expect, it, vi } from 'vitest';
import { OLSearchType } from '../../src/core/constants/enums/enums';
import {
  OpenLibraryService,
  buildCoverByIdUrl,
  buildSafeSearchUrl,
  buildWorkEditionsUrl,
  type ServiceFailure,
} from '../../src/resources/open-library-service';
import { fixture, hangingService, image, json, routedService } from '../logic/open-library/helpers';

const params = { query: 'dune', offset: 0, limit: 10, searchType: OLSearchType.general };
const FIELDS =
  'key,title,subtitle,author_key,author_name,editions,number_of_pages_median,first_publish_year,isbn,edition_key,cover_edition_key,cover_i';

function answering(response: () => Response | Promise<Response>) {
  const fetchMock = vi.fn<typeof fetch>(() => Promise.resolve(response()));
  return new OpenLibraryService({ fetch: fetchMock, timeoutMs: 100 });
}

describe('URLs', () => {
  it('safe search URL: URLSearchParams encoding, Dart parameter order, literal fields', () => {
    expect(buildSafeSearchUrl(params)).toBe(
      `https://openlibrary.org/search.json?q=dune&limit=10&offset=0&mode=everything&fields=${FIELDS}`,
    );
    expect(
      buildSafeSearchUrl({ ...params, query: 'the hobbit', searchType: OLSearchType.title }),
    ).toContain('?title=the+hobbit&limit=10');
    expect(buildSafeSearchUrl({ ...params, offset: 20, searchType: OLSearchType.isbn })).toContain(
      '?isbn=dune&limit=10&offset=20&',
    );
  });

  it('reserved characters stay inside the query value', () => {
    const url = new URL(buildSafeSearchUrl({ ...params, query: 'Tom & Jerry #1 +2 100% a=b?c' }));
    expect(url.searchParams.get('q')).toBe('Tom & Jerry #1 +2 100% a=b?c');
    expect(url.searchParams.get('limit')).toBe('10');
    expect(url.searchParams.get('offset')).toBe('0');
    expect(url.searchParams.get('mode')).toBe('everything');
    expect(url.searchParams.get('fields')).toBe(FIELDS);
    expect(url.hash).toBe('');
    expect([...url.searchParams.keys()]).toEqual(['q', 'limit', 'offset', 'mode', 'fields']);
    const raw = buildSafeSearchUrl({ ...params, query: '&limit=999#x+y' });
    expect(raw).toContain('q=%26limit%3D999%23x%2By&limit=10');
  });

  it('non-ASCII and quotes are encoded', () => {
    const url = new URL(buildSafeSearchUrl({ ...params, query: 'Ünïcode "x" <y>' }));
    expect(url.searchParams.get('q')).toBe('Ünïcode "x" <y>');
  });

  it('limit and offset are clamped to sane integers', () => {
    const url = buildSafeSearchUrl({ ...params, limit: 0, offset: -5 });
    expect(url).toContain('limit=1&offset=0');
  });

  it('editions and cover-by-id URLs', () => {
    expect(buildWorkEditionsUrl('OL45804W', 20, 10)).toBe(
      'https://openlibrary.org/works/OL45804W/editions.json?limit=10&offset=20',
    );
    expect(buildCoverByIdUrl(15152634)).toBe('https://covers.openlibrary.org/b/id/15152634-L.jpg');
  });
});

describe('tryGetResults', () => {
  it('returns the parsed page and sends the literal query', async () => {
    const { service, calls } = routedService({
      [buildSafeSearchUrl({ ...params, query: 'a&b#c+d' })]: () => json(fixture('search-q')),
    });
    const r = await service.tryGetResults({ ...params, query: 'a&b#c+d' });
    expect(r.ok && r.value.numFound).toBe(469);
    expect(calls).toHaveLength(1);
    expect(calls[0]).toContain('q=a%26b%23c%2Bd&limit=10');
  });
});

describe('failure reasons', () => {
  const cases: [string, () => Response, ServiceFailure][] = [
    ['404', () => json('{}', 404), 'not-found'],
    ['410', () => json('{}', 410), 'not-found'],
    ['429', () => json('{}', 429), 'throttled'],
    ['403', () => json('{}', 403), 'throttled'],
    ['500', () => json('{}', 500), 'server'],
    [
      '502 with an HTML body',
      () => new Response('<html>Bad gateway</html>', { status: 502 }),
      'server',
    ],
    ['503', () => json('{}', 503), 'server'],
    ['400', () => json('{}', 400), 'bad-data'],
    ['204 empty', () => new Response(null, { status: 204 }), 'bad-data'],
  ];

  it.each(cases)('%s → %s', async (_name, response, reason) => {
    const service = answering(response);
    expect(await service.tryGetResults(params)).toEqual({ ok: false, reason });
    expect(await service.tryGetEditionByISBN('9780547928227')).toEqual({ ok: false, reason });
    expect(await service.tryGetWork('OL1W')).toEqual({ ok: false, reason });
    expect(await service.tryGetAuthor('OL1A')).toEqual({ ok: false, reason });
    expect(await service.tryGetEdition('OL1M')).toEqual({ ok: false, reason });
    expect(await service.tryGetWorkEditions('OL1W', 0, 10)).toEqual({ ok: false, reason });
  });

  it('a 200 with an unreadable body is bad-data', async () => {
    expect(await answering(() => json('<html>nope</html>')).tryGetResults(params)).toEqual({
      ok: false,
      reason: 'bad-data',
    });
    expect(await answering(() => json('{"error":"x"}')).tryGetResults(params)).toEqual({
      ok: false,
      reason: 'bad-data',
    });
    expect(await answering(() => json('{"docs":[{"title":5}]}')).tryGetResults(params)).toEqual({
      ok: false,
      reason: 'bad-data',
    });
    for (const body of ['not json', '[]', '{"title":5}']) {
      expect(await answering(() => json(body)).tryGetWork('OL1W')).toEqual({
        ok: false,
        reason: 'bad-data',
      });
    }
    expect(await answering(() => json('{"name":5}')).tryGetAuthor('OL1A')).toEqual({
      ok: false,
      reason: 'bad-data',
    });
    expect(await answering(() => json('{"title":5}')).tryGetEditionByISBN('9780547928227')).toEqual(
      {
        ok: false,
        reason: 'bad-data',
      },
    );
    expect(await answering(() => json('{"size":1}')).tryGetWorkEditions('OL1W', 0, 5)).toEqual({
      ok: false,
      reason: 'bad-data',
    });
  });

  it('a 200 with JSON of the right shape is ok', async () => {
    const service = answering(() => json('{"title":"x"}'));
    expect(await service.tryGetWork('OL1W')).toMatchObject({ ok: true });
  });

  it('network failure → network (also while reading the body)', async () => {
    const down = new OpenLibraryService({
      fetch: () => Promise.reject(new TypeError('Failed to fetch')),
    });
    expect(await down.tryGetResults(params)).toEqual({ ok: false, reason: 'network' });
    expect(await down.tryGetCoverImage('https://covers.openlibrary.org/b/id/1-L.jpg')).toEqual({
      ok: false,
      reason: 'network',
    });
    const broken = answering(
      () =>
        new Response(
          new ReadableStream({
            start(c) {
              c.error(new TypeError('connection reset'));
            },
          }),
          { status: 200 },
        ),
    );
    expect(await broken.tryGetResults(params)).toEqual({ ok: false, reason: 'network' });
  });

  it('timeout → timeout (a hanging request, a slow body)', async () => {
    const { service } = hangingService(20);
    expect(await service.tryGetResults(params)).toEqual({ ok: false, reason: 'timeout' });
    expect(await service.tryGetCoverImage('https://covers.openlibrary.org/b/id/1-L.jpg')).toEqual({
      ok: false,
      reason: 'timeout',
    });
  });

  it('abort → aborted (before the call, during it)', async () => {
    const { service, fetchMock } = hangingService();
    const early = new AbortController();
    early.abort();
    expect(await service.tryGetResults(params, { signal: early.signal })).toEqual({
      ok: false,
      reason: 'aborted',
    });
    expect(fetchMock).not.toHaveBeenCalled();

    const late = new AbortController();
    const pending = service.tryGetWork('OL1W', { signal: late.signal });
    late.abort();
    expect(await pending).toEqual({ ok: false, reason: 'aborted' });
  });

  it('invalid ids are not-found without a request', async () => {
    const { service, fetchMock } = hangingService();
    expect(await service.tryGetWork('../../x')).toEqual({ ok: false, reason: 'not-found' });
    expect(await service.tryGetAuthor('@evil.example/x')).toEqual({
      ok: false,
      reason: 'not-found',
    });
    expect(await service.tryGetEdition('OL1W')).toEqual({ ok: false, reason: 'not-found' });
    expect(await service.tryGetWorkEditions('OL1A', 0, 10)).toEqual({
      ok: false,
      reason: 'not-found',
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('a cross-origin cover URL is refused as bad-data', async () => {
    const { service, fetchMock } = hangingService();
    expect(await service.tryGetCoverImage('https://evil.example/x.jpg')).toEqual({
      ok: false,
      reason: 'bad-data',
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe('Dart-shaped methods keep their behaviour', () => {
  it('a timeout still rejects with an AbortError', async () => {
    const { service } = hangingService(20);
    await expect(service.getWork('/works/OL1W')).rejects.toMatchObject({ name: 'AbortError' });
  });
});

describe('tryGetCoverImage', () => {
  it('returns bytes and content type for a 200', async () => {
    const service = answering(() => image(600));
    const r = await service.tryGetCoverImage('https://covers.openlibrary.org/b/id/1-L.jpg');
    expect(r.ok && r.value.bytes.length).toBe(600);
    expect(r.ok && r.value.contentType).toBe('image/jpeg');
  });

  it('a 404 HTML body is not-found, not bytes', async () => {
    const service = answering(
      () =>
        new Response('<html>404</html>', { status: 404, headers: { 'content-type': 'text/html' } }),
    );
    expect(await service.tryGetCoverImage('https://covers.openlibrary.org/b/id/1-L.jpg')).toEqual({
      ok: false,
      reason: 'not-found',
    });
  });
});

describe('tryGetWorkEditions', () => {
  it('requests the paged URL and parses entries', async () => {
    const { service, calls } = routedService({
      'https://openlibrary.org/works/OL45804W/editions.json?limit=5&offset=0': () =>
        json(fixture('work-editions-synthetic')),
    });
    const r = await service.tryGetWorkEditions('/works/OL45804W', 0, 5);
    expect(calls).toHaveLength(1);
    expect(r.ok && r.value.editions).toHaveLength(3);
  });
});
