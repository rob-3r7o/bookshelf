// The width of a text depends on the font, and which one stands for the system's differs from one
// machine to the next. The fonts that the app itself offers are the same everywhere.
import type { Page } from '@playwright/test';

/** One of the wide ones, about like the system's font on GitHub's machines. */
export const WIDE_FONT = 'Montserrat';

/** Starts the app with a font chosen in Settings; null: the system's. */
export const useFont = (page: Page, font: string | null) =>
  page.addInitScript((font_family) => {
    try {
      localStorage.setItem('bookshelf:pref:v1:ThemeBloc', JSON.stringify({ font_family }));
    } catch {
      // Pages without storage, e.g. about:blank.
    }
  }, font);

/** Its files come after the page. */
export const fontIsThere = (page: Page, font: string | null) =>
  page.waitForFunction(
    (name) =>
      name === null ||
      [...document.fonts].some((f) => f.family.includes(name) && f.status === 'loaded'),
    font,
  );
