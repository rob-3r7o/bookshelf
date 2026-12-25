// What a book is called: short in English, as readers know it, and in the four other languages.
// A title that belongs to another book does more harm than none. No Dart counterpart.
import { TITLE_LANGUAGES, type TitleLanguage } from '../../src/model/discover/catalogue.ts';
import { plainText, titleKey } from '../../src/model/discover/text-key.ts';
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

/** The same for one that may be a translation: "Isaac's Storm" is not French for its "s". */
export const languagesOfTranslation = (title: string): Language[] =>
  languagesOf(withGenitive(title));
const withGenitive = (title: string) => title.replace(/(?<=\p{L})['’]s(?!\p{L})/gu, ' of ');

/** The words of English titles: they tell what small words cannot, "American Marxism" from a translation. */
export class EnglishWords {
  private readonly times = new Map<string, number>();
  private static wordsOf = (title: string) =>
    plainText(title.replace(/\s*\([^)]*\)$/, ''))
      .split(' ')
      .filter((word) => word.length > 2 && !/\d/.test(word));

  learn(title: string): void {
    for (const word of new Set(EnglishWords.wordsOf(title)))
      this.times.set(word, (this.times.get(word) ?? 0) + 1);
  }

  /** Whether all words of the title are in others as well. */
  areIn(title: string): boolean {
    const found = EnglishWords.wordsOf(title);
    return found.length > 0 && found.every((word) => (this.times.get(word) ?? 0) >= 2);
  }
}

/** Not surely in another language: libraries mix them up, and "Il" and "d'" are French as well. */
function mayBeIn(title: string, language: Language): boolean {
  const counts = countsOf(withGenitive(title));
  const own = counts[LANGUAGES.indexOf(language)]!;
  return own === Math.max(...counts) || own > counts[LANGUAGES.indexOf('en')]!;
}

/** What stands behind a title because of the edition: "The Very Hungry Caterpillar Board Book". */
const EDITION =
  /\s*[-–:;,/.(]*\s*(?:an? |the )?(?:(?:lap[- ])?board books?|(?:\d+(?:st|nd|rd|th)|\w+)[- ]anniversary(?: \w+)?(?: edition)?|(?:deluxe|illustrated|collector'?s|special|limited|revised|expanded|updated|complete|unabridged|annotated|enhanced|international|kindle|paperback|hardcover|movie tie-in|new|classic|(?:italian|spanish|french|german|english)(?: language)?|\w+ classics)(?: and \w+)? edition|movie tie-in|tie-in|m\/tv|unabridged|annotated|large print|with bonus \w+|paperback|hardcover)\)?\s*$/i;

/** A kind of book, not a part of its title. */
const KIND =
  /\s*[-–:;,/.(]\s*(?:an? |the )?(?:(?:(?!graphic )\w+ )?novel(?: (?:in|of) .+)?|novella|roman|romanzo|novela|thriller|kriminalroman|krimi|memoir|a love story|stories|poems|tome? unique)\)?\s*$/i;

/** What shops and libraries write behind the title of one edition, in the four languages. */
const REMARK =
  /\s*(?:\(\s*(?:traduzione|lettura|ab \d+ j|werke in|edizione|edición|édition|ausgabe)[^()]*\)|; (?:italian|german|french|spanish) edition of .*| [-–] (?:nouvelle édition|nuova edizione|nueva edición|neue ausgabe)\b.*| [-–] \d+ [-–] \d.*)[\s.]*$/i;

/** The same without brackets, but only behind a stop: "Un bolsillo para Corduroy" is a title. */
const MEDIUM =
  /\s*[.,:;(–-]\s*(?:(?:\d+ )?(?:audio-?|mp3-?)?(?:cds?|[ck]assetten?)|sonderausgabe|gro(?:ß|ss)druck|jubiläums-? ?(?:ausg(?:abe)?|edition)|(?:text )?mit materialien|tapa (?:dura|blanda)|\d+\. edici[oó]n|bolsillo)\.?\)?\s*$/iu;

const ARTICLE_LAST = /^(.+), ?(the|an?|der|die|das|il|lo|la|i|gli|le|el|los|las|les)$/i;

const tidied = (title: string) =>
  title
    .replace(/\s*\[[^\]]*\]\s*/g, ' ')
    // Cut off by somebody: "Rowan of Rin (Rowan of Rin".
    .replace(/(?<=\S)\s*\([^()]*$/, '')
    // The same with the original behind it, or a remark: "Pays de neige =", "Zug zum Zoo [Zählen".
    .replace(/(?<=\S)\s*(?:=|\[[^\]]*)$/, '')
    .replace(/\\/g, ' ')
    // All of it in quotation marks.
    .replace(/^\s*[«"“„]\s*([^«»"“”„]+?)\s*[»"”“]\s*$/u, '$1')
    .replace(/\s*-{2,}\s*/g, ' – ')
    .replace(/\s+([:;,]) /g, '$1 ')
    // "L' or"
    .replace(/(?<=(?:^|\s)(?:l|d|un|qu|dell|all|nell|dall|sull))(['’]) (?=\p{L})/giu, '$1')
    .replace(/\s+/g, ' ')
    .trim();

/** The title without what an edition adds to it. */
export function plainTitle(raw: string): string {
  let title = tidied(raw);
  for (;;) {
    const shorter = splitSeries(title)
      .title.replace(REMARK, '')
      .replace(MEDIUM, '')
      .replace(EDITION, '')
      .replace(KIND, '')
      .replace(/[\s:;,/–-]+$/, '')
      .replace(/^[\s:;,/]+/, '')
      .trim();
    if (shorter === title || shorter === '') return title;
    title = shorter;
  }
}

const SMALL: ReadonlySet<string> = words(
  'a an the and but or nor for of in on at to by from with as into over vs via per',
);

const isShouted = (title: string) => {
  const letters = title.replace(/[^\p{L}]/gu, '');
  return letters.length > 6 && letters === letters.toUpperCase();
};

/** "Poems by Emily Dickinson": without the name nobody knows which. */
const ANYBODYS =
  /^(?:(?:the|selected|collected|complete|short|best) )*(?:poems|poetry|stories|tales|essays|letters|plays|works|novels)$/i;

/** "The Black Tulip by Alexandre Dumas", "Little Bear by Minarik, Else Holmelund"; not "One by One". */
function withoutAuthor(title: string, author: string): string {
  const sorted = (words: string[]) => [...words].sort().join(' ');
  const name = plainText(author).split(' ');
  for (const { index, 0: by } of title.matchAll(/\s+by (?=\p{Lu})/gu)) {
    const behind = plainText(title.slice(index + by.length)).split(' ');
    const before = title.slice(0, index);
    // "James Patterson by James Patterson" is called so.
    if (
      sorted(behind.slice(0, name.length)) === sorted(name) &&
      sorted(plainText(before).split(' ')) !== sorted(name) &&
      !ANYBODYS.test(before)
    )
      return before;
  }
  return title;
}

/**
 * A title of Open Library as readers know it, with English capitals: libraries write "The practice of
 * management", and some readers shout. "Gone. Michael Grant" has the author in it.
 */
export function cleanTitle(raw: string, english: boolean, author = ''): string {
  let title = plainTitle(
    withoutAuthor(raw, author)
      // The original behind it: "Celebrated Cases of Judge Dee = Dee goong an".
      .replace(/(?<=\S) = .*$/, '')
      // "The Beetle. A Mystery", but not "Mr. Mercedes" or "Life Sucks. Get Used to It."
      .replace(/^([^.]*\p{L}{4})\. (?=[\p{L}\p{N}][^.]*$)/u, '$1: '),
  ).replace(ARTICLE_LAST, (_, name: string, article: string) => `${capital(article)} ${name}`);
  const behind = /^(.+?)(?:: | [-–] )([^:]+)$/.exec(title);
  if (behind !== null && author !== '' && titleKey(behind[2]!) === titleKey(author))
    title = behind[1]!;
  if (isShouted(title)) title = title.toLowerCase();
  if (!english) return capital(title);
  const all = title.split(' ');
  return all
    .map((word, at) => {
      const plain = word.toLowerCase().replace(/[^\p{L}']/gu, '');
      const first = at === 0 || /[:!?–—-]$/.test(all[at - 1]!);
      if (SMALL.has(plain) && !first && at < all.length - 1)
        return /^\p{Lu}\p{Ll}*$/u.test(word) ? word.toLowerCase() : word;
      return capital(word);
    })
    .join(' ');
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
  author?: string;
  /** The English title. */
  title: string;
}

/** What is known of the titles of one work in other languages. */
export interface Translations {
  /** From Wikidata, for the work as a whole. */
  labels: Partial<Record<Language, string>>;
  /** Of the article in the Wikipedia of that language. */
  articles?: Partial<Record<TitleLanguage, string>> | undefined;
  /** Of one edition in that language. */
  editions: Partial<Record<Language, { title: string; subtitle: string } | null>>;
  /** The title it was written with, and in what language, if that is known. */
  original: string;
}

/** Digits will do: "1984" and "11/22/63". */
const LATIN = /[\p{Script=Latin}\p{N}]/u;
/** The sign in "Hawaiʻi" belongs to no script. */
const NOT_LATIN = /(?![\p{Script=Latin}\p{Script=Common}])\p{L}/u;
export const isLatin = (text: string) => LATIN.test(text) && !NOT_LATIN.test(text);

/** Words of Dutch, Danish and the like, and letters that somebody read wrongly. */
const ELSEWHERE = /(?<!\p{L})(?:[Hh]et|[Ee]en|og|med(?!\.)|ikke|och|på|lille)(?!\p{L})|Ã(?!O)/u;
/** "um" is a word of German as well. */
const PORTUGUESE =
  /(?<!\p{L})(?:[Uu]ma?|não|do|ao|[Aa]s(?= \p{Lu}\p{Ll}+ d[aeo])|[Ss]obre a|o(?= \p{Lu}\p{Ll}+ que))(?!\p{L})/u;
/** Catalan is filed under Spanish: these letters and words are not Spanish. */
const CATALAN = /[àò]|(?<!\p{L})(?:amb|els|dels)(?!\p{L})/iu;
/** Letters that got lost: 'Nur f"unf Minuten', "Der gro©e Meaulnes". */
const BROKEN = /\p{L}["©®¤¿¡]\p{L}/u;
/** Neither French nor German, but for the German "los". */
const SPANISH = /(?<!\p{L})(?:del|[Ee]l|las)(?!\p{L})/u;

/** "FiÃ¨vre" is "Fièvre", read with the wrong letters. As it is when that explains nothing. */
function withRightLetters(title: string): string {
  const codes = Array.from(title, (letter) => letter.codePointAt(0)!);
  if (!/Ã[\u0080-\u00bf]/u.test(title) || codes.some((code) => code > 255)) return title;
  try {
    const bytes = Uint8Array.from(codes);
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return title;
  }
}

/** "Blink: The Power of Thinking Without Thinking" is no Spanish title: nobody translated it. */
function isEnglishWithSubtitle(title: string, english: string, language: TitleLanguage): boolean {
  const start = plainText(english);
  const words = plainText(title);
  if (!words.startsWith(`${start} `)) return false;
  const behind = words.slice(start.length + 1).split(' ');
  const [own, en] = [SMALL_WORDS[language], SMALL_WORDS.en];
  return (
    behind.filter((word) => word.length > 1 && en.has(word) && !own.has(word)).length >
    behind.filter((word) => word.length > 1 && own.has(word) && !en.has(word)).length
  );
}

/** Editions in two languages: "El Patito Feo/ the Ugly Duckling", "Voz en el VientoA Voice in the Wind". */
function withoutEnglish(title: string, english: string): string {
  const before = title.slice(0, -english.length).replace(/(?<=\p{Ll})(?:An?|The) $/u, '');
  if (english.length > 7 && title.endsWith(english) && /\p{Ll}$/u.test(before)) return before;
  // Written so for two languages: "Error Humano/ Human Error", "Regreso a Irlanda /Sheltering Rain".
  const two = /^([^/]*[^\s/])(?:\/ | \/)(?=\S)[^/]+$/.exec(title);
  if (two !== null) return two[1]!;
  const slash = /^(.*[^\s/])\/([^/]+)$/.exec(title);
  if (slash === null) return title;
  const [behind, own] = [titleKey(slash[2]!), titleKey(english)];
  const isSame = behind.startsWith(own) || (behind.length > 3 && own.startsWith(behind));
  return isSame ? slash[1]! : title;
}

/** "La Huida" for "Huida, La", "Sonambula - 11, La" and "El Legado del Drow nº 02/04 La Huida". */
function inOrder(title: string, language: TitleLanguage): string {
  const [, name = title, article] = /^(.+), ?(\p{L}+)$/u.exec(title) ?? [];
  const isArticle = article !== undefined && ARTICLES[language].test(`${article} `);
  const plain = (isArticle ? name : title)
    .replace(/^.+ nº \d+\/\d+ (?=\p{L})/u, '')
    // The number in the series: Spanish editions of R. L. Stine have it there.
    .replace(language === 'es' ? /(?<=\p{L}[!?]?) - \d{1,2}$/u : /$^/, '');
  const quiet = isShouted(plain) ? plain.toLowerCase() : plain;
  return isArticle ? `${capital(article.toLowerCase())} ${quiet}` : quiet;
}

/** "Le Journal d'un vampire, tome 1" says less than "La Naissance". */
const NUMBER_LAST = /(?:tome|tomo|band|volume|vol\.?|teil) \d+$/i;

/**
 * What Wikidata and Wikipedia say, the best first. Anybody can change a label at once: Evelyn Hugo
 * was "Alex" there. An article has more readers. But of a novel that is several volumes in France the
 * label has them all, "Le Renégat / Danse de terreur / Racines", and the article is about one.
 */
function articleOrLabel(article = '', label = ''): string[] {
  const isPart =
    label.includes(' / ') &&
    label.split(' / ').some((part) => titleKey(part) === titleKey(article));
  const isNumber = (title: string) => NUMBER_LAST.test(plainTitle(title));
  return isPart || (isNumber(article) && !isNumber(label)) ? [label, article] : [article, label];
}

/** The article that a title may begin with; "l'" stands without a space. */
const ARTICLES: Readonly<Record<TitleLanguage, RegExp>> = {
  it: /^(?:(?:il|lo|la|i|gli|le|un|uno|una) |(?:l|un)['’])/i,
  de: /^(?:der|die|das|ein|eine) /i,
  fr: /^(?:(?:le|la|les|un|une|des) |l['’])/i,
  es: /^(?:el|la|los|las|un|una|unos|unas) /i,
};

/**
 * Whether a title says more than the English one: "Lo Hobbit" does, "Hunger Games" for "The Hunger
 * Games" does not.
 */
const saysMore = (title: string, english: string, language: TitleLanguage): boolean =>
  titleKey(title) !== titleKey(english) ||
  (ARTICLES[language].test(title) && plainText(title) !== plainText(english));

/** "The Surgeon of Crowthorne" is Wikidata's Spanish label because nobody has written another. */
const isEnglishLabel = (title: string, label: string | undefined): boolean =>
  titleKey(title) === titleKey(label ?? '') && languagesOfTranslation(title).join() === 'en';

/** "Eva Luna racconta", "American Psyco": where others use the English title, this is no better one. */
function isVariant(title: string, english: string, language: TitleLanguage): boolean {
  const [key, own] = [titleKey(title), titleKey(english)];
  if (key.startsWith(`${own} `)) return true;
  // "Les étrangers" for "Strangers" is no slip.
  if (ARTICLES[language].test(title)) return false;
  if (own.length < 7 || Math.abs(key.length - own.length) > 1) return false;
  let start = 0;
  while (start < key.length && key[start] === own[start]) start++;
  const rest = (text: string, skipped: number) => text.slice(start + skipped);
  return (
    key !== own &&
    [rest(key, 1), rest(key, 0)].some((one) => one === rest(own, 1) || one === rest(own, 0))
  );
}

/** Whether Wikidata or the Wikipedia of that language has a title that is not the English one. */
export const isTranslated = (
  english: string,
  known: Pick<Translations, 'labels' | 'articles'> | null | undefined,
  language: TitleLanguage,
): boolean =>
  [known?.labels[language], known?.articles?.[language]].some(
    (title) =>
      title !== undefined &&
      isLatin(title) &&
      !isEnglishLabel(title, known?.labels.en) &&
      saysMore(plainTitle(title), english, language),
  );

/**
 * The titles of a book in the four languages. `owner` says which work has a title already, among
 * all the works of the same author, by its own title or one from Wikidata.
 */
export function translatedTitles(
  book: Named,
  { labels, articles = {}, editions, original }: Translations,
  owner: (key: string, surname: string) => number | undefined,
): Partial<Record<TitleLanguage, string>> {
  const titles: Partial<Record<TitleLanguage, string>> = {};
  const isOwn = (title: string) => {
    // "Rainer Maria Rilke" for his poems.
    if (book.author !== undefined && titleKey(title) === titleKey(book.author)) return false;
    const other = owner(titleKey(title), book.surname);
    return other === undefined || other === book.work;
  };
  for (const language of TITLE_LANGUAGES) {
    /** The title of another language that somebody filed under this one as well. */
    const isElsewhere = (title: string) =>
      ELSEWHERE.test(title) ||
      BROKEN.test(title) ||
      (language === 'es' && CATALAN.test(title)) ||
      (language !== 'de' && PORTUGUESE.test(title)) ||
      ((language === 'fr' || language === 'de') && SPANISH.test(title)) ||
      isEnglishWithSubtitle(title, book.title, language) ||
      // English ones are often the title there too: "Will & Will", "The Dome".
      (![language, 'en'].some((one) => languagesOfTranslation(title).includes(one as Language)) &&
        [original, ...TITLE_LANGUAGES.map((other) => (other === language ? '' : labels[other]))]
          .map((other) => titleKey(other ?? ''))
          .includes(titleKey(title)));
    const said = articleOrLabel(articles[language], labels[language])
      .map(withRightLetters)
      .filter((title) => title !== '' && isLatin(title))
      .filter((title) => !isEnglishLabel(title, labels.en) && !isElsewhere(title))
      .map(plainTitle);
    // The same as in English says little: often nobody has written another.
    const other = said.find((title) => saysMore(title, book.title, language));
    if (other !== undefined) {
      if (isOwn(other)) titles[language] = other;
      continue;
    }
    if (
      original !== '' &&
      isLatin(original) &&
      languagesOfTranslation(original).join() === language &&
      !isElsewhere(original)
    ) {
      if (saysMore(original, book.title, language) && isOwn(original))
        titles[language] = plainTitle(original);
      continue;
    }
    const edition = editions[language];
    if (!edition || !isLatin(edition.title)) continue;
    const own = withoutEnglish(withRightLetters(edition.title), book.title);
    const undotted = (text: string) => text.replace(/(?<=\p{Ll}{3})\.$/u, '');
    const title = inOrder(undotted(plainTitle(undotted(own))), language);
    const key = titleKey(title);
    if (key.length < 2 || !saysMore(title, book.title, language) || !isOwn(title)) continue;
    if (said.length > 0 && isVariant(title, book.title, language)) continue;
    // Bound together, or a guide: "Dune / Dune Messiah".
    if (/ [/=+] |\bvol\.? \d+-\d+|\d+ (?:libri|bücher|livres|libros)\b/i.test(own)) continue;
    if (!mayBeIn(title, language) || isElsewhere(title)) continue;
    titles[language] = capital(title);
  }
  return titles;
}

function capital(text: string): string {
  return text.replace(
    /^([^\p{L}\p{N}]*)(\p{Ll})/u,
    (_, before: string, letter: string) => before + letter.toUpperCase(),
  );
}
