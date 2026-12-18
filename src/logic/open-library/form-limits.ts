// The add form's input limits (`book-form.tsx` `maxLength` props and `yearOnly`), used to validate
// prefill values that come from the address bar. Keep in step with the form.

export const FORM_LIMITS = {
  title: 255,
  subtitle: 255,
  author: 255,
  publisher: 255,
  isbn: 20,
  olid: 20,
  /** `maxLength` of the pages field: digits. */
  pagesDigits: 10,
  /** The year field is `-?\d{0,4}`. */
  yearDigits: 4,
  /** `Constants.maxLongTextLength` (description, review, notes). */
  description: 50000,
} as const;

// C0 and C1 controls, line/paragraph separators.
const CONTROL = /[\p{Cc}\u2028\u2029]/u;
const CONTROL_G = /[\p{Cc}\u2028\u2029]/gu;
// A surrogate that is not part of a pair.
const LONE_SURROGATE = /[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/;
const LONE_SURROGATE_G = new RegExp(LONE_SURROGATE.source, 'g');

/** True when `value` is a non-blank single-line string within `max` UTF-16 units. */
export function isValidText(value: string, max: number): boolean {
  return (
    value.length <= max &&
    value.trim() !== '' &&
    !CONTROL.test(value) &&
    !LONE_SURROGATE.test(value)
  );
}

/** Producer side: controls become spaces, lone surrogates U+FFFD, then trimmed. */
export function cleanText(value: string): string {
  return value.replace(CONTROL_G, ' ').replace(LONE_SURROGATE_G, '\ufffd').trim();
}

/** Producer side: cleaned and cut to `max` (never inside a surrogate pair); '' when blank. */
export function clipText(value: string, max: number): string {
  const clean = cleanText(value);
  if (clean.length <= max) return clean;
  let cut = clean.slice(0, max);
  const last = cut.charCodeAt(cut.length - 1);
  if (last >= 0xd800 && last <= 0xdbff) cut = cut.slice(0, -1);
  return cut.trim();
}
