// Contract checks against the real OpenLibrary API (`npm run test:live`, never in CI): the shapes
// and types the models and the service rely on, not equality with tests/fixtures/openlibrary.
// Well-known public books only; requests are sequential and few.
import { describe, expect, it } from 'vitest';
import { OLSearchType } from '../../src/core/constants/enums/enums';
import { OpenLibraryService } from '../../src/resources/open-library-service';

const svc = new OpenLibraryService({ timeoutMs: 30_000 });

const HOBBIT_WORK = '/works/OL27482W';
const HOBBIT_ISBN = '9780547928227';

describe('OpenLibrary live contracts', () => {
  it.each([
    [OLSearchType.general, 'the hobbit'],
    [OLSearchType.title, 'the hobbit'],
    [OLSearchType.author, 'tolkien'],
    [OLSearchType.isbn, HOBBIT_ISBN],
  ])('search type %i returns docs with the fields the app reads', async (searchType, query) => {
    const r = await svc.getResults({ query, offset: 0, limit: 5, searchType });
    expect(r.numFound).toBeGreaterThan(0);
    expect(r.numFoundExact === null || typeof r.numFoundExact === 'boolean').toBe(true);
    expect(r.docs.length).toBeGreaterThan(0);
    expect(r.docs.length).toBeLessThanOrEqual(5);
    for (const d of r.docs) {
      expect(d.key).toMatch(/^\/works\/OL\d+W$/);
      expect(typeof d.title).toBe('string');
      if (d.authorName !== null) expect(d.authorName.length).toBeGreaterThan(0);
      if (d.authorKey !== null) for (const k of d.authorKey) expect(k).toMatch(/^OL\d+A$/);
      if (d.editionKey !== null) for (const k of d.editionKey) expect(k).toMatch(/^OL\d+M$/);
      if (d.coverI !== null) expect(Number.isInteger(d.coverI)).toBe(true);
      if (d.firstPublishYear !== null) expect(Number.isInteger(d.firstPublishYear)).toBe(true);
      if (d.medianPages !== null) expect(Number.isInteger(d.medianPages)).toBe(true);
      if (d.isbn !== null) for (const i of d.isbn) expect(typeof i).toBe('string');
    }
  });

  it('paging: offset skips results', async () => {
    const p = { query: 'tolkien', limit: 3, searchType: OLSearchType.author };
    const first = await svc.getResults({ ...p, offset: 0 });
    const second = await svc.getResults({ ...p, offset: 3 });
    expect(first.docs).toHaveLength(3);
    expect(second.docs.length).toBeGreaterThan(0);
    expect(second.docs[0]?.key).not.toBe(first.docs[0]?.key);
  });

  it('search terms with & + % and accents are accepted', async () => {
    for (const query of ['war & peace', 'c++', '100%', 'brontë']) {
      const r = await svc.getResults({
        query,
        offset: 0,
        limit: 2,
        searchType: OLSearchType.general,
      });
      expect(Array.isArray(r.docs)).toBe(true);
    }
  });

  it('a # in the term cuts the request to `q=<before #>` (Dart parity); a too short rest is a 422', async () => {
    // `c# programming` is requested as `?q=c`: the API refuses queries under 3 characters and its
    // error body has no `docs`, so the call throws, as in Dart (the search screen then shows nothing).
    await expect(
      svc.getResults({
        query: 'c# programming',
        offset: 0,
        limit: 2,
        searchType: OLSearchType.general,
      }),
    ).rejects.toThrow(/docs/);
    const ok = await svc.getResults({
      query: 'hobbit# ignored',
      offset: 0,
      limit: 2,
      searchType: OLSearchType.general,
    });
    expect(ok.docs.length).toBeGreaterThan(0);
  });

  it('getWork (double-slash URL) returns a description string and author keys', async () => {
    const w = await svc.getWork(HOBBIT_WORK);
    expect(typeof w.description).toBe('string');
    expect(w.description?.length).toBeGreaterThan(20);
    expect(w.authorKeys?.length).toBeGreaterThan(0);
    for (const k of w.authorKeys ?? []) expect(k).toMatch(/^\/authors\/OL\d+A$/);
  });

  it('getEdition via /books/<OLID>.json returns the edition fields', async () => {
    const e = await svc.getEdition('OL7353617M');
    expect(e.key).toBe('/books/OL7353617M');
    expect(typeof e.title).toBe('string');
    expect(e.works?.[0]?.key).toMatch(/^\/works\/OL\d+W$/);
    expect(e.isbn13 === null || e.isbn13.every((i) => /^\d{13}$/.test(i))).toBe(true);
    expect(e.covers === null || e.covers.every((c) => c === null || Number.isInteger(c))).toBe(
      true,
    );
    expect(e.numberOfPages === null || Number.isInteger(e.numberOfPages)).toBe(true);
  });

  it('getEditionByISBN follows the redirect and returns an edition', async () => {
    const e = await svc.getEditionByISBN({ isbn: HOBBIT_ISBN });
    expect(e).not.toBeNull();
    expect(e?.key).toMatch(/^\/books\/OL\d+M$/);
    expect(e?.isbn13).toContain(HOBBIT_ISBN);
    expect(e?.works?.[0]?.key).toMatch(/^\/works\/OL\d+W$/);
  });

  it('getEditionByISBN returns null for an ISBN that does not exist', async () => {
    await expect(svc.getEditionByISBN({ isbn: '0000000000' })).resolves.toBeNull();
  });

  it('getAuthor returns name and key', async () => {
    const a = await svc.getAuthor({ key: '/authors/OL26320A' });
    expect(a?.key).toBe('/authors/OL26320A');
    expect(a?.name).toBe('J.R.R. Tolkien');
  });

  it('getAuthor returns null for an unknown key', async () => {
    await expect(svc.getAuthor({ key: '/authors/OL1A0000000000' })).resolves.toBeNull();
  });

  it('getCover returns a JPEG for a known ISBN and null for an unknown one', async () => {
    const cover = await svc.getCover(HOBBIT_ISBN);
    expect(cover).not.toBeNull();
    expect(cover!.length).toBeGreaterThanOrEqual(500);
    expect([cover![0], cover![1]]).toEqual([0xff, 0xd8]);
    await expect(svc.getCover('0000000000')).resolves.toBeNull();
  });
});
