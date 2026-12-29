import type { BrowserContext, Page } from '@playwright/test';

/** Opens the app in this language, as after choosing it in Settings; a later choice stays. */
export const useLanguage = (page: Page | BrowserContext, tag: string) =>
  page.addInitScript((locale) => {
    try {
      const key = 'bookshelf:pref:v1:Locale';
      if (localStorage.getItem(key) === null) {
        localStorage.setItem(key, JSON.stringify({ locale }));
      }
    } catch {
      // Pages without storage, e.g. about:blank.
    }
  }, tag);
