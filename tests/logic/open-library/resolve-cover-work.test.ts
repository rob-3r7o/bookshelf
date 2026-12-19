// P3-15: which work the "covers from other editions" picker lists, from the draft's olid / ISBN.
import { describe, expect, it } from 'vitest';
import {
  coverWorkLead,
  hasCoverWorkLead,
  resolveCoverWork,
} from '../../../src/logic/open-library/resolve-cover-work';
import { fixture, hangingService, json, routedService } from './helpers';

const B = 'https://openlibrary.org';
const ISBN13 = '9780547928227';
const edition = () => json(fixture('isbn-9780547928227')); // an edition of OL27482W

describe('coverWorkLead / hasCoverWorkLead', () => {
  it('reads a work, an edition or a plausible ISBN; anything else is no lead', () => {
    expect(coverWorkLead({ olid: 'OL27482W', isbn: null })).toEqual({
      work: 'OL27482W',
      edition: null,
      isbn: null,
    });
    expect(coverWorkLead({ olid: ' OL33891995M ', isbn: '978-0-547-92822-7' })).toEqual({
      work: null,
      edition: 'OL33891995M',
      isbn: ISBN13,
    });
    expect(hasCoverWorkLead({ olid: 'nonsense', isbn: '12345' })).toBe(false);
    expect(hasCoverWorkLead({ olid: null, isbn: '' })).toBe(false);
    expect(hasCoverWorkLead({ olid: 'OL1A', isbn: null })).toBe(false); // an author id
    expect(hasCoverWorkLead({ olid: null, isbn: '054792822x' })).toBe(true);
  });
});

describe('resolveCoverWork', () => {
  it('a work olid is the work, without a request', async () => {
    const { service, calls } = routedService({});
    expect(await resolveCoverWork({ olid: 'OL27482W', isbn: ISBN13 }, { service })).toEqual({
      kind: 'found',
      work: 'OL27482W',
    });
    expect(calls).toEqual([]);
  });

  it('an edition olid → the work of that edition', async () => {
    const { service, calls } = routedService({ [`${B}/books/OL33891995M.json`]: edition });
    expect(await resolveCoverWork({ olid: 'OL33891995M', isbn: null }, { service })).toEqual({
      kind: 'found',
      work: 'OL27482W',
    });
    expect(calls).toEqual([`${B}/books/OL33891995M.json`]);
  });

  it('an ISBN → its edition → the work', async () => {
    const { service, calls } = routedService({ [`${B}/isbn/${ISBN13}.json`]: edition });
    expect(await resolveCoverWork({ olid: null, isbn: '978-0-547-92822-7' }, { service })).toEqual({
      kind: 'found',
      work: 'OL27482W',
    });
    expect(calls).toEqual([`${B}/isbn/${ISBN13}.json`]);
  });

  it('an edition olid Open Library does not know falls back to the ISBN', async () => {
    const { service, calls } = routedService({ [`${B}/isbn/${ISBN13}.json`]: edition });
    expect(await resolveCoverWork({ olid: 'OL1M', isbn: ISBN13 }, { service })).toEqual({
      kind: 'found',
      work: 'OL27482W',
    });
    expect(calls).toEqual([`${B}/books/OL1M.json`, `${B}/isbn/${ISBN13}.json`]);
  });

  it('nothing usable is "no-id"; unknown ids are "not-found"', async () => {
    const { service, calls } = routedService({});
    expect(await resolveCoverWork({ olid: 'x', isbn: '123' }, { service })).toEqual({
      kind: 'no-id',
    });
    expect(calls).toEqual([]);
    expect(await resolveCoverWork({ olid: 'OL1M', isbn: null }, { service })).toEqual({
      kind: 'not-found',
    });
    expect(await resolveCoverWork({ olid: null, isbn: ISBN13 }, { service })).toEqual({
      kind: 'not-found',
    });
  });

  it('a failed request is a failure, not a fall back (offline, busy)', async () => {
    const { service } = routedService({
      [`${B}/books/OL1M.json`]: () => json('{}', 429),
      [`${B}/isbn/${ISBN13}.json`]: () => json('{}', 500),
    });
    expect(await resolveCoverWork({ olid: 'OL1M', isbn: ISBN13 }, { service })).toMatchObject({
      kind: 'error',
      reason: 'throttled',
    });
    expect(await resolveCoverWork({ olid: null, isbn: ISBN13 }, { service })).toMatchObject({
      kind: 'error',
    });
  });

  it('an aborted lookup reports aborted', async () => {
    const { service } = hangingService();
    const controller = new AbortController();
    const pending = resolveCoverWork(
      { olid: null, isbn: ISBN13 },
      { service, signal: controller.signal },
    );
    controller.abort();
    expect(await pending).toMatchObject({ kind: 'error', reason: 'aborted' });
  });
});
