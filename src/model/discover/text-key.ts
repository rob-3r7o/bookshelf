// Titles and names as different sources write them, made comparable: the user's library, Open
// Library, Wikidata, the public ratings and Apple's charts. Used by the jobs that make the data
// and by the app, so that both sides always agree.

/** Letters that Unicode does not take apart into a letter and a mark. */
const LETTERS: Readonly<Record<string, string>> = {
  ß: 'ss',
  æ: 'ae',
  œ: 'oe',
  ø: 'o',
  đ: 'd',
  ð: 'd',
  þ: 'th',
  ł: 'l',
  ı: 'i',
};

/** Lower case, letters and digits only, without accents: “L’amica geniale!” is "l amica geniale". */
export function plainText(text: string): string {
  let plain = text.toLowerCase();
  // Most titles are plain English: taking the others apart is the slow part.
  if (/[^ -~]/.test(plain))
    plain = plain
      .normalize('NFKD')
      .replace(/\p{M}+/gu, '')
      .replace(/[ßæœøđðþłı]/g, (letter) => LETTERS[letter]!)
      .replace(/[’ʼ`´]/g, "'");
  // "The Handmaid's Tale" is often typed without the sign.
  if (plain.includes("'"))
    plain = plain.replace(/(?<=\p{L})'(?=(?:s|t|re|ll|ve|m)(?!\p{L}))/gu, '');
  return plain.replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
}

const ARTICLE =
  /^(?:the|an?|der|die|das|ein|eine|il|lo|la|i|gli|le|un|uno|una|l|el|los|las|unos|unas|les|une|des) (?=.)/;
/** "Purpose-Driven Life, The" */
const ARTICLE_LAST = /, *(?:the|an?|der|die|das|il|lo|la|i|gli|le|el|los|las|les|l['’])$/i;
/** "Angels & Demons" and "Angels and Demons": the sign is gone already. */
const AND = / (?:and|und|et|y|e)(?= )/g;

/** What volumes are called, in the languages of the catalogue. */
export const VOLUME_WORDS =
  'volumes?|vol|book|bk|part|pt|issue|band|bd|buch|teil|folge|libro|parte|tomo|tome|livre|partie';
const VOLUME = new RegExp(
  `(?<= |^)(?:(?:${VOLUME_WORDS}) (\\d+|[a-z]+)|(?:number|numero|no|nr|n) (\\d+))(?= |$)`,
  'g',
);
/** Numbers as words, as `plainText` writes them. */
export const COUNTS: Readonly<Record<string, string>> = Object.fromEntries(
  [
    'one i uno prima primo erster eins un premier premiere primera primero',
    'two ii due seconda secondo zwei zweiter deux dos segunda segundo',
    'three iii tre terza terzo drei dritter trois tres tercera tercero',
    'four iv quattro quarta quarto vier vierter quatre cuatro cuarta',
    'five v cinque quinta quinto cinq cinco',
    'six vi sei sesta sechs seis sexta',
    'seven vii sette settima sieben sept siete septima',
    'eight viii otto ottava acht huit ocho octava',
    'nine ix nove nona neun neuf nueve novena',
    'ten x dieci decima zehn dix diez decima',
  ].flatMap((names, at) => names.split(' ').map((name) => [name, String(at + 1)])),
);

/**
 * The whole title, without the article in front, and with volumes written in one way: "Saga, Vol. 01"
 * and "Saga 1" are the same. Empty when it has no letters or digits.
 */
export function titleKey(title: string): string {
  let text = title;
  if (text.includes(',')) text = text.replace(ARTICLE_LAST, '');
  // "The A.B.C. Murders" and "The ABC Murders".
  if (text.includes('.')) text = text.replace(/(?<=(?:^|[^\p{L}])\p{L})\.(?=\p{L}(?!\p{L}))/gu, '');
  const key = plainText(text).replace(ARTICLE, '').replace(AND, '');
  if (!key.includes(' ')) return key;
  return key
    .replace(VOLUME, (all, count: string | undefined, digits: string | undefined) =>
      digits !== undefined || /^\d/.test(count!) ? (digits ?? count!) : (COUNTS[count!] ?? all),
    )
    .replace(/(?<= )0+(?=\d)/g, '');
}

/** Where a subtitle, a series or a note begins. A point does so only after a word: not in "Mr. Mercedes". */
const BREAK = /\s*[:;([{/|)\]}]+\s*|\s+[-–—]+\s+|(?<=\p{L}{4}|\p{N})\.\s+/u;

/**
 * The first and the last part of a title made of several, as keys: "The Lord of the Rings: The Two
 * Towers" gives "lord of the rings" and "two towers", "Dune (Urania)" gives "dune" and "urania".
 * Either may be the book's own title, so these are for a second try, after `titleKey`.
 */
export function titleParts(title: string): string[] {
  const parts = title
    .split(BREAK)
    .map(titleKey)
    .filter((key) => key.length > 2);
  if (parts.length < 2) return parts.filter((key) => key !== titleKey(title));
  return [...new Set([parts[0]!, parts.at(-1)!])];
}

/** One of the pieces a long title is made of: the title itself, a series, a volume, a note. */
export interface Segment {
  /** As `titleKey` writes it. */
  key: string;
  /** The same without the number of a volume; empty for "Vol. 2". */
  name: string;
  /** The volume it speaks of: 2 in "En llamas 2" and in "Book Two"; null when there is none. */
  number: number | null;
  /** It stood in brackets: hardly ever the title. */
  inBrackets: boolean;
}

const BRACKETS = /[([{]([^()[\]{}]*)[)\]}]/g;
const PIECES = /\s*[:;|/]\s*|\s+[-–—]+\s+|(?<=\p{L}{4}|\p{N})\.\s+/u;
/** Longer numbers are years. */
const ONE_NUMBER = /^(?:(\d{1,3})(?: (.+))?|(.+) (\d{1,3}))$/;

/** "Dune - Tome 3 (Pocket)" has the segments "dune", 3 and, in brackets, "pocket". */
export function titleSegments(title: string): Segment[] {
  const segments: Segment[] = [];
  const add = (text: string, inBrackets: boolean) => {
    for (const piece of text.split(PIECES)) {
      const key = titleKey(piece);
      if (key === '') continue;
      const [, ahead, after, before, behind] = ONE_NUMBER.exec(key) ?? [];
      const digits = ahead ?? behind;
      const name = digits === undefined ? key : (after?.replace(ARTICLE, '') ?? before ?? '');
      segments.push({
        key,
        name,
        number: digits === undefined ? null : Number(digits),
        inBrackets,
      });
    }
  };
  if (!/[([{]/.test(title)) {
    add(title, false);
    return segments;
  }
  let from = 0;
  for (const match of title.matchAll(BRACKETS)) {
    add(title.slice(from, match.index), false);
    add(match[1]!, true);
    from = match.index + match[0].length;
  }
  add(title.slice(from), false);
  return segments;
}

const NOT_A_NAME = /^(?:jr|sr|ii|iii|iv|phd|md|dr|prof|sir|saint|st|san|santa)$/;

interface Name {
  /** Empty when there is only one word. */
  first: string;
  last: string;
}

/** "Tolkien, J. R. R." and "J.R.R. Tolkien" are the same: the last name, and the first of the others. */
function nameOf(text: string): Name | null {
  const comma = /^([^,]+),\s*([^,]+)$/.exec(text);
  const words = plainText(comma ? `${comma[2]} ${comma[1]}` : text)
    .split(' ')
    .filter((word) => word !== '' && !NOT_A_NAME.test(word));
  const last = words.at(-1);
  return last === undefined ? null : { first: words.length > 1 ? words[0]! : '', last };
}

/**
 * What names are looked up by before `similarAuthors` decides: two that are similar share at least
 * one of these keys.
 */
export function nameKeys(author: string): string[] {
  const name = nameOf(author);
  if (name === null) return [];
  const sound = consonants(name.last);
  return [
    name.last,
    ...(sound.length > 2 ? [`~${sound}`] : []),
    ...(name.first.length > 2 ? [`${name.first} ${name.last[0]!}`] : []),
  ];
}

/** What an author is looked up by; `samePerson` then tells those with the same surname apart. */
export const surnameOf = (author: string): string => nameOf(author)?.last ?? '';

const WITHOUT_INITIALS = /(?:^|\s)\p{L}\.?(?=\s|$|\p{L}\.)/gu;

/** The authors of a book, one by one: "Fruttero & Lucentini", "Terry Pratchett, Neil Gaiman". */
export function splitAuthors(authors: string): string[] {
  return authors
    .split(/\s*[;&/|]\s*|\s+(?:and|und|et|y|e)\s+(?=\p{Lu})/u)
    .flatMap((part) => {
      const names = part.split(/\s*,\s*/).filter((name) => name !== '');
      if (names.length !== 2) return names;
      // "Le Guin, Ursula K." is one author: a single word before the comma, or a first name after it.
      const words = (name: string) => name.trim().split(/\s+/).length;
      const reversed =
        words(names[0]!) === 1 || words(names[1]!.replace(WITHOUT_INITIALS, '').trim()) === 1;
      return reversed ? [part] : names;
    })
    .map((name) => name.trim())
    .filter((name) => name !== '');
}

/** The consonants, for names that every language spells its own way: Dostoevskij, Dostoyevsky. */
const consonants = (word: string) =>
  word
    .replace(/tsch|tch|sch|ch|sh|cz|kh/g, 'c')
    .replace(/ph/g, 'f')
    .replace(/w/g, 'v')
    .replace(/[aeiouyjh]/g, '')
    .replace(/(.)\1+/g, '$1');

const soundAlike = (a: string, b: string): boolean =>
  consonants(a).length > 2 && consonants(a) === consonants(b);

/** The first names agree, or one of them is an initial or missing. */
const firstNamesAgree = (a: string, b: string): boolean =>
  a === b ||
  a === '' ||
  b === '' ||
  ((a.length === 1 || b.length === 1) && a[0] === b[0]) ||
  soundAlike(a, b);

/** The same author, whatever they wrote: "J. K. Rowling" and "Joanne Rowling", not "John Rowling". */
export function samePerson(a: string, b: string): boolean {
  const [one, two] = [nameOf(a), nameOf(b)];
  if (one === null || two === null) return false;
  return (
    (one.last === two.last || soundAlike(one.last, two.last)) &&
    firstNamesAgree(one.first, two.first)
  );
}

/** Likely the same author, when the titles are the same already: "Lev Tolstoj" and "Leo Tolstoy". */
function similarName(a: string, b: string): boolean {
  const [one, two] = [nameOf(a), nameOf(b)];
  if (one === null || two === null) return false;
  const initials = one.first === '' || two.first === '' || one.first[0] === two.first[0];
  if (one.last === two.last || soundAlike(one.last, two.last)) return initials;
  // "Anton Čechov" and "Anton Chekhov".
  return one.first.length > 2 && one.first === two.first && one.last[0] === two.last[0];
}

/** Two books of the same title are the same book: an author of the one is likely one of the other. */
export const similarAuthors = (a: string, b: string): boolean => {
  const others = splitAuthors(b);
  return splitAuthors(a).some((name) => others.some((other) => similarName(name, other)));
};
