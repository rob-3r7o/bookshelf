// The countries whose Apple Books chart is collected (scripts/discover) and offered in the app.
// All of these had a chart of 100 books on 2026-12-25; Apple has none for the others that were tried.
export const CHART_COUNTRIES = [
  'ar',
  'at',
  'au',
  'be',
  'bg',
  'br',
  'ca',
  'ch',
  'cl',
  'co',
  'cy',
  'cz',
  'de',
  'dk',
  'ee',
  'es',
  'fi',
  'fr',
  'gb',
  'gr',
  'hu',
  'ie',
  'it',
  'jp',
  'lt',
  'lu',
  'lv',
  'mt',
  'mx',
  'nl',
  'no',
  'nz',
  'pl',
  'pt',
  'ro',
  'se',
  'si',
  'sk',
  'us',
] as const;
export type ChartCountry = (typeof CHART_COUNTRIES)[number];

/** All countries together: the job makes it, Apple has no such chart (scripts/discover/world.ts). */
export const WORLD = 'world';
/** What can be chosen: a country, or all of them. */
export type ChartRegion = ChartCountry | typeof WORLD;

/** Those that also have a chart for every genre. */
export const GENRE_CHART_COUNTRIES: readonly ChartCountry[] = [
  'at',
  'au',
  'br',
  'ca',
  'ch',
  'de',
  'es',
  'fr',
  'gb',
  'it',
  'nl',
  'us',
];

export const isChartCountry = (value: unknown): value is ChartCountry =>
  (CHART_COUNTRIES as readonly unknown[]).includes(value);

export const isChartRegion = (value: unknown): value is ChartRegion =>
  value === WORLD || isChartCountry(value);

/** Where a language without a region is most at home. */
const HOME: Readonly<Record<string, ChartCountry>> = {
  bg: 'bg',
  ca: 'es',
  cs: 'cz',
  da: 'dk',
  de: 'de',
  el: 'gr',
  en: 'us',
  es: 'es',
  et: 'ee',
  eu: 'es',
  fi: 'fi',
  fr: 'fr',
  gl: 'es',
  hu: 'hu',
  it: 'it',
  ja: 'jp',
  lt: 'lt',
  lv: 'lv',
  nb: 'no',
  nl: 'nl',
  nn: 'no',
  no: 'no',
  pl: 'pl',
  pt: 'pt',
  ro: 'ro',
  sk: 'sk',
  sl: 'si',
  sv: 'se',
};

/**
 * The chart to begin with for a browser that asks for `languages`: the first region or language
 * that has one, else the largest.
 */
export function chartCountryFor(languages: readonly string[]): ChartCountry {
  for (const tag of languages) {
    const [language = '', ...rest] = tag.toLowerCase().split('-');
    const region = rest.find((part) => part.length === 2);
    if (isChartCountry(region)) return region;
    const home = HOME[language];
    if (home !== undefined) return home;
  }
  return 'us';
}
