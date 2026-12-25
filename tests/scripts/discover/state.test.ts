import { describe, expect, it } from 'vitest';
import { RequestFailed } from '../../../scripts/discover/http';
import {
  isCatalogueDue,
  isDue,
  learn,
  noState,
  readState,
  refreshes,
  stateText,
} from '../../../scripts/discover/state';

const DAY = '2026-12-25';
const failed = () => new RequestFailed('no answer', 503);

describe('what the builder remembers', () => {
  it('comes back as it was', () => {
    const state = noState();
    state.works.set(1, 11).set(2, 0);
    state.facts.set(11, {
      labels: { en: 'Night Tide', it: 'Marea notturna' },
      year: 2001,
      series: { name: 'Tides', number: 1 },
    });
    state.facts.set(12, null);
    state.waiting.set('11 it', { title: 'yea', since: DAY });
    state.ratedFacts.set(77, {
      labels: { en: 'Low Tide' },
      articles: {},
      year: null,
      series: null,
    });
    state.editions.de.set(11, { title: 'Nachtflut', subtitle: 'Roman', cover: 5 });
    state.covers.set(7, { title: 'La marée', languages: ['fre'] }).set(8, null);
    state.made = DAY;
    state.open = 3;
    state.writers.set('OL1A', { name: 'Ann Lee', languages: ['en'], known: 12 });
    expect(readState(stateText(state))).toEqual(state);
  });

  it('forgets the covers of which the first version knew nothing', () => {
    const state = noState();
    state.covers.set(7, { title: 'La marée', languages: ['fre'] }).set(8, null);
    state.facts.set(12, null);
    const read = readState(stateText(state).replace('"format":2', '"format":1'));
    expect([...read.covers.keys()]).toEqual([7]);
    expect(read.facts).toEqual(state.facts);
    // Only once: from then on it is what Open Library said.
    expect([...readState(stateText(state)).covers.keys()]).toEqual([7, 8]);
  });

  it('is empty when the file is missing, damaged or of another kind', () => {
    for (const text of [null, '', '{"format":1', '[]', '{"format":3}', '{"format":1}'])
      expect(readState(text)).toEqual(noState());
  });

  it('is asked again every sixth month, a sixth of it at a time', () => {
    const months = ['01', '02', '03', '04', '05', '06', '07'].map((month) => `2027-${month}-03`);
    for (const id of [45883, 45884, 'OL26320A']) {
      const due = months.map((day) => isDue(id, day));
      expect(due.slice(0, 6).filter(Boolean)).toHaveLength(1);
      expect(due[6]).toBe(due[0]);
    }
  });

  it('asks only for what is new, in parts, and notes what has no answer', async () => {
    const known = new Map<number, string | null>([[1, 'one']]);
    const asked: number[][] = [];
    const open = await learn(known, [1, 2, 3, 3, 4], { today: '2026-01-01', size: 2 }, (keys) => {
      asked.push(keys);
      return Promise.resolve(
        new Map(keys.filter((key) => key !== 3).map((key) => [key, `${key}`])),
      );
    });
    expect(asked.flat().filter((key) => key !== 1)).toEqual([2, 3, 4]);
    expect(open).toBe(0);
    expect(known.get(2)).toBe('2');
    expect(known.get(3)).toBeNull();
  });

  it('goes on after questions without an answer, however many there are', async () => {
    const keys = Array.from({ length: 10 }, (_, at) => at * 6 + 1);
    const known = new Map<number, string | null>();
    const settings = { today: DAY, size: 1 };
    const open = await learn(known, keys, settings, ([key]) =>
      key === 7 ? Promise.reject(failed()) : Promise.resolve(new Map([[key!, 'x']])),
    );
    expect(known.size).toBe(9);
    expect(known.has(7)).toBe(false);
    expect(open).toBe(1);
    const none = new Map<number, string | null>([[1, 'old']]);
    expect(await learn(none, keys, settings, () => Promise.reject(failed()))).toBe(9);
    expect([...none]).toEqual([[1, 'old']]);
    await expect(
      learn(new Map(), [1], settings, () => Promise.reject(new TypeError('a mistake'))),
    ).rejects.toThrow('a mistake');
  });

  it('asks again in smaller parts what is too much for one question', async () => {
    const keys = Array.from({ length: 16 }, (_, at) => at + 100);
    const known = new Map<number, string | null>();
    const sizes: number[] = [];
    const open = await learn(known, keys, { today: DAY, refresh: false, size: 8 }, (part) => {
      sizes.push(part.length);
      return part.includes(100)
        ? Promise.reject(failed())
        : Promise.resolve(new Map(part.map((key) => [key, 'x'])));
    });
    expect(sizes).toEqual([8, 8, 4, 4, 2, 2]);
    expect(open).toBe(2);
    expect(keys.filter((key) => !known.has(key))).toEqual([100, 101]);
  });

  it('does not forget what it knew when a source has nothing at all to say', async () => {
    const known = new Map<number, string | null>([
      [12, 'old'],
      [18, 'old'],
      [24, null],
    ]);
    const settings = { today: DAY, size: 4 };
    expect(await learn(known, [12, 18, 24], settings, () => Promise.resolve(new Map()))).toBe(2);
    expect([...known.values()]).toEqual(['old', 'old', null]);
    // One of them may be gone.
    expect(
      await learn(known, [12, 18], settings, () => Promise.resolve(new Map([[12, 'x']]))),
    ).toBe(0);
    expect([...known.values()]).toEqual(['x', null, null]);
  });

  it('makes a catalogue once a month, and goes on the next day when much is missing', () => {
    const state = noState();
    expect(isCatalogueDue(null, state, DAY)).toBe(true);
    expect(isCatalogueDue('2026-12-01', state, DAY)).toBe(false);
    expect(isCatalogueDue('2026-11-30', state, DAY)).toBe(true);
    state.open = 5000;
    expect(isCatalogueDue('2026-12-19', state, DAY)).toBe(false);
    expect(isCatalogueDue('2026-12-18', state, DAY)).toBe(true);
    // What is due this month was asked for with the first catalogue of the month.
    expect(refreshes(state, DAY)).toBe(true);
    state.made = '2026-12-24';
    expect(refreshes(state, DAY)).toBe(false);
  });

  it('puts off what there is no time for, first of all what is known already', async () => {
    const known = new Map<number, string | null>([[12, 'old']]);
    let left = 2;
    const settings = { today: '2026-12-25', size: 1, hasTime: () => left-- > 0 };
    // Number 12 is known, but due this month.
    expect(isDue(12, settings.today)).toBe(true);
    const open = await learn(known, [12, 1, 2], settings, ([key]) =>
      Promise.resolve(new Map([[key!, 'new']])),
    );
    expect(open).toBe(1);
    expect([...known]).toEqual([
      [12, 'old'],
      [1, 'new'],
      [2, 'new'],
    ]);
  });
});
