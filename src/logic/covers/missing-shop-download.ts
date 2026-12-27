// The `download` of "Download missing covers" with the shops behind Open Library, while the
// reader's switch allows it (plans/phase-11.md, decision 4). The loop of the run knows nothing of it.
import type { MissingCoversDeps } from '../download-missing-covers';
import { olFailure } from '../open-library/types';
import { firstShopCover, type ShopDeps } from './shop-covers';

export interface ShopSwitch {
  on(): boolean;
  /** Told whenever the switch may have changed; returns the unsubscribe function. */
  subscribe(listener: () => void): () => void;
}

export function withShops(
  openLibrary: MissingCoversDeps['download'],
  shops: ShopSwitch,
  deps: Omit<ShopDeps, 'signal' | 'allowed'> = {},
): MissingCoversDeps['download'] {
  return async (target, signal) => {
    const result = await openLibrary(target, signal);
    // Only after Open Library has said that it has no cover for the ISBN.
    if (result.kind !== 'not-found' || !('isbn' in target) || !target.isbn || !shops.on())
      return result;
    if (signal.aborted) return olFailure('aborted');

    // Stops the shop's request: the end of the run, or the switch turned off.
    const stop = new AbortController();
    const abort = () => stop.abort();
    signal.addEventListener('abort', abort, { once: true });
    const unsubscribe = shops.subscribe(() => {
      if (!shops.on()) abort();
    });
    try {
      const shop = await firstShopCover(target.isbn, {
        ...deps,
        signal: stop.signal,
        allowed: () => shops.on(),
      });
      if (signal.aborted) return olFailure('aborted');
      return shop.kind === 'found' && !stop.signal.aborted ? shop : { kind: 'not-found' };
    } finally {
      unsubscribe();
      signal.removeEventListener('abort', abort);
    }
  };
}
