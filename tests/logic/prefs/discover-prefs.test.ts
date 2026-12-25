import { describe, expect, it, vi } from 'vitest';
import { createDiscoverPrefs, MAX_HIDDEN } from '../../../src/logic/discover/discover-prefs';
import { prefKey, SettingsBackup, type PrefStorage } from '../../../src/logic/persist';

function memory(stored?: unknown): PrefStorage & { read(): unknown } {
  let value = stored === undefined ? null : JSON.stringify(stored);
  return {
    getItem: () => value,
    setItem: (_, next) => void (value = next),
    read: () => (value === null ? null : JSON.parse(value)) as unknown,
  };
}
const book = (n: number) => ({ key: `OL${n}W`, title: `Book ${n}`, author: `Author ${n}` });

describe('what the reader chose for Discover', () => {
  it('starts empty and is kept', () => {
    const storage = memory();
    const prefs = createDiscoverPrefs({ storage });
    expect(prefs.getState()).toMatchObject({ startPage: false, country: null, hidden: [] });
    prefs.getState().setStartPage(true);
    prefs.getState().setCountry('it');
    prefs.getState().hide(book(1));
    expect(storage.read()).toEqual({ startPage: true, country: 'it', hidden: [book(1)] });
    expect(createDiscoverPrefs({ storage }).getState()).toMatchObject({
      startPage: true,
      country: 'it',
      hidden: [book(1)],
    });
    expect(prefKey('Discover')).toBe('bookshelf:pref:v1:Discover');
  });

  it('hides a book once, the latest last, and shows it again', () => {
    const prefs = createDiscoverPrefs({ storage: memory() });
    const { hide, unhide } = prefs.getState();
    for (const n of [1, 2, 1]) hide(book(n));
    expect(prefs.getState().hidden).toEqual([book(2), book(1)]);
    unhide('OL2W');
    unhide('OL3W');
    expect(prefs.getState().hidden).toEqual([book(1)]);
  });

  it('forgets the oldest hidden books when there are too many', () => {
    const hidden = Array.from({ length: MAX_HIDDEN }, (_, n) => book(n));
    const prefs = createDiscoverPrefs({ storage: memory({ hidden }) });
    prefs.getState().hide(book(MAX_HIDDEN));
    expect(prefs.getState().hidden).toHaveLength(MAX_HIDDEN);
    expect(prefs.getState().hidden[0]).toEqual(book(1));
  });

  it('leaves out what is not valid', () => {
    const warn = vi.fn();
    const open = (stored: unknown) => createDiscoverPrefs({ storage: memory(stored), warn });
    const some = open({
      startPage: 'yes',
      country: 'Italy',
      hidden: [{ ...book(1), note: 'x' }, { key: 'OL2W' }, null],
    });
    expect(some.getState()).toMatchObject({ startPage: false, country: null, hidden: [book(1)] });
    expect(warn).not.toHaveBeenCalled();
    expect(open({ hidden: 'none' }).getState().hidden).toEqual([]);
    expect(warn).toHaveBeenCalledOnce();
  });

  it('goes into backups and comes back', () => {
    const from = new SettingsBackup();
    createDiscoverPrefs({ storage: memory(), backup: from }).getState().hide(book(1));
    const to = new SettingsBackup();
    const storage = memory();
    const other = createDiscoverPrefs({ storage, backup: to });
    expect(to.replace(from.toJson())).toBe(1);
    expect(other.getState().hidden).toEqual([book(1)]);
    expect(storage.read()).toEqual({ startPage: false, country: null, hidden: [book(1)] });
  });
});
