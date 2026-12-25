// Open Library can be edited by anybody, the catalogue is made every month, and nobody reads it before
// it is online. What must never be shown to a reader is found here. No Dart counterpart.
import { plainText, similarAuthors, titleKey } from '../../src/model/discover/text-key.ts';
import { CHECKED } from './by-hand.ts';
import type { Work } from './work-doc.ts';

/**
 * Words of hate that stand in no subject and no name for a good reason, in the five languages. Whole
 * words, for `plainText`: "Nigerian", the French "nègre" of older subjects and Pino Aprile's "Terroni"
 * are none of them.
 */
const SLURS =
  /\b(?:n+i+g{2,}(?:e+r+|a+)[sz]*|sand ?niggers?|faggots?|kikes?|spics|gooks?|wetbacks?|trann(?:y|ies)|ragheads?|towelheads?|negracci[oa]?|froci[oa]?|schwuchteln?|judensau|bougnoules?|youpins?|maricon(?:es)?|sudacas?|negratas?|heil hitler|white power)\b/;

/** Sexual violence and crude words. There are serious books with each of them in the title. */
const CRUDE =
  /\b(?:rap(?:e|es|ed|ing|er|ers|ist|ists)|stupr\w+|vergewaltig\w+|viols?|violeurs?|violacion(?:es)?|violador(?:es)?|incest\w*|molest\w*|pa?edophil\w*|\w*fuck\w*|\w*shit\w*|cunts?|pussy|whores?|sluts?|porno?\w*|cazz[oi]\w*|puttan\w+|merda|fick(?:en|t|er)?|fotzen?|schlampen?|huren?|scheiss\w*|arschloch\w*|putains?|salopes?|encul\w+|merde|putas?|cono|joder|mierda|chinga\w*|blowjobs?|assholes?|stronz\w+)\b/;

export const hasSlur = (text: string): boolean => SLURS.test(plainText(text));
export const isCrude = (text: string): boolean => CRUDE.test(plainText(text));

/** A long word of letters and digits by turns, or a letter four times in a row; "HHhH" is a book. */
export function isMash(text: string): boolean {
  return text.split(/[^\p{L}\p{N}]+/u).some((word) => {
    if (/^[ivxlcm]+$/i.test(word)) return false;
    if (/(\p{L})\1{3}/iu.test(word) && new Set(word.toLowerCase()).size > 1) return true;
    return word.length >= 9 && (word.match(/\p{L}(?=\p{N})|\p{N}(?=\p{L})/gu)?.length ?? 0) >= 3;
  });
}

/** "9137126385"; "1984" and "4 3 2 1" are titles. */
export const isIsbn = (text: string): boolean =>
  /^(?:\d{9}[\dx]|\d{13})$/i.test(text.replace(/[\s-]/g, ''));

/**
 * Whether a text of Open Library or Wikidata may be shown as a title. `title`: the English one; the
 * translation of Conrad's has the same word in it.
 */
export const isFit = (text: string, title = ''): boolean =>
  (!hasSlur(text) || hasSlur(title)) && !isMash(text) && !isIsbn(text);

const NUDE =
  /\b(?:nudes?|nudity|naked|akt|aktfoto\w*|aktphoto\w*|nudo|nudi|desnudos?)\b|\bphotographies? de nus?\b/;
const EROTIC_PHOTOS = /\b(?:erotic photograph\w*|erotische fotogra\w*|photography erotic)\b/;
const PHOTOS = /photo|foto/;
const YOUNG =
  /\b(?:child|children|boys?|girls?|youths?|teenagers?|adolescen\w*|kinder|knaben|madchen|jugend\w*|jungling\w*|bambin[aei]|ragazz[aei]|enfants?|garcons?|filles?|ninos?|ninas?|muchach[ao]s?)\b/;

/**
 * Nude photographs, by a title or a subject that says both; painting and novels are not meant. With
 * children or youths it is enough that the words stand anywhere.
 */
export function isNudePhotography({ title, subtitle, subjects }: Work): boolean {
  const texts = [`${title} ${subtitle}`, ...subjects].map(plainText);
  const has = (pattern: RegExp) => texts.some((text) => pattern.test(text));
  if (texts.some((text) => EROTIC_PHOTOS.test(text) || (NUDE.test(text) && PHOTOS.test(text))))
    return true;
  return has(NUDE) && has(PHOTOS) && has(YOUNG);
}

/** Whether somebody has seen that the book is real, and the work is still about it. */
export function isChecked({ id, title, authors }: Work): boolean {
  const known = CHECKED.get(id);
  return (
    known !== undefined &&
    titleKey(title) === titleKey(known[0]) &&
    authors.some(({ name }) => similarAuthors(name, known[1]))
  );
}

/** With so many editions or readers a book is not somebody's joke. */
const SURE_EDITIONS = 5;
const SURE_READERS = 500;

/**
 * Whether abuse speaks against a work. In a subject or a name a slur is enough. In a title it may be a
 * serious book, "The Rape of the Lock" or Conrad's: then something else has to speak for it.
 */
export function isAbuse(work: Work, isKnownWriter = false): boolean {
  const { title, subtitle, authors, subjects, editions, readers, wikidata } = work;
  const full = `${title} ${subtitle}`;
  if (authors.some(({ name }) => hasSlur(name) || /\bthe (?:rap(?:er|ist)|nazi)\b/i.test(name)))
    return true;
  // The subject "The Nigger of the Narcissus (Conrad)" says no more than the title.
  if (!hasSlur(title) && subjects.some(hasSlur)) return true;
  if (!hasSlur(full) && !isCrude(full) && !isMash(title)) return false;
  if (!hasSlur(full) && isChecked(work)) return false;
  return !wikidata && editions < SURE_EDITIONS && readers < SURE_READERS && !isKnownWriter;
}
