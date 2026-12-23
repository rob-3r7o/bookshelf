// Port of lib/logic/bloc/theme_bloc/theme_bloc.dart, lib/logic/bloc/theme_bloc/theme_event.dart and
// lib/logic/bloc/theme_bloc/theme_state.dart (persisted as 'ThemeBloc', in Dart's JSON shape).
// Deviations (plans/phase-5a.md contract 2, decisions 2 and 6):
//  - defaults are Bookshelf's own colours and the system font: `null` for both, stored as null;
//  - Material You does not exist on the web: `use_material_you` is written false and ignored;
//  - a bad colour or font only resets that field; changing the dark style keeps the theme mode.
// The inline script in index.html reads the same JSON before the first paint; a test runs both.
import { createStore, type StoreApi } from 'zustand/vanilla';
import { appFont } from '../../../core/themes/fonts';
import { isRecord, prefPersistence, type BackedUpPref, type PrefOptions } from '../../persist';

export type ThemeMode = 'system' | 'light' | 'dark';

export interface ThemePrefs {
  themeMode: ThemeMode;
  /** 0xRRGGBB, or null for Bookshelf's own colours. */
  primaryColor: number | null;
  /** An `APP_FONTS` id, or null for the system font. */
  fontFamily: string | null;
  /** Black backgrounds in dark mode. */
  amoledDark: boolean;
}

export const defaultThemePrefs: Readonly<ThemePrefs> = Object.freeze({
  themeMode: 'system',
  primaryColor: null,
  fontFamily: null,
  amoledDark: false,
});

const MODES: readonly ThemeMode[] = ['system', 'light', 'dark']; // index = Dart's `theme_state`

export function themePrefsFromJson(json: unknown): ThemePrefs | null {
  if (!isRecord(json)) return null;
  const color = json.primary_color; // Dart: Color.value, 0xAARRGGBB
  const font = json.font_family;
  return {
    themeMode: json.theme_state === 1 ? 'light' : json.theme_state === 2 ? 'dark' : 'system',
    primaryColor:
      typeof color === 'number' && Number.isInteger(color) && color >= 0 && color <= 0xffffffff
        ? color % 0x1000000
        : null,
    fontFamily: typeof font === 'string' ? (appFont(font)?.id ?? null) : null,
    amoledDark: json.amoled_dark === true,
  };
}

export const themePrefsToJson = (p: ThemePrefs) => ({
  theme_state: MODES.indexOf(p.themeMode),
  primary_color: p.primaryColor === null ? null : 0xff000000 + p.primaryColor,
  font_family: p.fontFamily,
  use_material_you: false,
  amoled_dark: p.amoledDark,
});

export interface ThemeState extends ThemePrefs {
  /** `ChangeThemeEvent` / `ChangeAccentEvent`: only the given fields change. */
  change(change: Partial<ThemePrefs>): void;
}

export function createThemeBloc(opts?: PrefOptions): StoreApi<ThemeState> {
  const persist = prefPersistence<ThemePrefs>(
    'ThemeBloc',
    { fromJson: themePrefsFromJson, toJson: themePrefsToJson },
    opts,
  );
  return createStore<ThemeState>((set, get) => ({
    ...(persist.load() ?? defaultThemePrefs),
    change(change) {
      set(change);
      const { themeMode, primaryColor, fontFamily, amoledDark } = get();
      persist.save({ themeMode, primaryColor, fontFamily, amoledDark });
    },
  }));
}

/** The theme as part of a backup: its store is made before the library is open. */
export const themeForBackup = (store: StoreApi<ThemeState>): BackedUpPref => ({
  toJson: () => themePrefsToJson(store.getState()),
  replace(json) {
    const prefs = themePrefsFromJson(json);
    if (prefs) store.getState().change(prefs);
    return prefs !== null;
  },
});
