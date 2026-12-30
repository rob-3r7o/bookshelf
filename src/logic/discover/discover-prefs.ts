// What the reader has chosen for Discover: stored on the device and part of backups. In the first
// script, because a backup can be made and the start page is needed before Discover is opened; so it
// checks only the shape of what it reads. No Dart counterpart.
import { createStore, type StoreApi } from 'zustand/vanilla';
import { isRecord, prefPersistence, type PrefOptions } from '../persist';
import type { HiddenBook } from './contract';

interface Stored {
  /** The app opens with Discover in place of the books. */
  startPage: boolean;
  /** Two letters; null for the browser's. It may be one that has no chart any more. */
  country: string | null;
  /** The latest is the last. */
  hidden: readonly HiddenBook[];
}

export interface DiscoverPrefsState extends Stored {
  setStartPage(startPage: boolean): void;
  setCountry(country: string): void;
  hide(book: HiddenBook): void;
  /** Shows the book again. */
  unhide(key: string): void;
}

/** So many are kept: the oldest go first. */
export const MAX_HIDDEN = 2000;

const isHidden = (value: unknown): value is HiddenBook =>
  isRecord(value) &&
  [value.key, value.title, value.author].every((text) => typeof text === 'string');

export function createDiscoverPrefs(opts?: PrefOptions): StoreApi<DiscoverPrefsState> {
  const persist = prefPersistence<Stored>(
    'Discover',
    {
      fromJson(json) {
        if (!isRecord(json) || !Array.isArray(json.hidden)) return null;
        const { country, hidden } = json;
        return {
          startPage: json.startPage === true,
          country:
            typeof country === 'string' && /^(?:[a-z]{2}|world)$/.test(country) ? country : null,
          hidden: hidden
            .filter(isHidden)
            .map(({ key, title, author }) => ({ key, title, author }))
            .slice(-MAX_HIDDEN),
        };
      },
      toJson: ({ startPage, country, hidden }) => ({ startPage, country, hidden }),
    },
    opts,
  );
  const store = createStore<DiscoverPrefsState>((set, get) => {
    const change = (changes: Partial<Stored>) => {
      set(changes);
      persist.save(get());
    };
    const others = (key: string) => get().hidden.filter((book) => book.key !== key);
    return {
      startPage: false,
      country: null,
      hidden: [],
      ...persist.load(),
      setStartPage: (startPage) => change({ startPage }),
      setCountry: (country) => change({ country }),
      hide: (book) => change({ hidden: [...others(book.key), book].slice(-MAX_HIDDEN) }),
      unhide: (key) => change({ hidden: others(key) }),
    };
  });
  persist.backUp(store.getState, (stored) => store.setState(stored));
  return store;
}
