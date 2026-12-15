// Dart number parsing and rounding as the Dart VM does it (sdk/lib/_internal/vm/lib/double_patch.dart,
// sdk/lib/core/int.dart docs), for the CSV importers.

// Dart's String whitespace (used by double.parse to trim): U+0009-000D, U+0020, U+0085, U+00A0,
// U+1680, U+2000-200A, U+2028, U+2029, U+202F, U+205F, U+3000, U+FEFF.
const WS =
  '\\u0009-\\u000d\\u0020\\u0085\\u00a0\\u1680\\u2000-\\u200a\\u2028\\u2029\\u202f\\u205f\\u3000\\ufeff';
const TRIM = new RegExp(`^[${WS}]+|[${WS}]+$`, 'g');
const DOUBLE = /^[+-]?(?:Infinity|NaN|(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?)$/;
const INT = /^[+-]?(?:\d+|0[xX][0-9a-fA-F]+)$/;
const INT64_MAX = (1n << 63n) - 1n;
const UINT64_MAX = (1n << 64n) - 1n;
const MAX_SAFE = BigInt(Number.MAX_SAFE_INTEGER);
const MIN_SAFE = BigInt(Number.MIN_SAFE_INTEGER);

/**
 * Dart `double.tryParse`: surrounding whitespace is ignored; accepts `3.14`, `.5`, `5.`, `1e3`,
 * `+1`, `Infinity`, `NaN` (also signed); rejects hex, thousands separators and empty strings.
 */
export function dartDoubleTryParse(source: string): number | null {
  const s = source.replace(TRIM, '');
  if (!DOUBLE.test(s)) return null;
  return Number(s.replace(/^\+/, ''));
}

/**
 * Dart `int.tryParse` (radix 10): optional sign and decimal digits, or `0x` hex digits; no
 * surrounding whitespace allowed. Hex literals are unsigned 64-bit and wrap to signed, like Dart.
 *
 * Deviation (precision policy): Dart's `int` is 64-bit, ours is a JS number, which is exact only
 * up to 2^53 - 1. A value outside Number.MIN_SAFE_INTEGER..Number.MAX_SAFE_INTEGER is treated as
 * unparseable (null) instead of being silently rounded, so a page count of 9007199254740993 never
 * becomes 9007199254740992. Callers therefore handle it like any other invalid number: importers
 * that use `tryParse` semantics store null, those that port `int.parse` throw and skip the row.
 * Values beyond int64 are null in Dart too.
 */
export function dartIntTryParse(source: string): number | null {
  if (!INT.test(source)) return null;
  const negative = source.startsWith('-');
  const digits = source.replace(/^[+-]/, '');
  const hex = /^0[xX]/.test(digits);
  const magnitude = BigInt(digits);
  let value = negative ? -magnitude : magnitude;
  if (hex) {
    if (magnitude > UINT64_MAX) return null;
    value = BigInt.asIntN(64, value);
  } else if (value > INT64_MAX || value < -INT64_MAX - 1n) {
    return null;
  }
  if (value > MAX_SAFE || value < MIN_SAFE) return null;
  return Number(value);
}

/**
 * Dart `double.round()`: half away from zero, as an int. Throws for NaN and infinity like Dart's
 * `UnsupportedError`.
 */
export function dartRound(x: number): number {
  if (!Number.isFinite(x))
    throw new Error(`Unsupported operation: ${x} cannot be converted to int`);
  const r = Math.sign(x) * Math.round(Math.abs(x));
  return r === 0 ? 0 : r;
}

/** Dart `double.toString()` for finite values: integers print with a trailing `.0`. */
export function dartDoubleToString(x: number): string {
  if (Number.isNaN(x)) return 'NaN';
  if (!Number.isFinite(x)) return x < 0 ? '-Infinity' : 'Infinity';
  if (Object.is(x, -0)) return '-0.0';
  const s = String(x);
  return /[.e]/.test(s) ? s : `${s}.0`;
}
