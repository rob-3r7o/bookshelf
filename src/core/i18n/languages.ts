// Port of lib/core/constants/locale.dart and lib/model/app_language.dart: the languages the app
// offers, in Openreads' order. Left out: those with almost no texts upstream (bo, fa, fil-PH, hu,
// ml, my, ne, pa-PK, zh-Hant), which would show the app in English.
import { isRtl, type BookshelfTexts, type Texts } from './en';

export interface AppLanguage {
  /** BCP 47 tag, also the file name in `languages/`. */
  readonly tag: string;
  /** The language's own name. */
  readonly name: string;
}

export const ENGLISH = 'en-US';

export const LANGUAGES: readonly AppLanguage[] = [
  { tag: 'ar-SA', name: 'العربية' },
  { tag: 'ca-ES', name: 'català' },
  { tag: 'cs-CZ', name: 'čeština' },
  { tag: 'de-DE', name: 'Deutsch' },
  { tag: 'da-DK', name: 'dansk' },
  { tag: 'el', name: 'ελληνικά' },
  { tag: 'en-US', name: 'English' },
  { tag: 'eu', name: 'Euskara' },
  { tag: 'et', name: 'eesti keel' },
  { tag: 'es-ES', name: 'español' },
  { tag: 'fi-FI', name: 'suomi' },
  { tag: 'fr-FR', name: 'français' },
  { tag: 'gl', name: 'galego' },
  { tag: 'hr-HR', name: 'hrvatski' },
  { tag: 'he', name: 'עברית' },
  { tag: 'hi-IN', name: 'हिन्दी' },
  { tag: 'id', name: 'Bahasa Indonesia' },
  { tag: 'it-IT', name: 'italiano' },
  { tag: 'ja-JP', name: '日本語' },
  { tag: 'ko', name: '한국어' },
  { tag: 'ka-GE', name: 'ქართული' },
  { tag: 'ro-RO', name: 'limba română' },
  { tag: 'nl-NL', name: 'Nederlands' },
  { tag: 'nb-NO', name: 'Norsk bokmål' },
  { tag: 'nn', name: 'Nynorsk' },
  { tag: 'or-IN', name: 'ଓଡ଼ିଆ' },
  { tag: 'pa', name: 'ਪੰਜਾਬੀ' },
  { tag: 'pl-PL', name: 'polski' },
  { tag: 'pt-PT', name: 'português' },
  { tag: 'pt-BR', name: 'português brasileiro' },
  { tag: 'ru-RU', name: 'русский язык' },
  { tag: 'sv-SE', name: 'svenska' },
  { tag: 'tr-TR', name: 'Türkçe' },
  { tag: 'uk-UA', name: 'Українська' },
  { tag: 'vi-VN', name: 'Tiếng Việt' },
  { tag: 'zh-CN', name: '中文' },
];

export { isRtl };
export const directionOf = (tag: string): 'ltr' | 'rtl' => (isRtl(tag) ? 'rtl' : 'ltr');

const files = import.meta.glob<Texts>('./languages/*.json', { import: 'default' });

/** The languages that also have Bookshelf's own texts; the others show those in English. */
export const OWN_TEXTS: Readonly<Record<string, () => Promise<BookshelfTexts>>> = {
  'de-DE': async () => (await import('./bookshelf-de')).bookshelfDe,
  'es-ES': async () => (await import('./bookshelf-es')).bookshelfEs,
  'fr-FR': async () => (await import('./bookshelf-fr')).bookshelfFr,
  'it-IT': async () => (await import('./bookshelf-it')).bookshelfIt,
};

/** The texts of a language: its own chunk, kept offline by the service worker. */
export async function loadTexts(tag: string): Promise<Texts> {
  if (tag === ENGLISH) return {};
  const load = files[`./languages/${tag}.json`];
  if (!load) throw new Error(`Unknown language ${tag}`);
  const [texts, own] = await Promise.all([load(), OWN_TEXTS[tag]?.()]);
  return { ...texts, ...own };
}

export const isLanguage = (tag: unknown): tag is string =>
  LANGUAGES.some((language) => language.tag === tag);

interface Parts {
  tag: string;
  language: string;
  script: string | undefined;
  region: string | undefined;
}

/** `pt` is read as `pt-Latn-BR`, `zh-TW` as `zh-Hant-TW`; null for a malformed tag. */
function parts(tag: string): Parts | null {
  try {
    const { language, script, region } = new Intl.Locale(tag).maximize();
    // `no` is the old way to say Norwegian Bokmål (main.dart `_migrateNorwegianLocale`).
    return { tag, language: language === 'no' ? 'nb' : language, script, region };
  } catch {
    return null;
  }
}

/**
 * The language for a browser that asks for `wanted`, in its order of preference: the same region
 * if there is one, else the same language in the same script (never Simplified for Traditional
 * Chinese). English when nothing matches.
 */
export function matchLanguage(wanted: readonly string[]): string {
  const offered = LANGUAGES.map(({ tag }) => parts(tag)).filter((p) => p !== null);
  for (const tag of wanted) {
    const want = parts(tag);
    if (!want) continue;
    const same = offered.filter((o) => o.language === want.language && o.script === want.script);
    const match = same.find((o) => o.region === want.region) ?? same[0];
    if (match) return match.tag;
  }
  return ENGLISH;
}
