import { describe, expect, it } from 'vitest';
import { fetchDescription } from '../../../src/logic/open-library/fetch-description';
import { fetchEditions } from '../../../src/logic/open-library/fetch-editions';
import { loadWorkContext, workContextFrom } from '../../../src/logic/open-library/work-context';
import { OLWorkResult } from '../../../src/model/ol-work-result';
import { fixture, hangingService, json, routedService } from './helpers';

const B = 'https://openlibrary.org';

describe('fetchEditions', () => {
  const url = (offset: number, limit = 5) =>
    `${B}/works/OL45804W/editions.json?limit=${limit}&offset=${offset}`;

  it('maps a page and gives the next offset from size', async () => {
    const { service } = routedService({ [url(0)]: () => json(fixture('work-editions-synthetic')) });
    const r = await fetchEditions('OL45804W', 0, 5, { service });
    expect(r).toMatchObject({ kind: 'page', size: 12, received: 5, skipped: 2, nextOffset: 5 });
    expect(r.kind === 'page' && r.editions.map((e) => e.key)).toEqual([
      '/books/OL9000001M',
      '/books/OL9000002M',
      '/books/OL9000003M',
    ]);
  });

  it('the last page and empty pages have no next offset', async () => {
    const last = JSON.stringify({
      size: 7,
      entries: [{ key: '/books/OL1M' }, { key: '/books/OL2M' }],
    });
    const empty = JSON.stringify({ size: 7, entries: [] });
    const { service } = routedService({ [url(5)]: () => json(last), [url(7)]: () => json(empty) });
    expect(await fetchEditions('/works/OL45804W', 5, 5, { service })).toMatchObject({
      nextOffset: null,
      received: 2,
    });
    expect(await fetchEditions('OL45804W', 7, 5, { service })).toMatchObject({
      nextOffset: null,
      received: 0,
    });
  });

  it('without size, a full page means more', async () => {
    const full = JSON.stringify({ entries: [{}, {}] });
    const { service } = routedService({
      [url(0, 2)]: () => json(full),
      [url(2, 2)]: () => json('{"entries":[{}]}'),
    });
    expect(await fetchEditions('OL45804W', 0, 2, { service })).toMatchObject({
      size: null,
      nextOffset: 2,
    });
    expect(await fetchEditions('OL45804W', 2, 2, { service })).toMatchObject({ nextOffset: null });
  });

  it('not-found for 404 and for a malformed work; errors keep their reason', async () => {
    const { service, fetchMock } = routedService({});
    expect(await fetchEditions('OL45804W', 0, 5, { service })).toEqual({ kind: 'not-found' });
    expect(await fetchEditions('../x', 0, 5, { service })).toEqual({ kind: 'not-found' });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const busy = routedService({ [url(0)]: () => json('{}', 429) });
    expect(await fetchEditions('OL45804W', 0, 5, { service: busy.service })).toEqual({
      kind: 'error',
      reason: 'throttled',
      offline: false,
    });
    const slow = hangingService(20);
    expect(await fetchEditions('OL45804W', 0, 5, { service: slow.service })).toMatchObject({
      reason: 'timeout',
    });
    const controller = new AbortController();
    controller.abort();
    expect(
      await fetchEditions('OL45804W', 0, 5, { service, signal: controller.signal }),
    ).toMatchObject({ reason: 'aborted' });
  });
});

