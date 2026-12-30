// The app theme from the user's preferences. Port of lib/core/themes/app_theme.dart (corner radius
// and selection colour, both Material 3's here) and the ThemeData part of lib/main.dart. Without an
// accent colour these are the Material 3 baseline colours for the seed #6750A4. The scheme is chosen
// by `<html data-color-scheme>`, which index.html sets before the first paint and
// app-theme-provider.tsx keeps up to date.
import { createTheme } from '@mui/material/styles';
import { appFont } from '../core/themes/fonts';
import { schemesFromAccent, type SchemeColors } from '../core/themes/tonal-palette';
import type { ThemePrefs } from '../logic/bloc/theme-bloc/theme-bloc';

export const SEED_COLOR = '#6750A4';
export const COLOR_SCHEME_ATTRIBUTE = 'data-color-scheme';
const SYSTEM_FONT = 'Roboto, system-ui, -apple-system, "Segoe UI", sans-serif';

const DEFAULT_SCHEMES: { light: SchemeColors; dark: SchemeColors } = {
  light: {
    primary: SEED_COLOR,
    onPrimary: '#FFFFFF',
    secondary: '#625B71',
    onSecondary: '#FFFFFF',
    secondaryContainer: '#E8DEF8',
    page: '#FEF7FF',
    paper: '#F7F2FA',
    text: '#1D1B20',
    textSecondary: '#49454F',
    divider: '#CAC4D0',
  },
  dark: {
    primary: '#D0BCFF',
    onPrimary: '#381E72',
    secondary: '#CCC2DC',
    onSecondary: '#332D41',
    secondaryContainer: '#4A4458',
    page: '#141218',
    paper: '#211F26',
    text: '#E6E0E9',
    textSecondary: '#CAC4D0',
    divider: '#49454F',
  },
};

export type ThemeLook = Pick<ThemePrefs, 'primaryColor' | 'fontFamily' | 'amoledDark'> & {
  direction?: 'ltr' | 'rtl';
};

export function schemeColors({
  primaryColor,
  amoledDark,
}: Pick<ThemeLook, 'primaryColor' | 'amoledDark'>) {
  const { light, dark } = primaryColor === null ? DEFAULT_SCHEMES : schemesFromAccent(primaryColor);
  // AMOLED: black page, app bars (they use the page colour) and navigation. Cards, menus and
  // dialogs keep the dark paper colour, so they stay visible on the black page.
  return { light, dark: amoledDark ? { ...dark, page: '#000000' } : dark };
}

const palette = (c: SchemeColors, error: string) => ({
  primary: { main: c.primary, contrastText: c.onPrimary },
  secondary: { main: c.secondary, light: c.secondaryContainer, contrastText: c.onSecondary },
  error: { main: error },
  background: { default: c.page, paper: c.paper },
  text: { primary: c.text, secondary: c.textSecondary },
  divider: c.divider,
});

/**
 * High contrast mode (Windows) removes every background: what only a background showed (what is
 * selected, where a dialog or a button ends) gets another sign.
 */
const SELECTED = [
  '[aria-current="page"]',
  '[role="tab"][aria-selected="true"]',
  '[role="radio"][aria-checked="true"]',
  '.MuiButton-root[aria-pressed="true"]',
  '.MuiToggleButton-root[aria-pressed="true"]',
  '.MuiChip-root[aria-pressed="true"]',
  'label:has(> input[type="radio"]:checked)',
];
const FORCED_COLORS = {
  [SELECTED.join()]: {
    forcedColorAdjust: 'none',
    backgroundColor: 'Highlight !important',
    color: 'HighlightText !important',
  },
  [SELECTED.map((s) => `${s} *`).join()]: { color: 'HighlightText !important' },
  '.MuiButton-contained, .MuiFab-root, .MuiChip-filled, .MuiFilledInput-root, .MuiDialog-paper, .MuiPopover-paper, .MuiAutocomplete-paper, .MuiSnackbarContent-root':
    { border: '1px solid !important' },
  // A favourite is a full heart, any other book's an outline.
  '.MuiIconButton-root[aria-pressed="false"] svg': {
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 2,
  },
  '.MuiLinearProgress-root': { forcedColorAdjust: 'none', outline: '1px solid CanvasText' },
} as const;

