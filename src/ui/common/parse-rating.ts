// What a reader types as a rating. Only whole numbers: a rating is in tenths of a star.

/** The value of a decimal digit of any script: each script has its ten in one run, from zero. */
function digitValue(digit: string): string {
  const code = digit.codePointAt(0)!;
  let zero = code;
  while (/\p{Nd}/u.test(String.fromCodePoint(zero - 1))) zero--;
  return String((code - zero) % 10);
}

/** Digits of any script and either decimal mark, as "3.7". */
const plain = (typed: string): string =>
  typed
    .trim()
    .replace(/\p{Nd}/gu, digitValue)
    .replace(/[,\u066b]/, '.');

/**
 * Tenths from 1 to 50; null for an empty field, undefined for text that is no rating. At most one
 * decimal: "4", "3,7", ".7". Nothing is rounded or cut to fit: "37" is not 5.
 */
export function parseRating(typed: string): number | null | undefined {
  const text = plain(typed);
  if (text === '') return null;
  const parts = /^(\d?)(?:\.(\d?))?$/.exec(text);
  if (!parts) return undefined;
  const tenths = Number(parts[1]) * 10 + Number(parts[2] ?? '');
  return tenths >= 1 && tenths <= 50 ? tenths : undefined;
}

/** Not a rating yet, and one more key may make it one: "0", "0.", ",". */
export const isUnfinished = (typed: string): boolean => /^0?\.?$/.test(plain(typed));