describe('fetchDescription', () => {
  const W = `${B}/works/OL27482W.json`;

  it('reads a {type, value} description and accepts a key', async () => {
    const { service } = routedService({ [W]: () => json(fixture('work-hobbit')) });
    const r = await fetchDescription('/works/OL27482W', { service });
    expect(r.kind === 'found' && r.description.startsWith('The Hobbit is a tale')).toBe(true);
  });

  it('none for a missing or blank description; cut at the form limit', async () => {
    const { service } = routedService({ [W]: () => json('{"title":"x"}') });
    expect(await fetchDescription('OL27482W', { service })).toEqual({ kind: 'none' });
    const blank = routedService({ [W]: () => json('{"description":"  \\n "}') });
    expect(await fetchDescription('OL27482W', { service: blank.service })).toEqual({
      kind: 'none',
    });
    const long = routedService({
      [W]: () => json(JSON.stringify({ description: 'x'.repeat(60000) })),
    });
    const r = await fetchDescription('OL27482W', { service: long.service });
    expect(r.kind === 'found' && r.description.length).toBe(50000);
  });

  it('failures: not-found, malformed id, throttled, bad data, abort', async () => {
    expect(await fetchDescription('OL27482W', { service: routedService({}).service })).toEqual({
      kind: 'not-found',
    });
    expect(await fetchDescription('nope', { service: routedService({}).service })).toEqual({
      kind: 'not-found',
    });
    expect(
      await fetchDescription('OL27482W', {
        service: routedService({ [W]: () => json('{}', 429) }).service,
      }),
    ).toMatchObject({ reason: 'throttled' });
    expect(
      await fetchDescription('OL27482W', {
        service: routedService({ [W]: () => json('{"description":5}') }).service,
      }),
    ).toMatchObject({ reason: 'bad-data' });
    const hang = hangingService();
    const controller = new AbortController();
    const pending = fetchDescription('OL27482W', {
      service: hang.service,
      signal: controller.signal,
    });
    controller.abort();
    expect(await pending).toMatchObject({ kind: 'error', reason: 'aborted' });
  });
});

describe('work context (decision 4)', () => {
  it('workContextFrom: title, joined authors and the first 4-digit run of first_publish_date', () => {
    const work = OLWorkResult.fromJSON({
      title: ' The Hobbit ',
      first_publish_date: 'January 1938',
    });
    expect(workContextFrom(work, ['A', 'B'])).toEqual({
      title: 'The Hobbit',
      author: 'A, B',
      year: 1938,
    });
    expect(workContextFrom(OLWorkResult.fromJSON({}), [])).toEqual({
      title: '',
      author: '',
      year: null,
    });
    expect(workContextFrom(OLWorkResult.fromJSON({ first_publish_date: '1850s' }), []).year).toBe(
      1850,
    );
    expect(
      workContextFrom(OLWorkResult.fromJSON({ first_publish_date: 'unknown' }), []).year,
    ).toBeNull();
  });

  it('loadWorkContext fetches the work, then author names at once', async () => {
    const { service, calls } = routedService({
      [`${B}/works/OL27482W.json`]: () => json(fixture('work-hobbit')),
      [`${B}/authors/OL26320A.json`]: () => json(fixture('author-tolkien')),
    });
    expect(await loadWorkContext('OL27482W', { service })).toEqual({
      kind: 'found',
      context: { title: 'The Hobbit', author: 'J.R.R. Tolkien', year: 1938 },
    });
    expect(calls).toHaveLength(2);
  });

  it('a failing author leaves the author empty; a failing work is an error; bad ids are not-found', async () => {
    const a = routedService({
      [`${B}/works/OL27482W.json`]: () => json(fixture('work-hobbit')),
      [`${B}/authors/OL26320A.json`]: () => json('x', 500),
    });
    expect(await loadWorkContext('OL27482W', { service: a.service })).toMatchObject({
      kind: 'found',
      context: { author: '', title: 'The Hobbit' },
    });
    const b = routedService({ [`${B}/works/OL27482W.json`]: () => json('x', 503) });
    expect(await loadWorkContext('OL27482W', { service: b.service })).toEqual({
      kind: 'error',
      reason: 'server',
      offline: false,
    });
    expect(await loadWorkContext('OL27482W', { service: routedService({}).service })).toEqual({
      kind: 'not-found',
    });
    expect(await loadWorkContext('x', { service: routedService({}).service })).toEqual({
      kind: 'not-found',
    });
  });
});
