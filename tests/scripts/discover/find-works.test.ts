import { describe, expect, it } from 'vitest';
import { findWorks } from '../../../scripts/discover/find-works';
import type { Polite } from '../../../scripts/discover/http';
import { indexWorks } from '../../../scripts/discover/match';
import { pairsText, ratedWorks, readPairs } from '../../../scripts/discover/rated-works';
import { noState } from '../../../scripts/discover/state';
import { WITNESS } from '../../../scripts/discover/witness';
import { rated } from './works';

/** Open Library with a few works; `asked` has the kinds of questions. */
function library(works: Readonly<Record<number, [title: string, author: string]>>) {
  const asked: string[] = [];
  const known = { ...works, [WITNESS.work]: ['1984', 'George Orwell'] as const };
  const docs = Object.entries(known).map(([id, [title, author]]) => ({
    key: `/works/OL${id}W`,
    title,
    author_key: ['OL1A'],
    author_name: [author],
    language: ['eng'],
    readinglog_count: 50,
    edition_count: 9,
  }));
  const client: Polite = {
    json: (address) => {
      const q = new URL(address).searchParams.get('q')!;
      asked.push(/^(key|isbn)/.exec(q)?.[1] ?? 'title');
      return Promise.resolve({
        docs: docs.filter(({ key, title }) => q.includes(key) || q.includes(`"${title}"`)),
      });
    },
    text: () => Promise.reject(new Error('not asked for')),
    bytes: () => Promise.reject(new Error('not asked for')),
  };
  return { client, asked };
}

describe('the works of the rated books that are known already', () => {
  const find = async (
    works: Parameters<typeof library>[0],
    book: ReturnType<typeof rated>,
    pairs: [number, number][],
    learned: [number, number][] = [],
  ) => {
    const { client, asked } = library(works);
    const state = noState();
    for (const [id, work] of learned) state.works.set(id, work);
    const { works: found } = await findWorks(client, [book], indexWorks([]), state, {
      today: '2026-12-25',
      refresh: false,
      pairs: new Map(pairs),
    });
    return { asked, work: found.get(book.id)?.id, learned: state.works.get(book.id) };
  };
  const tide = rated(1, 'Night Tide', 'Ann Lee');

  it('are taken from the pairs without a search, and learned', async () => {
    const works = { 11: ['Marea', 'Ann Lee'], 12: ['Night Tide', 'Ann Lee'] } as const;
    expect(await find({ 11: [...works[11]], 12: [...works[12]] }, tide, [[1, 11]])).toEqual({
      asked: ['key'],
      work: 11,
      learned: 11,
    });
  });

  it('are looked for when the work of the pair is gone', async () => {
    const { asked, work } = await find({ 12: ['Night Tide', 'Ann Lee'] }, tide, [[1, 11]]);
    expect(asked).toContain('title');
    expect(work).toBe(12);
  });

  it('are those that the state has, if it has one', async () => {
    const works: Parameters<typeof library>[0] = {
      11: ['Marea', 'Ann Lee'],
      12: ['Night Tide', 'Ann Lee'],
    };
    expect((await find(works, tide, [[1, 11]], [[1, 12]])).work).toBe(12);
    // Looked for in vain by an earlier run.
    expect((await find(works, tide, [[1, 11]], [[1, 0]])).work).toBe(11);
  });

  it('are set by hand before all else', async () => {
    const maus = rated(490, 'Maus I', 'Art Spiegelman');
    const works: Parameters<typeof library>[0] = {
      11: ['Maus I', 'Art Spiegelman'],
      2056818: ['Maus', 'Art Spiegelman'],
    };
    expect((await find(works, maus, [[490, 11]], [[490, 11]])).work).toBe(2056818);
  });
});

describe('the file of the pairs', () => {
  it('has a line for each book that was found, in order', () => {
    const text = pairsText(
      new Map([
        [20, 5],
        [3, 7],
        [4, 0],
      ]),
    );
    expect(text).toBe('book,work\n3,7\n20,5\n');
    expect([...readPairs(text)]).toEqual([
      [3, 7],
      [20, 5],
    ]);
    expect(() => readPairs('book,work\n3;7\n')).toThrow('no pair');
    expect(() => readPairs('3,7\n')).toThrow('first line');
  });

  it('knows nearly all of the ratings', () => {
    const pairs = ratedWorks();
    expect(pairs.size).toBeGreaterThan(9_500);
    expect(Math.max(...pairs.keys())).toBeLessThanOrEqual(10_000);
    expect(pairsText(pairs)).toBe(pairsText(new Map([...pairs].reverse())));
  });
});
