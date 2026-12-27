// What the reader has chosen for the cover search: stored on the device and not in backups, so
// that an agreement is never carried to another one (plans/phase-11.md, decision 5).
import { createStore, type StoreApi } from 'zustand/vanilla';
import { isRecord, prefPersistence, type PrefOptions } from '../persist';
import { WEB_ENGINES, type CoverSearchPrefs, type WebEngine } from './types';

export interface CoverSearchPrefsState extends CoverSearchPrefs {
  setNoticeSeen(noticeSeen: boolean): void;
  setEngine(engine: WebEngine): void;
  setShopsForMissing(on: boolean): void;
}

const isEngine = (value: unknown): value is WebEngine =>
  (WEB_ENGINES as readonly unknown[]).includes(value);

export function createCoverSearchPrefs(opts?: PrefOptions): StoreApi<CoverSearchPrefsState> {
  const persist = prefPersistence<CoverSearchPrefs>(
    'CoverSearch',
    {
      fromJson(json) {
        if (!isRecord(json)) return null;
        return {
          noticeSeen: json.noticeSeen === true,
          engine: isEngine(json.engine) ? json.engine : WEB_ENGINES[0],
          shopsForMissing: json.shopsForMissing === true,
        };
      },
      toJson: ({ noticeSeen, engine, shopsForMissing }) => ({
        noticeSeen,
        engine,
        shopsForMissing,
      }),
    },
    opts,
  );
  return createStore<CoverSearchPrefsState>((set, get) => {
    const change = (changes: Partial<CoverSearchPrefs>) => {
      set(changes);
      persist.save(get());
    };
    return {
      noticeSeen: false,
      engine: WEB_ENGINES[0],
      shopsForMissing: false,
      ...persist.load(),
      setNoticeSeen: (noticeSeen) => change({ noticeSeen }),
      setEngine: (engine) => change({ engine }),
      setShopsForMissing: (shopsForMissing) => change({ shopsForMissing }),
    };
  });
}
