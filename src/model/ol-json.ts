// Shared readers for the OpenLibrary models (ol-*.ts). Not a Dart file: it centralises what Dart
// gets for free from typed assignment of `dynamic` JSON values.
//
// Wrong types: Dart assigns `json["x"]` to a typed field (`String?`, `int?`, `List<String>?`...)
// and throws a TypeError when the runtime type does not fit; a missing key or `null` gives
// null. We do the same, throwing an Error naming the model and the field, like src/model/book.ts.
// Documented deviation: JSON numbers have no int/double distinction in JavaScript, so `1.0`
// counts as an int (Dart's `json.decode` would give a double and throw); `1.5` throws in both.

export type JsonObject = Record<string, unknown>;

function describe(v: unknown): string {
  if (v === null) return 'null';
  if (Array.isArray(v)) return 'an array';
  return `a ${typeof v}`;
}

function fail(ctx: string, key: string, expected: string, got: unknown): never {
  throw new Error(`${ctx}: field "${key}" must be ${expected}, got ${describe(got)}`);
}

/** A decoded JSON object (Dart `Map<String, dynamic>`); anything else throws. */
export function asObject(v: unknown, ctx: string): JsonObject {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) {
    throw new Error(`${ctx}: expected a JSON object, got ${describe(v)}`);
  }
  return v as JsonObject;
}

export function optStr(json: JsonObject, key: string, ctx: string): string | null {
  const v = json[key];
  if (v === null || v === undefined) return null;
  if (typeof v !== 'string') fail(ctx, key, 'a string or null', v);
  return v;
}

export function optInt(json: JsonObject, key: string, ctx: string): number | null {
  const v = json[key];
  if (v === null || v === undefined) return null;
  if (!Number.isInteger(v)) fail(ctx, key, 'an integer or null', v);
  return v as number;
}

export function optBool(json: JsonObject, key: string, ctx: string): boolean | null {
  const v = json[key];
  if (v === null || v === undefined) return null;
  if (typeof v !== 'boolean') fail(ctx, key, 'a boolean or null', v);
  return v;
}

/** Dart `json[key].toDouble()`: any JSON number is fine, other types throw. */
export function optDouble(json: JsonObject, key: string, ctx: string): number | null {
  const v = json[key];
  if (v === null || v === undefined) return null;
  if (typeof v !== 'number') fail(ctx, key, 'a number or null', v);
  return v;
}

/** `List<String>.from(json[key].map((x) => x))`: a list of non-null strings or null. */
export function optStrList(json: JsonObject, key: string, ctx: string): string[] | null {
  const v = json[key];
  if (v === null || v === undefined) return null;
  if (!Array.isArray(v)) fail(ctx, key, 'an array of strings or null', v);
  for (const x of v as unknown[]) {
    if (typeof x !== 'string') fail(ctx, key, 'an array of strings', x);
  }
  return [...(v as string[])];
}

/** For what the app can do without: whatever is no string is left out, and nothing throws. */
export const stringsIn = (value: unknown): string[] =>
  Array.isArray(value) ? value.filter((x): x is string => typeof x === 'string') : [];

/** `List<int>.from(...)`: a list of non-null ints or null. */
export function optIntList(json: JsonObject, key: string, ctx: string): number[] | null {
  const v = json[key];
  if (v === null || v === undefined) return null;
  if (!Array.isArray(v)) fail(ctx, key, 'an array of integers or null', v);
  for (const x of v as unknown[]) {
    if (!Number.isInteger(x)) fail(ctx, key, 'an array of integers', x);
  }
  return [...(v as number[])];
}

/** `List<int?>.from(...)`: a list of ints or nulls (OpenLibrary cover ids can be `-1`). */
export function optNullableIntList(
  json: JsonObject,
  key: string,
  ctx: string,
): (number | null)[] | null {
  const v = json[key];
  if (v === null || v === undefined) return null;
  if (!Array.isArray(v)) fail(ctx, key, 'an array of integers or nulls', v);
  for (const x of v as unknown[]) {
    if (x !== null && !Number.isInteger(x)) fail(ctx, key, 'an array of integers or nulls', x);
  }
  return [...(v as (number | null)[])];
}

/** A nested object parsed by `parse` (Dart `Foo.fromJson(json[key])`), or null. */
export function optObject<T>(
  json: JsonObject,
  key: string,
  ctx: string,
  parse: (o: JsonObject) => T,
): T | null {
  const v = json[key];
  if (v === null || v === undefined) return null;
  if (typeof v !== 'object' || Array.isArray(v)) fail(ctx, key, 'an object or null', v);
  return parse(v as JsonObject);
}

/** `List<Foo>.from(json[key].map((x) => Foo.fromJson(x)))`; every element must be an object. */
export function optObjectList<T>(
  json: JsonObject,
  key: string,
  ctx: string,
  parse: (o: JsonObject) => T,
): T[] | null {
  const v = json[key];
  if (v === null || v === undefined) return null;
  if (!Array.isArray(v)) fail(ctx, key, 'an array of objects or null', v);
  return (v as unknown[]).map((x) => {
    if (typeof x !== 'object' || x === null || Array.isArray(x)) {
      fail(ctx, key, 'an array of objects', x);
    }
    return parse(x as JsonObject);
  });
}

/**
 * Dart `EnumValues.map[json[key]]`: a known string gives the enum value; an unknown value (of
 * any type) gives null, it never throws.
 */
export function parseEnum<T extends string>(
  json: JsonObject,
  key: string,
  values: Readonly<Record<string, T>>,
): T | null {
  const v = json[key];
  if (typeof v !== 'string') return null;
  return Object.hasOwn(values, v) ? (values[v] as T) : null;
}
