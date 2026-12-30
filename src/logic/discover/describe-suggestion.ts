// What a suggested book is about, for its page and its form: Open Library's description of the work,
// and Apple's of the book in the chart, as plain text (plans/phase-10.md contract 9). No Dart
// counterpart.
import {
  chartCountryFor,
  isChartCountry,
  type ChartCountry,
  type ChartRegion,
} from '../../model/discover/countries';
import { fetchDescription, type DescriptionResult } from '../open-library/fetch-description';
import {
  olFailure,
  requestOptions,
  serviceOf,
  type OlDeps,
  type OlFailure,
} from '../open-library/types';
import type { ChartFacts, DiscoverBook } from './contract';
import { htmlDescription, markdownDescription } from './description-text';

export type SuggestionDescription =
  { kind: 'found'; text: string; from: 'openlibrary' | 'apple' } | { kind: 'none' } | OlFailure;

export const APPLE_LOOKUP_ORIGIN = 'https://itunes.apple.com';

/** The languages each store mostly describes its books in. */
const STORE_LANGUAGES: Readonly<Record<ChartCountry, string>> = {
  ar: 'es',
  at: 'de',
  au: 'en',
  be: 'fr nl',
  bg: 'bg',
  br: 'pt',
  ca: 'en fr',
  ch: 'de fr it',
  cl: 'es',
  co: 'es',
  cy: 'el',
  cz: 'cs',
  de: 'de',
  dk: 'da',
  ee: 'et',
  es: 'es ca eu gl',
  fi: 'fi',
  fr: 'fr',
  gb: 'en',
  gr: 'el',
  hu: 'hu',
  ie: 'en',
  it: 'it',
  jp: 'ja',
  lt: 'lt',
  lu: 'fr de',
  lv: 'lv',
  mt: 'en',
  mx: 'es',
  nl: 'nl',
  no: 'nb nn no',
  nz: 'en',
  pl: 'pl',
  pt: 'pt',
  ro: 'ro',
  se: 'sv',
  si: 'sl',
  sk: 'sk',
  us: 'en',
};

const pageLanguage = (): string =>
  (typeof document === 'undefined' ? '' : document.documentElement.lang) || 'en';

function found(text: string, from: 'openlibrary' | 'apple'): SuggestionDescription {
  return text === '' ? { kind: 'none' } : { kind: 'found', text, from };
}

async function fromOpenLibrary(work: string, deps?: OlDeps): Promise<SuggestionDescription> {
  const result = await fetchDescription(work, deps);
  if (result.kind === 'error') return result;
  return result.kind === 'found'
    ? found(markdownDescription(result.description), 'openlibrary')
    : { kind: 'none' };
}

/** The description in the answer of `/lookup`; '' when the book is not in that store. */
function lookupDescription(body: string): string {
  const { results } = JSON.parse(body) as { results?: unknown };
  if (!Array.isArray(results)) throw new Error('Not the answer of a lookup');
  const [first] = results as ({ description?: unknown } | null | undefined)[];
  return typeof first?.description === 'string' ? first.description : '';
}

async function fromApple(
  id: string,
  country: ChartCountry,
  deps?: OlDeps,
): Promise<SuggestionDescription> {
  const result = await serviceOf(deps).tryJson(
    `${APPLE_LOOKUP_ORIGIN}/lookup?id=${id}&country=${country}`,
    requestOptions(deps),
    lookupDescription,
    APPLE_LOOKUP_ORIGIN,
  );
  if (result.ok) return found(htmlDescription(result.value), 'apple');
  return result.reason === 'not-found' ? { kind: 'none' } : olFailure(result.reason);
}

/**
 * Open Library's description of the work, and when it has none, Apple's; for a book that only a
 * chart knows, Apple's alone. Open Library's are mostly in English: for a book of the chart,
 * Apple's comes first when the app's language is that of the chart's country. A source that fails
 * does not stop the other one; its failure is told when neither has a text. `language` defaults to
 * the page's.
 */
export async function describeSuggestion(
  book: Pick<DiscoverBook, 'work'> & { chart: Pick<ChartFacts, 'id' | 'store'> | null },
  region: ChartRegion,
  deps?: OlDeps & { language?: string },
): Promise<SuggestionDescription> {
  const sources: (() => Promise<SuggestionDescription>)[] = [];
  const { work, chart } = book;
  if (work !== null) sources.push(() => fromOpenLibrary(work, deps));
  if (chart !== null && /^\d{1,20}$/.test(chart.id)) {
    const country = chart.store ?? (isChartCountry(region) ? region : 'us');
    const apple = () => fromApple(chart.id, country, deps);
    const language = (deps?.language ?? pageLanguage()).split('-')[0]!.toLowerCase();
    if (STORE_LANGUAGES[country].split(' ').includes(language)) sources.unshift(apple);
    else sources.push(apple);
  }
  let failure: OlFailure | null = null;
  for (const source of sources) {
    if (deps?.signal?.aborted) return olFailure('aborted');
    const result = await source();
    if (result.kind === 'found') return result;
    if (result.kind === 'error') {
      if (result.reason === 'aborted') return result;
      failure ??= result;
    }
  }
  return failure ?? { kind: 'none' };
}

/**
 * The same text for the filled form of a suggestion (`apple` is Apple's number of the book): the
 * country is the one chosen for Discover, or the browser's.
 */
export async function formDescription(
  suggestion: {
    work: string | null;
    apple: string | null;
    country: string | null;
    store?: ChartCountry | null;
  },
  deps?: OlDeps & { language?: string },
): Promise<DescriptionResult> {
  const { work, apple, country, store } = suggestion;
  const result = await describeSuggestion(
    { work, chart: apple === null ? null : { id: apple, store: store ?? undefined } },
    isChartCountry(country) ? country : chartCountryFor(navigator.languages),
    deps,
  );
  return result.kind === 'found' ? { kind: 'found', description: result.text } : result;
}
