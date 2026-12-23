// Applies the theme preferences to the whole app, outside the database gate, so its waiting and
// error screens are themed too. `<html>` gets the colour scheme, the page colour and the browser
// bar colour here; index.html's inline script has set a first version of them before the first paint.
import { CacheProvider } from '@emotion/react';
import { CssBaseline, ThemeProvider } from '@mui/material';
import { useColorScheme } from '@mui/material/styles';
import { useEffect, useLayoutEffect, useMemo, type ReactNode } from 'react';
import { useStore, type StoreApi } from 'zustand';
import { directionOf } from '../core/i18n/languages';
import { applyFont } from '../core/themes/font-status';
import type { ThemeState } from '../logic/bloc/theme-bloc/theme-bloc';
import { styleCaches } from './direction';
import { useLanguage } from './language-context';
import { applyToDocument, buildTheme } from './theme';
import { ThemeStoreContext, useThemePrefs } from './theme-context';

const DARK_QUERY = '(prefers-color-scheme: dark)';

function DocumentSync() {
  const themeMode = useThemePrefs((s) => s.themeMode);
  const primaryColor = useThemePrefs((s) => s.primaryColor);
  const amoledDark = useThemePrefs((s) => s.amoledDark);
  const { setMode } = useColorScheme();
  useLayoutEffect(() => setMode(themeMode), [setMode, themeMode]);
  useLayoutEffect(() => {
    const system = window.matchMedia?.(DARK_QUERY);
    const apply = () =>
      applyToDocument({ themeMode, primaryColor, amoledDark }, system?.matches ?? false);
    apply();
    system?.addEventListener('change', apply);
    return () => system?.removeEventListener('change', apply);
  }, [themeMode, primaryColor, amoledDark]);
  return null;
}

export function AppThemeProvider({
  store,
  children,
}: {
  store: StoreApi<ThemeState>;
  children: ReactNode;
}) {
  const primaryColor = useStore(store, (s) => s.primaryColor);
  const fontFamily = useStore(store, (s) => s.fontFamily);
  const amoledDark = useStore(store, (s) => s.amoledDark);
  const direction = directionOf(useLanguage((s) => s.active));
  // In the background: the app shows at once, in the system font until the chosen one arrives.
  // Back online, what is still missing is fetched.
  useEffect(() => {
    if (fontFamily === null) return;
    const load = () => void applyFont(fontFamily);
    load();
    window.addEventListener('online', load);
    return () => window.removeEventListener('online', load);
  }, [fontFamily]);
  const theme = useMemo(
    () => buildTheme({ primaryColor, fontFamily, amoledDark, direction }),
    [primaryColor, fontFamily, amoledDark, direction],
  );
  return (
    <CacheProvider value={styleCaches[direction]}>
      <ThemeStoreContext value={store}>
        {/* The mode is stored by our own store, not by MUI. */}
        <ThemeProvider
          theme={theme}
          defaultMode={store.getState().themeMode}
          storageManager={null}
          disableTransitionOnChange
        >
          <CssBaseline enableColorScheme />
          <DocumentSync />
          {children}
        </ThemeProvider>
      </ThemeStoreContext>
    </CacheProvider>
  );
}
