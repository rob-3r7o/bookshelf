// The language store, available everywhere (also outside the database gate).
import { createContext, useContext } from 'react';
import { useStore, type StoreApi } from 'zustand';
import { createLanguageStore, type LanguageState } from '../logic/language-store';

/** Without a provider (tests of single screens): English, kept in memory. */
export const LanguageStoreContext = createContext<StoreApi<LanguageState>>(
  createLanguageStore({
    storage: null,
    warn: () => undefined,
    browserLanguages: () => [],
  }),
);

export const useLanguageStore = () => useContext(LanguageStoreContext);
export const useLanguage = <T>(selector: (state: LanguageState) => T): T =>
  useStore(useLanguageStore(), selector);
