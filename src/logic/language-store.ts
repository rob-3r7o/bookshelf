// The app's language, in place of easy_localization's `context.setLocale` / `resetLocale`
// (plans/phase-5b.md contracts 1, 4 and 5). `active` changes only when the texts are there, so a
// language that cannot be loaded leaves the app as it was.
import { createStore, type StoreApi } from 'zustand/vanilla';
import { setDateLanguage } from '../core/i18n/dates';
import { setTexts, type Texts } from '../core/i18n/en';
import { ENGLISH, isLanguage, loadTexts, matchLanguage } from '../core/i18n/languages';
import { isRecord, prefPersistence, type PrefOptions } from './persist';

export interface LanguageState {
  /** The language chosen in Settings; null follows the browser. */
  choice: string | null;
  /** The language on the screen. */
  active: string;
  /** Loads the stored (or the browser's) language. Called once, before the first render. */
  start(): Promise<void>;
  /** False when the language could not be loaded: nothing has changed then. */
  choose(choice: string | null): Promise<boolean>;
}

export interface LanguageOptions extends PrefOptions {
  /** The browser's languages, in order of preference. */
  browserLanguages?: () => readonly string[];
  load?: (tag: string) => Promise<Texts>;
}

const browser = (): readonly string[] =>
  typeof navigator === 'undefined' ? [] : (navigator.languages ?? [navigator.language]);

export function createLanguageStore(opts: LanguageOptions = {}): StoreApi<LanguageState> {
  const { browserLanguages = browser, load = loadTexts, ...prefOptions } = opts;
  const persist = prefPersistence<string | null>(
    'Locale',
    {
      // A language that is no longer offered: back to the browser's.
      fromJson: (json) => (isRecord(json) && isLanguage(json.locale) ? json.locale : null),
      toJson: (locale) => ({ locale }),
    },
    prefOptions,
  );
  let request = 0;

  return createStore<LanguageState>((set, get) => {
    const apply = async (choice: string | null, store: boolean): Promise<boolean> => {
      const mine = ++request;
      const tag = choice ?? matchLanguage(browserLanguages());
      let texts: Texts;
      try {
        texts = await load(tag);
      } catch (e) {
        console.warn(`Language ${tag} could not be loaded`, e);
        return false;
      }
      if (mine !== request) return true; // a later choice has taken over
      setTexts(tag, texts);
      setDateLanguage(tag);
      if (typeof document !== 'undefined') document.documentElement.lang = tag;
      if (store) persist.save(choice);
      set({ choice, active: tag });
      return true;
    };

    return {
      choice: persist.load(),
      active: ENGLISH,
      start: async () => void (await apply(get().choice, false)),
      choose: (choice) => apply(choice, true),
    };
  });
}
