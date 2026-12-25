// What a book is called: short in English, as readers know it, and in the four other languages.
// A title that belongs to another book does more harm than none. No Dart counterpart.
import { TITLE_LANGUAGES, type TitleLanguage } from '../../src/model/discover/catalogue.ts';
import { titleKey } from '../../src/model/discover/text-key.ts';
import { splitSeries } from './goodbooks.ts';

type Language = TitleLanguage | 'en';

/** Small words that say which language a title is in. Some belong to several. */
const SMALL_WORDS: Readonly<Record<Language, ReadonlySet<string>>> = {
  en: words(
    'the of and an to for with from my your his her our their who how what why when where is are not you we they it this that or on at by all no be have was were i he she me us them can will one',
  ),
  it: words(
    'il lo la gli le l d dell all dall nell sull un uno una di del dello della dei degli delle al allo alla ai agli alle e ed che non per con da dal dallo dalla dai dagli dalle nel nello nella nei negli nelle sul sulla sui sulle mio mia miei tuo tua suo sua è come chi se si ci in o i quando dove perché',
  ),
  de: words(
    'der die das den dem des ein eine einer einen einem und von vom zu zum zur im am mit für fur auf nicht ist ich du er sie wir wie wer was aus bei über uber unter nach vor mein meine dein sein seine ohne als an wenn oder kein keine auch in',
  ),
  fr: words(
    'le la les l un une des du de d et à a au aux en dans pour sur avec qui que qu ne n pas est mon ma mes ton ta son sa ses je tu il elle nous vous par sans sous ou où ce cette ces c s y j',
  ),
  es: words(
    'el la los las un una unos unas de del al y e en por para con que no se su sus mi mis tu tus es como lo sin sobre a cuando donde quien o entre desde yo',
  ),
};

function words(text: string): ReadonlySet<string> {
  return new Set(text.split(' '));
}

const LANGUAGES = Object.keys(SMALL_WORDS) as Language[];

/** How many small words of each language the title has. */
function countsOf(title: string): number[] {
  const found = title
    .toLowerCase()
    .replace(/[^\p{L}]+/gu, ' ')
    .trim()
    .split(' ');
  return LANGUAGES.map(
    (language) => found.filter((word) => SMALL_WORDS[language].has(word)).length,
  );
}

/** The languages a title may be in, by its small words; all when it has none. */
export function languagesOf(title: string): Language[] {
  const counts = countsOf(title);
  const most = Math.max(...counts);
  return LANGUAGES.filter((_, at) => counts[at] === most);
}

/** Not surely in another language: libraries mix them up, and "Il" and "d'" are French as well. */
function mayBeIn(title: string, language: Language): boolean {
  const counts = countsOf(title);
  const own = counts[LANGUAGES.indexOf(language)]!;
  return own === Math.max(...counts) || own > counts[LANGUAGES.indexOf('en')]!;
}

