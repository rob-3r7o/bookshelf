// Phase 10, contract 9: what a suggested book is about, from Open Library and Apple (both doubles).
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  describeSuggestion,
  formDescription,
} from '../../../src/logic/discover/describe-suggestion';
import { hangingService, json, routedService, type Handler } from '../open-library/helpers';

const WORK = 'https://openlibrary.org/works/OL1W.json';
const lookup = (country: string, id = '9004') =>
  `https://itunes.apple.com/lookup?id=${id}&country=${country}`;

const work = (description?: string) => () =>
  json(
    JSON.stringify({
      key: '/works/OL1W',
      title: 'The Salt Crown',
      ...(description && { description }),
    }),
  );
/** As Apple answers: JSON with the type of a script, and a line break around it. */
const apple =
  (...descriptions: string[]): Handler =>
  () =>
    new Response(
      `\n\n\n{"resultCount":${descriptions.length},"results":${JSON.stringify(
        descriptions.map((description) => ({ kind: 'ebook', description })),
      )}}\n\n\n`,
      { headers: { 'content-type': 'text/javascript; charset=utf-8' } },
    );

const BOTH = { work: 'OL1W', chart: { id: '9004' } };
const OL_TEXT =
  'A crown of salt.\r\n\r\n---\r\n\r\nAlso contained in:\r\n\r\n- [X](https://example.org)';
const APPLE_TEXT = 'La corona<br /><br /><b>di sale</b>';

afterEach(() => vi.unstubAllGlobals());

