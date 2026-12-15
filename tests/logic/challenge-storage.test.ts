import { beforeEach, describe, expect, it } from 'vitest';
import {
  CHALLENGES_STORAGE_KEY,
  ChallengeStorage,
  parseChallenges,
  type KeyValueStorage,
} from '../../src/logic/bloc/challenge-bloc/challenge-storage';

class MapStorage implements KeyValueStorage {
  readonly map = new Map<string, string>();
  getItem(k: string) {
    return this.map.get(k) ?? null;
  }
  setItem(k: string, v: string) {
    this.map.set(k, v);
  }
  removeItem(k: string) {
    this.map.delete(k);
  }
}

describe('ChallengeStorage', () => {
  let mem: MapStorage;
  let store: ChallengeStorage;
  beforeEach(() => {
    mem = new MapStorage();
    store = new ChallengeStorage(mem);
  });

  it('is empty when nothing is stored', () => {
    expect(store.load()).toBeNull();
    expect(store.list()).toEqual([]);
  });

  it('writes the exact Openreads string format', () => {
    store.change(2025, 20, null);
    store.change(2026, 30, 9000);
    expect(mem.getItem(CHALLENGES_STORAGE_KEY)).toBe(
      '{"year":2025,"books":20,"pages":null}|||||{"year":2026,"books":30,"pages":9000}',
    );
  });

  it('replaces a year and moves it to the end, like ChangeChallengeEvent', () => {
    store.change(2025, 20, null);
    store.change(2026, 30, 9000);
    store.change(2025, 25, 6000);
    expect(store.list().map((c) => c.toJSON())).toEqual([
      { year: 2026, books: 30, pages: 9000 },
      { year: 2025, books: 25, pages: 6000 },
    ]);
  });

  it('restores and clears raw strings verbatim', () => {
    const raw = '{"year":2024,"books":null,"pages":3000}';
    store.save(raw);
    expect(store.load()).toBe(raw);
    store.save(null);
    expect(mem.map.size).toBe(0);
  });

  it('rejects malformed strings', () => {
    expect(() => parseChallenges('{"year":2024}|||||not json')).toThrow();
    expect(() => parseChallenges('[1]')).toThrow();
  });
});