/** What stands behind a title because of the edition: "The Very Hungry Caterpillar Board Book". */
const EDITION =
  /\s*[-–:,(]*\s*(?:an? |the )?(?:(?:lap[- ])?board books?|(?:\d+(?:st|nd|rd|th)|\w+)[- ]anniversary(?: \w+)?(?: edition)?|(?:deluxe|illustrated|collector'?s|special|limited|revised|expanded|updated|complete|unabridged|annotated|enhanced|international|kindle|paperback|hardcover|movie tie-in|new|classic|(?:italian|spanish|french|german|english)(?: language)?|\w+ classics)(?: and \w+)? edition|movie tie-in|tie-in|unabridged|large print|with bonus \w+|paperback|hardcover)\)?\s*$/i;

/** A kind of book, not a part of its title. */
const KIND =
  /\s*[-–:,(]\s*(?:an? |the )?(?:(?:\w+ )?novel(?: (?:in|of) .+)?|novella|roman|romanzo|novela|thriller|kriminalroman|krimi|memoir|a love story|stories|poems|graphic novel|tome? unique)\)?\s*$/i;

/** The title without what an edition adds to it. */
export function plainTitle(raw: string): string {
  let title = splitSeries(raw)
    .title.replace(/\s*\[[^\]]*\]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  for (;;) {
    const shorter = title
      .replace(EDITION, '')
      .replace(KIND, '')
      .replace(/[\s:;,/–-]+$/, '')
      .trim();
    if (shorter === title || shorter === '') return title;
    title = shorter;
  }
}

const VOLUME = /\b(?:vol(?:ume)?|book|part|issue)\b\.?\s*#?\d|#\d/i;
/** So much fits on the card of a book without being cut. */
const FITS = 34;

/**
 * "The Lean Startup: How Today's Entrepreneurs Use Continuous Innovation…" is The Lean Startup.
 * `known`: other sources call the book just so. `taken`: another book of the author has the name.
 */
export function shortTitle(
  title: string,
  known: (short: string) => boolean,
  taken: (short: string) => boolean,
): string {
  const at = /(?<=.):\s|\s[-–—]\s|(?<=\p{L})\?\s(?=\p{Lu})/u.exec(title);
  if (at === null || title.length <= FITS) return title;
  const short = title.slice(0, at.index + (at[0].startsWith('?') ? 1 : 0)).trim();
  if (short === '' || taken(short)) return title;
  // "Naruto, Vol. 1: The Tests of the Ninja" keeps its number.
  if (VOLUME.test(title.slice(short.length)) && !VOLUME.test(short)) return title;
  return known(short) || title.length > 70 ? short : title;
}

export interface Named {
  /** Whose title it is, for `taken`. */
  work: number;
  surname: string;
  /** The English title. */
  title: string;
}

/** What is known of the titles of one work in other languages. */
export interface Translations {
  /** From Wikidata, for the work as a whole. */
  labels: Partial<Record<Language, string>>;
  /** Of one edition in that language. */
  editions: Partial<Record<Language, { title: string; subtitle: string } | null>>;
  /** The title it was written with, and in what language, if that is known. */
  original: string;
}

const LATIN = /\p{Script=Latin}/u;
const NOT_LATIN =
  /[\p{Script=Cyrillic}\p{Script=Greek}\p{Script=Arabic}\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hebrew}]/u;
export const isLatin = (text: string) => LATIN.test(text) && !NOT_LATIN.test(text);

/**
 * The titles of a book in the four languages. `owner` says which work has a title already, among
 * all the works of the same author, by its own title or one from Wikidata.
 */
export function translatedTitles(
  book: Named,
  { labels, editions, original }: Translations,
  owner: (key: string, surname: string) => number | undefined,
): Partial<Record<TitleLanguage, string>> {
  const titles: Partial<Record<TitleLanguage, string>> = {};
  const english = titleKey(book.title);
  const isOwn = (title: string) => {
    const other = owner(titleKey(title), book.surname);
    return other === undefined || other === book.work;
  };
  for (const language of TITLE_LANGUAGES) {
    const label = labels[language];
    if (label !== undefined && isLatin(label)) {
      const title = plainTitle(label);
      // The same as in English: there is none, or nothing to add.
      if (titleKey(title) !== english && isOwn(title)) titles[language] = title;
      continue;
    }
    if (original !== '' && isLatin(original) && languagesOf(original).join() === language) {
      if (titleKey(original) !== english && isOwn(original))
        titles[language] = plainTitle(original);
      continue;
    }
    const edition = editions[language];
    if (!edition || !isLatin(edition.title)) continue;
    const title = plainTitle(edition.title);
    const key = titleKey(title);
    if (key.length < 2 || key === english || !isOwn(title)) continue;
    // Bound together, or a guide: "Dune / Dune Messiah".
    if (/ [/=+] |\bvol\.? \d+-\d+|\d+ (?:libri|bücher|livres|libros)\b/i.test(edition.title))
      continue;
    if (!mayBeIn(title, language)) continue;
    titles[language] = capitalised(title);
  }
  return titles;
}

/** Some libraries write everything small, others everything large. */
function capitalised(title: string): string {
  const letters = title.replace(/[^\p{L}]/gu, '');
  const text =
    letters.length > 5 && letters === letters.toUpperCase() ? title.toLowerCase() : title;
  return text.replace(
    /^([^\p{L}\p{N}]*)(\p{Ll})/u,
    (_, before: string, letter: string) => before + letter.toUpperCase(),
  );
}
