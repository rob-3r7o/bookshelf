// What the reader has chosen for the cover search: stored on the device, not in backups.
import type { StoreApi } from 'zustand/vanilla';
import type { PrefOptions } from '../persist';
import type { CoverSearchPrefs, WebEngine } from './types';

export interface CoverSearchPrefsState extends CoverSearchPrefs {
  setNoticeSeen(noticeSeen: boolean): void;
  setEngine(engine: WebEngine): void;
  setShopsForMissing(on: boolean): void;
}

export function createCoverSearchPrefs(opts?: PrefOptions): StoreApi<CoverSearchPrefsState> {
  throw new Error(`not built yet: ${String(opts?.storage)}`);
}
