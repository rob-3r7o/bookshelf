// Mirrors the styles of the whole app for right-to-left languages (Flutter does this by itself).
// `/* @noflip */` before a declaration keeps its side.
import createCache from '@emotion/cache';
import rtlPlugin from '@mui/stylis-plugin-rtl';
import { prefixer } from 'stylis';

/** Two caches with keys of their own: each keeps its styles when the language changes back. */
export const styleCaches = {
  ltr: createCache({ key: 'css' }),
  rtl: createCache({ key: 'rtl', stylisPlugins: [prefixer, rtlPlugin] }),
};
