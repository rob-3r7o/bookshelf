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
      .replace(/[ßæœøđðþłı]/g, (letter) => LETTERS[letter]!);
  return plain.replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
}

const ARTICLE =
  /^(?:the|an?|der|die|das|ein|eine|il|lo|la|i|gli|le|un|uno|una|l|el|los|las|unos|unas|les|une|des) (?=.)/;

/** The whole title, without the article in front. Empty when it has no letters or digits. */
export const titleKey = (title: string): string => plainText(title).replace(ARTICLE, '');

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
