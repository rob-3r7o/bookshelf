// Port of lib/model/ol_work_result.dart
//
// Dart parity: no field is required. `description` may be a string or a `{type, value}` object
// (the object's `value` is used). Dart assigns the result to `String?`, so a description that is
// an object without a string `value` (Dart then falls back to the object itself), an array or a
// number throws; we throw as well, with a message naming the field.
// `authors` must be an array of objects; entries whose `author` is not an object or has no `key`
// are skipped, a non-string `author.key` throws. An entry that is not an object throws.
//
// Bookshelf additions (Dart does not parse them; plans/phase-3.md decision 4): `title` and
// `first_publish_date`, used as the fallback context of the editions screen when it is opened
// without the search card's parameters. Both are optional strings (a wrong type throws).
// `subjects`, for the genres a new book starts with (plans/genres.md): damaged ones are left out.
import { asObject, optStr, stringsIn, type JsonObject } from './ol-json';

/** Dart `openLibraryWorkResultFromJson`. Throws SyntaxError on invalid JSON. */
export function openLibraryWorkResultFromJson(text: string): OLWorkResult {
  return OLWorkResult.fromJSON(JSON.parse(text) as unknown);
}

function isObject(v: unknown): v is JsonObject {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

export class OLWorkResult {
  readonly description: string | null;
  readonly authorKeys: string[] | null;
  /** Bookshelf addition: the work's `title`. */
  readonly title: string | null;
  /** Bookshelf addition: `first_publish_date`, free text such as "January 1938". */
  readonly firstPublishDate: string | null;
  /** Bookshelf addition: `subjects`; empty when there are none. */
  readonly subjects: readonly string[];

  constructor(init: Partial<OLWorkResult> = {}) {
    this.description = init.description ?? null;
    this.authorKeys = init.authorKeys ?? null;
    this.title = init.title ?? null;
    this.firstPublishDate = init.firstPublishDate ?? null;
    this.subjects = init.subjects ?? [];
  }

  static fromJSON(value: unknown): OLWorkResult {
    const ctx = 'OLWorkResult';
    const json = asObject(value, ctx);
    return new OLWorkResult({
      description: parseDescription(json.description),
      authorKeys: parseAuthorKeys(json.authors),
      title: optStr(json, 'title', ctx),
      firstPublishDate: optStr(json, 'first_publish_date', ctx),
      subjects: stringsIn(json.subjects),
    });
  }
}

function parseDescription(raw: unknown): string | null {
  // Dart: `raw is Map ? (raw["value"] ?? raw) : raw`
  const value = isObject(raw) ? (raw.value ?? raw) : raw;
  if (value === null || value === undefined) return null;
  if (typeof value !== 'string') {
    throw new Error('OLWorkResult: field "description" must be a string or a {type, value} object');
  }
  return value;
}

function parseAuthorKeys(raw: unknown): string[] | null {
  if (raw === null || raw === undefined) return null;
  if (!Array.isArray(raw))
    throw new Error('OLWorkResult: field "authors" must be an array or null');
  const keys: string[] = [];
  for (const entry of raw as unknown[]) {
    if (!isObject(entry))
      throw new Error('OLWorkResult: every entry of "authors" must be an object');
    const author = entry.author;
    if (!isObject(author) || author.key === null || author.key === undefined) continue;
    if (typeof author.key !== 'string') {
      throw new Error('OLWorkResult: "authors[].author.key" must be a string');
    }
    keys.push(author.key);
  }
  return keys;
}
