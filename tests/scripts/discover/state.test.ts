import { describe, expect, it } from 'vitest';
import { RequestFailed } from '../../../scripts/discover/http';
import { isDue, learn, noState, readState, stateText } from '../../../scripts/discover/state';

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
    state.editions.de.set(11, { title: 'Nachtflut', subtitle: 'Roman' });
    state.writers.set('OL1A', { name: 'Ann Lee', languages: ['en'], known: 12 });
    expect(readState(stateText(state))).toEqual(state);
  });

  it('is empty when the file is missing, damaged or of another kind', () => {
    for (const text of [null, '', '{"format":1', '[]', '{"format":2}', '{"format":1}'])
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

  it('goes on after a question without an answer, but not when there are many', async () => {
    const keys = Array.from({ length: 10 }, (_, at) => at * 6 + 1);
    const known = new Map<number, string | null>();
    const settings = { today: DAY, size: 1 };
    const open = await learn(known, keys, settings, ([key]) =>
      key === 7 ? Promise.reject(failed()) : Promise.resolve(new Map([[key!, 'x']])),
    );
    expect(known.size).toBe(9);
    expect(known.has(7)).toBe(false);
    expect(open).toBe(1);
    await expect(learn(new Map(), keys, settings, () => Promise.reject(failed()))).rejects.toThrow(
      'no answer',
    );
    await expect(
      learn(new Map(), [1], settings, () => Promise.reject(new TypeError('a mistake'))),
    ).rejects.toThrow('a mistake');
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