export function buildTheme(look: ThemeLook) {
  const { light, dark } = schemeColors(look);
  const font = appFont(look.fontFamily);
  const navigation = look.amoledDark
    ? {
        [`[${COLOR_SCHEME_ATTRIBUTE}="dark"] &`]: {
          backgroundColor: '#000',
          backgroundImage: 'none',
        },
      }
    : {};
  return createTheme({
    direction: look.direction ?? 'ltr',
    cssVariables: { colorSchemeSelector: COLOR_SCHEME_ATTRIBUTE },
    colorSchemes: {
      light: { palette: palette(light, '#B3261E') },
      dark: { palette: palette(dark, '#F2B8B5') },
    },
    shape: { borderRadius: 12 },
    typography: { fontFamily: font ? `"${font.css}", ${SYSTEM_FONT}` : SYSTEM_FONT },
    components: {
      // Titles, notes and tags read in their own direction, whichever the app's is. Codes and
      // numbers are fields with dir="ltr": those stay left to right, next to the field's label.
      MuiCssBaseline: {
        styleOverrides: {
          'input:not([dir]), textarea:not([dir])': { unicodeBidi: 'plaintext' },
          // A title takes the focus after a change of page; it cannot be used, so it has no ring.
          'h1:focus': { outline: 'none' },
          'html[dir="rtl"] input[dir="ltr"]': { textAlign: 'end' },
          '@media (forced-colors: active)': FORCED_COLORS,
        },
      },
      MuiChip: { styleOverrides: { label: { unicodeBidi: 'plaintext' } } },
      MuiAutocomplete: {
        styleOverrides: {
          root: { '& .MuiFilledInput-root': { paddingTop: 'calc(1px + 1.125rem)' } },
          option: { unicodeBidi: 'plaintext' },
        },
      },
      // The room for the label above the text: MUI's 25px (19px with suggestions), but growing with
      // the browser's font size as the label does.
      MuiFilledInput: {
        styleOverrides: {
          root: ({ ownerState: o }) =>
            o.multiline && !o.hiddenLabel ? { paddingTop: 'calc(7px + 1.125rem)' } : {},
          input: ({ ownerState: o }) =>
            o.multiline || o.hiddenLabel ? {} : { paddingTop: 'calc(7px + 1.125rem)' },
        },
      },
      // The arrow grows with the text, so its room does too (MUI: 32px).
      MuiSelect: { styleOverrides: { select: { '&&&&': { paddingRight: 'calc(8px + 1.5rem)' } } } },
      MuiAppBar: { defaultProps: { color: 'inherit', elevation: 0 } },
      MuiButton: { styleOverrides: { root: { textTransform: 'none' } } },
      // MUI's own grey is too light to read on the paper colour. Two words side by side fit on a
      // small phone in large text too, with little room beside them and without capitals.
      MuiToggleButton: {
        styleOverrides: {
          root: {
            color: 'var(--mui-palette-text-secondary)',
            paddingInline: 4,
            textTransform: 'none',
          },
        },
      },
      // Long words or large text: the buttons that do not fit go onto a line of their own.
      MuiDialogActions: { styleOverrides: { root: { flexWrap: 'wrap', rowGap: 8 } } },
      // Beside a switch, a checkbox or a radio button: a word that is longer than its line is broken.
      MuiFormControlLabel: { styleOverrides: { label: { overflowWrap: 'anywhere' } } },
      MuiBottomNavigation: { styleOverrides: { root: navigation } },
      // Only the navigation rail and drawer are permanent; sheets and side panels keep their colour.
      MuiDrawer: {
        styleOverrides: {
          paper: ({ ownerState }) => (ownerState.variant === 'permanent' ? navigation : {}),
        },
      },
    },
  });
}

/** Everything outside MUI that depends on the theme. */
export function applyToDocument(
  prefs: Omit<ThemePrefs, 'fontFamily'>,
  systemDark: boolean,
  doc: Document = document,
): void {
  const scheme = prefs.themeMode === 'system' ? (systemDark ? 'dark' : 'light') : prefs.themeMode;
  const { page } = schemeColors(prefs)[scheme];
  const root = doc.documentElement;
  root.setAttribute(COLOR_SCHEME_ATTRIBUTE, scheme);
  root.style.colorScheme = scheme;
  root.style.backgroundColor = page;
  doc.querySelector('meta[name="theme-color"]')?.setAttribute('content', page);
}
