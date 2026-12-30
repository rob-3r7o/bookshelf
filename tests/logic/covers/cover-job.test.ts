// A chosen cover goes through the form's cover job (plans/phase-11.md, decision 4): the newest
// choice wins, a late one never lands.
import { describe, expect, it } from 'vitest';
import { BookStatus } from '../../../src/core/constants/enums/book-status';
import { coverJobFor } from '../../../src/logic/covers/cover-job';
import type { CoverHit, TextHit } from '../../../src/logic/covers/types';
import { createEditBookDraft } from '../../../src/logic/cubit/edit-book-cubit';
import { Book } from '../../../src/model/book';
import { DartDateTime } from '../../../src/model/dart-date-time';
import { OpenLibraryService } from '../../../src/resources/open-library-service';
import {
  bytesOf,
  decode,
  deferred,
  fakeFetch,
  picture,
  settle,
  status,
  until,
  type Answer,
} from './helpers';

const hit = (id: number): TextHit => ({
  kind: 'text',
  key: `openlibrary:${id}`,
  source: 'openlibrary',
  title: 'Dune',
  author: '',
  target: { coverId: id },
  thumb: '',
});
const address = (id: number) => `https://covers.openlibrary.org/b/id/${id}-L.jpg`;
const signal = () => new AbortController().signal;

function deps(routes: Record<string, () => Answer | Promise<Answer>>) {
  const net = fakeFetch(routes);
  return { ...net, service: new OpenLibraryService({ fetch: net.fetch }), decode };
}

describe('coverJobFor', () => {
  it('a shop hit asks nothing again', async () => {
    const net = deps({});
    const cover = { bytes: bytesOf(1), contentType: 'image/jpeg', width: 400, height: 600 };
    const shop: CoverHit = { kind: 'shop', key: 'amazon:x', source: 'amazon', cover };
    expect(await coverJobFor(shop, net)(signal())).toEqual({ kind: 'found', cover });
    expect(net.urls()).toEqual([]);
  });

  it('a text hit is downloaded and checked', async () => {
    const net = deps({
      [address(1)]: () => picture(1),
      [address(2)]: () => picture(1, 90, 130),
      [address(3)]: () => status(500),
      [address(4)]: () => 'offline',
    });
    expect(await coverJobFor(hit(1), net)(signal())).toMatchObject({
      kind: 'found',
      cover: { width: 400 },
    });
    expect(await coverJobFor(hit(2), net)(signal())).toEqual({ kind: 'not-found' });
    expect(await coverJobFor(hit(3), net)(signal())).toEqual({
      kind: 'failed',
      offline: false,
      reason: 'server',
    });
    expect(await coverJobFor(hit(4), net)(signal())).toMatchObject({ offline: true });
    expect(await coverJobFor(hit(5), net)(signal())).toEqual({ kind: 'not-found' });
  });

  const at = DartDateTime.parse('2026-12-18T10:00:00.000');
  const draft = (prefill?: Promise<Answer>) =>
    createEditBookDraft(
      {
        kind: 'new',
        ...(prefill ? { pending: { coverId: 9 } } : {}),
        book: new Book({
          title: 'Dune',
          author: 'F',
          status: BookStatus.read,
          readings: [],
          dateAdded: at,
          dateModified: at,
        }),
      },
      {
        prepareDownloaded: (c) => Promise.resolve({ bytes: c.bytes, blurHash: 'x' }),
        // The form's own download for a book from Open Library.
        downloader: {
          downloadCover: async () => {
            await prefill;
            return {
              kind: 'found',
              bytes: bytesOf(9),
              contentType: 'image/jpeg',
              width: 400,
              height: 600,
            };
          },
          fetchWorkDetails: () => new Promise(() => {}),
        },
      },
    );

  it('A then B chosen, A answering last: B stays', async () => {
    const a = deferred<Answer>();
    const net = deps({ [address(1)]: () => a.promise, [address(2)]: () => picture(2) });
    const form = draft();
    const first = form.getState().runCoverJob(coverJobFor(hit(1), net), { userAction: true });
    await until(() => expect(net.asked).toHaveLength(1));
    const second = form.getState().runCoverJob(coverJobFor(hit(2), net), { userAction: true });
    expect(await second).toEqual({ kind: 'applied' });
    a.resolve(picture(1));
    expect(await first).toEqual({ kind: 'superseded' });
    expect(form.getState().coverBytes![2]).toBe(2);
    // A's request was given up.
    expect(net.asked[0]!.signal.aborted).toBe(true);
  });

  it("the prefill's cover arriving after a choice does not replace it", async () => {
    const prefill = deferred<Answer>();
    const net = deps({ [address(2)]: () => picture(2) });
    const form = draft(prefill.promise);
    form.getState().start();
    await form.getState().runCoverJob(coverJobFor(hit(2), net), { userAction: true });
    prefill.resolve(picture(9));
    await settle();
    expect(form.getState().coverBytes![2]).toBe(2);
  });

  it('Save while the chosen cover is on its way asks what to do', async () => {
    const answer = deferred<Answer>();
    const net = deps({ [address(1)]: () => answer.promise });
    const form = draft();
    const job = form.getState().runCoverJob(coverJobFor(hit(1), net), { userAction: true });
    const repo = {} as never;
    expect(await form.getState().save(repo, () => 0)).toEqual({ kind: 'cover-downloading' });
    answer.resolve(picture(1));
    expect(await job).toEqual({ kind: 'applied' });
  });
});
