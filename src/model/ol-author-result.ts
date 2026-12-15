// Port of lib/model/ol_author_result.dart
//
// Dart parity: only `name` and `key` are parsed (the API's `bio` and everything else are
// ignored); both are optional, and a non-string value throws (see ol-json.ts).
import { asObject, optStr } from './ol-json';

/** Dart `openLibraryAuthorResultFromJson`. Throws SyntaxError on invalid JSON. */
export function openLibraryAuthorResultFromJson(text: string): OLAuthorResult {
  return OLAuthorResult.fromJSON(JSON.parse(text) as unknown);
}

export class OLAuthorResult {
  readonly name: string | null;
  readonly key: string | null;

  constructor(init: Partial<OLAuthorResult> = {}) {
    this.name = init.name ?? null;
    this.key = init.key ?? null;
  }

  static fromJSON(value: unknown): OLAuthorResult {
    const ctx = 'OLAuthorResult';
    const json = asObject(value, ctx);
    return new OLAuthorResult({
      name: optStr(json, 'name', ctx),
      key: optStr(json, 'key', ctx),
    });
  }
}