describe('describeSuggestion', () => {
  it("takes Open Library's description of the work, as plain text", async () => {
    const { service, calls } = routedService({ [WORK]: work(OL_TEXT) });
    const result = await describeSuggestion({ work: 'OL1W', chart: null }, 'it', {
      service,
      language: 'it',
    });
    expect(result).toEqual({ kind: 'found', text: 'A crown of salt.', from: 'openlibrary' });
    expect(calls).toEqual([WORK]);
  });

  it.each([
    ['it', 'it'],
    ['it', 'it-CH'],
    ['ch', 'fr'],
    ['es', 'ca'],
    ['us', 'en'],
    ['br', 'pt'],
  ] as const)("in %s with %s, Apple's comes first", async (country, language) => {
    const { service, calls } = routedService({ [lookup(country)]: apple(APPLE_TEXT) });
    const result = await describeSuggestion(BOTH, country, { service, language });
    expect(result).toEqual({ kind: 'found', text: 'La corona\n\ndi sale', from: 'apple' });
    expect(calls).toEqual([lookup(country)]);
  });

  it('otherwise Open Library comes first, and Apple fills in when it has nothing', async () => {
    const found = routedService({ [WORK]: work('English words.'), [lookup('it')]: apple('x') });
    expect(
      await describeSuggestion(BOTH, 'it', { service: found.service, language: 'en' }),
    ).toMatchObject({ kind: 'found', from: 'openlibrary' });
    expect(found.calls).toEqual([WORK]);

    for (const answer of [work(), work('  '), () => json('{}', 404), work('---')]) {
      const { service, calls } = routedService({ [WORK]: answer, [lookup('it')]: apple('Sì.') });
      expect(await describeSuggestion(BOTH, 'it', { service, language: 'en' })).toEqual({
        kind: 'found',
        text: 'Sì.',
        from: 'apple',
      });
      expect(calls).toEqual([WORK, lookup('it')]);
    }
  });

  it('asks Apple alone for a book that only the chart knows', async () => {
    const chart = { work: null, chart: { id: '9004' } };
    const { service, calls } = routedService({ [lookup('de')]: apple('Ein <i>Buch</i>.') });
    expect(await describeSuggestion(chart, 'de', { service, language: 'en' })).toEqual({
      kind: 'found',
      text: 'Ein Buch.',
      from: 'apple',
    });
    expect(calls).toEqual([lookup('de')]);
  });

  it('has none when the store does not know the book or has no words', async () => {
    const chart = { work: null, chart: { id: '9004' } };
    for (const answer of [apple(), apple(''), apple('<br />')]) {
      const { service } = routedService({ [lookup('it')]: answer });
      expect(await describeSuggestion(chart, 'it', { service })).toEqual({ kind: 'none' });
    }
    expect(await describeSuggestion({ work: null, chart: null }, 'it')).toEqual({ kind: 'none' });
    const odd = routedService({});
    expect(
      await describeSuggestion({ work: null, chart: { id: '1&country=xx' } }, 'it', {
        service: odd.service,
      }),
    ).toEqual({ kind: 'none' });
    expect(odd.calls).toEqual([]);
  });

  it('uses the other source when one fails, and tells the failure when neither has a text', async () => {
    const olFails = routedService({ [WORK]: () => json('', 500), [lookup('it')]: apple('Sì.') });
    expect(
      await describeSuggestion(BOTH, 'it', { service: olFails.service, language: 'en' }),
    ).toMatchObject({ kind: 'found', from: 'apple' });

    const appleFails = routedService({ [WORK]: work(), [lookup('it')]: () => json('', 403) });
    expect(
      await describeSuggestion(BOTH, 'it', { service: appleFails.service, language: 'it' }),
    ).toEqual({ kind: 'error', reason: 'throttled', offline: false });
  });

  it.each<[string, Handler, string]>([
    ['text that is no JSON', () => new Response('<html></html>'), 'bad-data'],
    ['another shape', () => json('{"results":{}}'), 'bad-data'],
    ['a server error', () => json('', 503), 'server'],
    ['offline', () => Promise.reject(new TypeError('Failed to fetch')), 'network'],
  ])('reports %s', async (_, answer, reason) => {
    const { service } = routedService({ [lookup('it')]: answer });
    expect(
      await describeSuggestion({ work: null, chart: { id: '9004' } }, 'it', { service }),
    ).toEqual({ kind: 'error', reason, offline: reason === 'network' });
  });

  it('stops at a timeout and at an abort, without asking the next source', async () => {
    const slow = hangingService(20);
    expect(
      await describeSuggestion({ work: null, chart: { id: '9004' } }, 'it', {
        service: slow.service,
      }),
    ).toMatchObject({ kind: 'error', reason: 'timeout' });

    const gone = new AbortController();
    gone.abort();
    const none = hangingService();
    expect(
      await describeSuggestion(BOTH, 'it', { service: none.service, signal: gone.signal }),
    ).toMatchObject({ kind: 'error', reason: 'aborted' });
    expect(none.fetchMock).not.toHaveBeenCalled();

    const mid = new AbortController();
    const hanging = hangingService();
    const asked = describeSuggestion(BOTH, 'it', {
      service: hanging.service,
      signal: mid.signal,
      language: 'en',
    });
    mid.abort();
    expect(await asked).toMatchObject({ kind: 'error', reason: 'aborted' });
    expect(hanging.fetchMock).toHaveBeenCalledTimes(1);
  });

  it("knows the app's language from the page", async () => {
    vi.stubGlobal('document', { documentElement: { lang: 'it' } });
    const { service, calls } = routedService({ [WORK]: work('E'), [lookup('it')]: apple('I') });
    expect(await describeSuggestion(BOTH, 'it', { service })).toMatchObject({ from: 'apple' });
    expect(calls).toEqual([lookup('it')]);
  });
});

describe('formDescription', () => {
  it('is the same text in the shape of the form downloads', async () => {
    const { service, calls } = routedService({ [lookup('fr')]: apple('Le <b>livre</b>.') });
    expect(
      await formDescription(
        { work: null, apple: '9004', country: 'fr' },
        { service, language: 'fr' },
      ),
    ).toEqual({ kind: 'found', description: 'Le livre.' });
    expect(calls).toEqual([lookup('fr')]);
  });

  it("takes the browser's country when none, or one without a chart, is stored", async () => {
    vi.stubGlobal('navigator', { languages: ['de-AT', 'de'] });
    for (const country of [null, 'zz']) {
      const { service, calls } = routedService({ [lookup('at')]: apple('Buch.') });
      await formDescription({ work: null, apple: '9004', country }, { service });
      expect(calls).toEqual([lookup('at')]);
    }
  });

  it('passes on that there is none, or that it failed', async () => {
    const none = routedService({ [WORK]: work() });
    expect(
      await formDescription(
        { work: 'OL1W', apple: null, country: 'it' },
        { service: none.service },
      ),
    ).toEqual({ kind: 'none' });
    const failed = routedService({ [WORK]: () => json('', 500) });
    expect(
      await formDescription(
        { work: 'OL1W', apple: null, country: 'it' },
        { service: failed.service },
      ),
    ).toMatchObject({ kind: 'error', reason: 'server' });
  });
});
