// The app's language, in place of easy_localization's `context.setLocale` / `resetLocale`
// (plans/phase-5b.md contracts 1, 4 and 5). `active` changes only when the texts are there, so a
// language that cannot be loaded leaves the app as it was.
import { createStore, type StoreApi } from 'zustand/vanilla';
import { setDateLanguage } from '../core/i18n/dates';
import { setTexts, type Texts } from '../core/i18n/en';
import { directionOf, ENGLISH, isLanguage, loadTexts, matchLanguage } from '../core/i18n/languages';
import { isRecord, prefPersistence, type PrefOptions } from './persist';

/** `replaced`: a later choice, or `cancel`, came first; nothing to say or do about this one. */
export type LanguageResult = 'done' | 'failed' | 'replaced';

export interface LanguageState {
  /** The language chosen in Settings; null follows the browser. */
  choice: string | null;
  /** The language on the screen. */
  active: string;
  /** The app opened in English because its language did not load. */
  startFailed: boolean;
  /**
   * Loads the stored (or the browser's) language. Called once, before the first render, which it
   * holds back for a few seconds at most.
   */
  start(): Promise<void>;
  /** Unless it is `done`, nothing has changed. */
  choose(choice: string | null): Promise<LanguageResult>;
  /** Forgets a choice still loading: a late language must not draw another screen again. */
  cancel(): void;
}

export interface LanguageOptions extends PrefOptions {
  /** The browser's languages, in order of preference. */
  browserLanguages?: () => readonly string[];
  load?: (tag: string) => Promise<Texts>;
  /** How long the first render waits for a language. */
  startMs?: number;
}

const browser = (): readonly string[] =>
  typeof navigator === 'undefined' ? [] : (navigator.languages ?? [navigator.language]);

export function createLanguageStore(opts: LanguageOptions = {}): StoreApi<LanguageState> {
  const { browserLanguages = browser, load = loadTexts, startMs = 4000, ...prefOptions } = opts;
  const persist = prefPersistence<{ locale: string | null }>(
    'Locale',
    {
      // A language that is no longer offered: back to the browser's.
      fromJson: (json) =>
        isRecord(json) && (json.locale === null || isLanguage(json.locale))
          ? { locale: json.locale }
          : null,
      toJson: ({ locale }) => ({ locale }),
    },
    prefOptions,
  );
  let request = 0;

  return createStore<LanguageState>((set, get) => {
    const apply = async (choice: string | null, store: boolean): Promise<LanguageResult> => {
      const mine = ++request;
      const tag = choice ?? matchLanguage(browserLanguages());
      let texts: Texts;
      try {
        texts = await load(tag);
      } catch (e) {
        if (mine !== request) return 'replaced';
        console.warn(`Language ${tag} could not be loaded`, e);
        return 'failed';
      }
      if (mine !== request) return 'replaced';
      setTexts(tag, texts);
      setDateLanguage(tag);
      if (typeof document !== 'undefined') {
        document.documentElement.lang = tag;
        document.documentElement.dir = directionOf(tag);
      }
      if (store) persist.save({ locale: choice });
      set({ choice, active: tag });
      return 'done';
    };

    return {
      choice: persist.load()?.locale ?? null,
      active: ENGLISH,
      startFailed: false,
      async start() {
        let timer: ReturnType<typeof setTimeout> | undefined;
        const late = new Promise<'failed'>((resolve) => {
          timer = setTimeout(() => resolve('failed'), startMs);
        });
        const result = await Promise.race([apply(get().choice, false), late]);
        clearTimeout(timer);
        if (result === 'done') return;
        request++; // it may still arrive, but the app is on the screen by then
        set({ startFailed: true });
      },
      choose: (choice) => apply(choice, true),
      cancel: () => void request++,
    };
  });
}
