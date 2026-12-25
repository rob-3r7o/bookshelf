// What the title of a book that only the chart has says about its place in a series: nothing else
// knows it. "Reborn as a Space Mercenary (Light Novel) Vol. 17" is not a book to begin with.
import { COUNTS, titleKey, titleParts, VOLUME_WORDS } from '../../../model/discover/text-key.ts';

export interface Volume {
  readonly number: number;
  /** What the series may be called, as `titleKey` writes it: the title may name several things. */
  readonly names: readonly string[];
}
export interface TitleVolumes {
  /** A word says that the number is one of a volume. If not, it may be part of the title: "Catch-22". */
  readonly isSure: boolean;
  readonly volumes: readonly Volume[];
}

/** "Vol. 17", "Book Two", "#6", "nº 03/06". Of "Books 1-3" the first number. */
const marked = (words: string) =>
  new RegExp(
    `(?:(?<![\\p{L}\\p{N}])(?:${words})(?!\\p{L})[\\s.#]*|#\\s?|(?<!\\p{L})n\\.?[º°]\\s?(?=0\\d|\\d+/\\d))(\\d{1,3}|[a-z]+)(?![\\p{L}\\p{N}])`,
    'giu',
  );
const MARKED = marked(`${VOLUME_WORDS}|volumen|books|parts|bände|libri|tomi|tomos|tomes|livres`);
/** "Black Clover T18", as the French write it. Elsewhere a T4 is something else. */
const MARKED_FRENCH = marked(`${VOLUME_WORDS}|tomes|livres|t`);

const BRACKETS = /[([{]([^()[\]{}]*)[)\]}]/g;
/** "(La asistenta 3)", "(Rosa Kaninchen-Trilogie, 1)" */
const NAME_AND_NUMBER = /^(.*\p{L}.*?)[\s,]+(\d{1,3})$/u;
const NUMBER = /^\d{1,3}$/;
/** What else stands in brackets with a number behind it. */
const NO_SERIES = /(?:^| )(?:top|ed|edition|edizione|edicion|auflage|ausgabe|version|ages?)$/;
const OF = /^\s*(?:of|in|de|del|della|di|von|der|des|du)\s+(.+)$/iu;
/** "Le cronache di Narnia - 2. Il leone": a piece that is nothing but the number. */
const NUMBER_ALONE = /^(.*\p{L})\s+[-–—]\s+(\d{1,2})(?:\.\s|\s+[-–—]\s)/u;
/** "Asterix 18", "Percy Jackson 4: Die Schlacht um das Labyrinth" */
const PIECE = /\s*[:;|]\s*|\s+[-–—]+\s+|(?<=\p{L}{4}|\p{N})\.\s+/u;

const namesOf = (text: string): string[] => [
  ...new Set([titleKey(text), ...titleParts(text)].filter((name) => /\p{L}/u.test(name))),
];

export function volumesInTitle(title: string, isFrench: boolean): TitleVolumes {
  const inBrackets = [...title.matchAll(BRACKETS)].map(([, text]) => text!);
  const outside = title.replace(BRACKETS, ' ');
  const sure = (volumes: Volume[]): TitleVolumes => ({ isSure: true, volumes });

  const said = [outside, ...inBrackets].flatMap((text) =>
    [...text.matchAll(isFrench ? MARKED_FRENCH : MARKED)].flatMap((match): Volume[] => {
      const count = match[1]!.toLowerCase();
      const number = Number(COUNTS[count] ?? count);
      if (Number.isNaN(number)) return [];
      const before = namesOf(text.slice(0, match.index));
      const after = OF.exec(text.slice(match.index + match[0].length))?.[1];
      const names = before.length > 0 ? before : namesOf(after ?? outside);
      return [{ number, names }];
    }),
  );
  if (said.length > 0) return sure(said);

  const series = inBrackets.flatMap((text): Volume[] => {
    if (NUMBER.test(text)) return [{ number: Number(text), names: namesOf(outside) }];
    const [, name, number] = NAME_AND_NUMBER.exec(text) ?? [];
    if (name === undefined || NO_SERIES.test(titleKey(name))) return [];
    return [{ number: Number(number), names: namesOf(name) }];
  });
  if (series.length > 0) return sure(series);

  const [, name, alone] = NUMBER_ALONE.exec(outside) ?? [];
  if (name !== undefined) return sure([{ number: Number(alone), names: namesOf(name) }]);

  const perhaps = outside.split(PIECE).flatMap((piece): Volume[] => {
    const [, before, number] = /^(.+) (\d{1,3})$/.exec(titleKey(piece)) ?? [];
    return before === undefined || !/\p{L}/u.test(before)
      ? []
      : [{ number: Number(number), names: [before] }];
  });
  return { isSure: false, volumes: perhaps };
}

export const sharesName = (one: readonly string[], other: readonly string[]): boolean =>
  one.some((name) => other.includes(name));
