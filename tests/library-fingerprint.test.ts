import { describe, expect, it } from 'vitest';
import { libraryFingerprint } from '../src/dev/library-fingerprint';

type Row = { id: number; title: string; has_cover: number };

function fixture(books: Row[], challenge: string, coverBytes: Record<number, number[]>) {
  const db = {
    select: (sql: string, bind?: unknown[]) => {
      if (sql.includes('web_covers')) {
        const id = Number(bind?.[0]);
        return Promise.resolve(coverBytes[id] ? [{ file: `${id}.jpg` }] : []);
      }
      return Promise.resolve(sql.includes('booksTable') ? books : [{ value: challenge }]);
    },
  };
  const covers = {
    readFile: (_generation: string, name: string) => {
      const bytes = coverBytes[Number.parseInt(name, 10)];
      return Promise.resolve(bytes ? new Uint8Array(bytes) : null);
    },
  };
  return libraryFingerprint(db as never, covers as never);
}

describe('libraryFingerprint', () => {
  it('is identical for identical libraries', async () => {
    const args: [Row[], string, Record<number, number[]>] = [
      [{ id: 1, title: 'One', has_cover: 1 }],
      'challenge',
      { 1: [9] },
    ];
    expect(await fixture(...args)).toBe(await fixture(...args));
  });

  it('changes when a book changes', async () => {
    const before = await fixture([{ id: 1, title: 'One', has_cover: 0 }], 'challenge', {});
    const after = await fixture([{ id: 1, title: 'Changed', has_cover: 0 }], 'challenge', {});
    expect(after).not.toBe(before);
  });

  it('changes when a challenge changes', async () => {
    const args: [Row[], string, Record<number, number[]>] = [
      [{ id: 1, title: 'One', has_cover: 0 }],
      'challenge one',
      {},
    ];
    expect(await fixture(args[0], 'challenge two', args[2])).not.toBe(await fixture(...args));
  });

  it('changes when a cover changes', async () => {
    const books = [{ id: 1, title: 'One', has_cover: 1 }];
    expect(await fixture(books, 'challenge', { 1: [2] })).not.toBe(
      await fixture(books, 'challenge', { 1: [3] }),
    );
  });
});
