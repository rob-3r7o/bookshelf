// Dart `String` helpers whose semantics differ from JavaScript's.

// Dart `String.trim()` removes Unicode White_Space and U+FEFF: U+0009-000D, U+0020, U+0085,
// U+00A0, U+1680, U+2000-200A, U+2028, U+2029, U+202F, U+205F, U+3000, U+FEFF. (JavaScript's
// `trim()` differs only in not removing U+0085.)
const WS =
  '\\u0009-\\u000d\\u0020\\u0085\\u00a0\\u1680\\u2000-\\u200a\\u2028\\u2029\\u202f\\u205f\\u3000\\ufeff';
const TRIM = new RegExp(`^[${WS}]+|[${WS}]+$`, 'g');

/** Dart `String.trim()`. */
export function dartTrim(s: string): string {
  return s.replace(TRIM, '');
}
