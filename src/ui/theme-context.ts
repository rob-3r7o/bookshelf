// The theme preference store, available everywhere (also outside the database gate).
import { createContext, useContext } from 'react';
import { useStore, type StoreApi } from 'zustand';
import type { ThemeState } from '../logic/bloc/theme-bloc/theme-bloc';

export const ThemeStoreContext = createContext<StoreApi<ThemeState> | null>(null);

export function useThemeStore(): StoreApi<ThemeState> {
  const store = useContext(ThemeStoreContext);
  if (!store) throw new Error('useThemeStore() outside <AppThemeProvider>');
  return store;
}

export const useThemePrefs = <T>(selector: (state: ThemeState) => T): T =>
  useStore(useThemeStore(), selector);
