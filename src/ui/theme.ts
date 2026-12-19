// Baseline theme: Material 3 colours for the seed #6750A4 (the baseline M3 purple), light and dark
// following the system setting. No settings UI yet; Phase 5 replaces the fixed tonal palettes
// with a generator driven by the user's seed colour and theme choice.
import { createTheme } from '@mui/material/styles';

export const SEED_COLOR = '#6750A4';

export const appTheme = createTheme({
  cssVariables: { colorSchemeSelector: 'media' },
  colorSchemes: {
    light: {
      palette: {
        primary: { main: SEED_COLOR, contrastText: '#FFFFFF' },
        secondary: { main: '#625B71', contrastText: '#FFFFFF' },
        error: { main: '#B3261E' },
        background: { default: '#FEF7FF', paper: '#F7F2FA' },
        text: { primary: '#1D1B20', secondary: '#49454F' },
        divider: '#CAC4D0',
      },
    },
    dark: {
      palette: {
        primary: { main: '#D0BCFF', contrastText: '#381E72' },
        secondary: { main: '#CCC2DC', contrastText: '#332D41' },
        error: { main: '#F2B8B5' },
        background: { default: '#141218', paper: '#211F26' },
        text: { primary: '#E6E0E9', secondary: '#CAC4D0' },
        divider: '#49454F',
      },
    },
  },
  shape: { borderRadius: 12 },
  typography: {
    fontFamily: 'Roboto, system-ui, -apple-system, "Segoe UI", sans-serif',
  },
  components: {
    MuiAppBar: { defaultProps: { color: 'inherit', elevation: 0 } },
    MuiButton: { styleOverrides: { root: { textTransform: 'none' } } },
  },
});
