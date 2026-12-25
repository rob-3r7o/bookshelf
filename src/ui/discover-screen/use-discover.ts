// The store behind the pages of Discover (src/logic/discover/discover-store.ts), as they use it.
// No Dart counterpart.
import { createContext, useContext, useEffect } from 'react';
import { useStore, type StoreApi } from 'zustand';
import type { DiscoverState } from '../../logic/discover/contract';
import { discoverStoreOf } from '../../logic/discover/discover-store';
import { useAppLibrary, useAppStores } from '../app-shell/app-stores';
import { useLanguageStore } from '../language-context';

/** Tests of the pages put a store of their own here. */
export const DiscoverStoreContext = createContext<StoreApi<DiscoverState> | null>(null);

export function useDiscoverStore(): StoreApi<DiscoverState> {
  const given = useContext(DiscoverStoreContext);
  const app = useAppStores();
  const lib = useAppLibrary();
  const language = useLanguageStore();
  return given ?? discoverStoreOf(app, lib, language);
}

export const useDiscover = <T>(selector: (state: DiscoverState) => T): T =>
  useStore(useDiscoverStore(), selector);

/** For every page: the engine works while it is open, and what failed is tried again online. */
export function useKeepDiscover(): void {
  const store = useDiscoverStore();
  useEffect(() => store.getState().start(), [store]);
  useEffect(() => {
    const online = () => {
      const state = store.getState();
      if (state.catalogue === 'failed' || state.charts === 'failed') state.retry();
    };
    window.addEventListener('online', online);
    return () => window.removeEventListener('online', online);
  }, [store]);
}
