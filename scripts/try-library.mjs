// The rules of the Durable Object `Library` in Cloudflare's runtime, as scripts/try-server.mjs asks
// for them: what the requests of the site cannot show, which is errors in the middle and what the
// free plan counts.
/* global Response, URL */
import { DurableObject } from 'cloudflare:workers';
import { LibraryCore } from '../sync-worker/library-core.ts';

const uuid = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const cover = (n, size) => ({
  uuid: uuid(n),
  rev: 0,
  digest: 'd'.repeat(43),
  size,
  bytes: new Uint8Array(size).fill(n),
});

export class TryLibrary extends DurableObject {
  read = 0;
  written = 0;
  /** After so many statements the next one fails. */
  left = Infinity;
  days = 0;
  core = new LibraryCore(
    (query, ...values) => {
      if (this.left-- <= 0) throw new Error('out of order');
      const cursor = this.ctx.storage.sql.exec(query, ...values);
      const rows = cursor.toArray();
      this.read += cursor.rowsRead;
      this.written += cursor.rowsWritten;
      return rows;
    },
    () => Date.UTC(2026, 11, 30) + this.days * 86_400_000,
  );

  whole(work) {
    return this.ctx.storage.transactionSync(work);
  }

  /** What `work` answers, and what it cost. */
  count(work) {
    this.read = this.written = 0;
    const answer = this.whole(work);
    return { answer, read: this.read, written: this.written };
  }

  /** `count` covers of `size` bytes, over as many days as it takes. */
  fill(count, size) {
    const each = Math.min(40, Math.floor(3_000_000 / size));
    const { device } = this.core.join();
    let listRev = 0;
    for (let n = 0; n < count; n += each) {
      if (n > 0 && n % 480 === 0) this.days++;
      const covers = Array.from({ length: Math.min(each, count - n) }, (_, i) =>
        cover(n + i, size),
      );
      const answer = this.whole(() => this.core.takeCovers({ device, epoch: 1, listRev }, covers));
      if (!answer.covers?.every(({ result }) => result === 'taken'))
        throw new Error(JSON.stringify(answer).slice(0, 300));
      listRev = answer.coversRev;
    }
    return device;
  }

  /** Everything there is, to compare. */
  all() {
    const rows = (query) => this.ctx.storage.sql.exec(query).toArray();
    return JSON.stringify([
      rows('SELECT uuid, rev, size, hex(bytes) AS bytes FROM covers'),
      rows('SELECT * FROM covers_state'),
      rows('SELECT * FROM facts'),
    ]);
  }

  /** Lets `work` fail at each of its statements in turn; gives how often all was as before. */
  failEverywhere(work) {
    const before = this.all();
    for (let same = 0; ; same++) {
      this.left = same;
      try {
        // Undone in the end, so that the next one finds the same.
        this.whole(() => {
          work();
          this.left = -1;
          throw new Error('done');
        });
      } catch (error) {
        const isDone = error.message === 'done';
        this.left = Infinity;
        if (this.all() !== before) return { same, after: this.all().slice(0, 300) };
        if (isDone) return { same };
      }
    }
  }

  errors() {
    const device = this.fill(3, 5000);
    return {
      clear: this.failEverywhere(() => this.core.clearCovers(device, 1, 'operation-1')),
      close: this.failEverywhere(() => this.core.close()),
    };
  }

  costs() {
    const device = this.fill(2000, 25_000);
    const size = () => this.ctx.storage.sql.databaseSize;
    const full = size();
    this.days++;
    const { answer, ...list } = this.count(() => this.core.covers(1));
    const clear = this.count(() => this.core.clearCovers(device, 1, 'operation-1'));
    return { full, room: answer.room, listed: answer.covers.length, list, clear, empty: size() };
  }
}

export default {
  async fetch(request, env) {
    const what = new URL(request.url).pathname.slice(1);
    if (what !== 'errors' && what !== 'costs') return new Response('up');
    return Response.json(await env.TRY.getByName(what)[what]());
  },
};
