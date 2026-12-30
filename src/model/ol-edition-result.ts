// Port of lib/model/ol_edition_result.dart
//
// Dart parity: no field is required (missing key or `null` gives null); a value of the wrong type
// throws (see ol-json.ts). Quirks kept on purpose:
// - `physical_format` is mapped only for the exact strings "Hardcover" (hardcover) and
//   "Mass Market Paperback" (paperback); anything else, including "Paperback" and other
//   spellings or types, gives null. It never throws.
// - `Author.name` is never filled (Dart's `Author.fromJson` reads only `key`), so it is always null.
// - `classifications` carries no data (Dart's `Classifications` is an empty class); it only
//   checks that the value is an object.
// - `covers` is `List<int?>`: OpenLibrary sends `-1` and sometimes null entries.
// Bookshelf addition: `subjects`, of which damaged entries are left out.
import { BookFormat } from '../core/constants/enums/enums';
import {
  asObject,
  optInt,
  optNullableIntList,
  optObject,
  optObjectList,
  optStr,
  optStrList,
  stringsIn,
  type JsonObject,
} from './ol-json';

/** Dart `openLibraryEditionResultFromJson`. Throws SyntaxError on invalid JSON. */
export function openLibraryEditionResultFromJson(text: string): OLEditionResult {
  return OLEditionResult.fromJSON(JSON.parse(text) as unknown);
}

/** Dart `Type` of ol_edition_result.dart: a `{key}` reference (languages, works, type). */
export class OLEditionType {
  readonly key: string | null;

  constructor(init: Partial<OLEditionType> = {}) {
    this.key = init.key ?? null;
  }

  static fromJSON(this: void, json: JsonObject): OLEditionType {
    return new OLEditionType({ key: optStr(json, 'key', 'OLEditionType') });
  }
}

/** Dart `Classifications`: an empty class. */
export class OLEditionClassifications {
  static fromJSON(this: void): OLEditionClassifications {
    return new OLEditionClassifications();
  }
}

/** Dart `Author`. */
export class OLEditionAuthor {
  readonly key: string | null;
  /** Always null: Dart never reads it from the JSON. */
  readonly name: string | null = null;

  constructor(init: { key?: string | null } = {}) {
    this.key = init.key ?? null;
  }

  static fromJSON(this: void, json: JsonObject): OLEditionAuthor {
    return new OLEditionAuthor({ key: optStr(json, 'key', 'OLEditionAuthor') });
  }
}

/** Dart `Created` (`{type, value}`), used for `created` and `last_modified`. */
export class OLEditionCreated {
  readonly type: string | null;
  readonly value: string | null;

  constructor(init: Partial<OLEditionCreated> = {}) {
    this.type = init.type ?? null;
    this.value = init.value ?? null;
  }

  static fromJSON(this: void, json: JsonObject): OLEditionCreated {
    const ctx = 'OLEditionCreated';
    return new OLEditionCreated({
      type: optStr(json, 'type', ctx),
      value: optStr(json, 'value', ctx),
    });
  }
}

/** Dart `Identifiers`. */
export class OLEditionIdentifiers {
  readonly goodreads: string[] | null;
  readonly librarything: string[] | null;

  constructor(init: Partial<OLEditionIdentifiers> = {}) {
    this.goodreads = init.goodreads ?? null;
    this.librarything = init.librarything ?? null;
  }

  static fromJSON(this: void, json: JsonObject): OLEditionIdentifiers {
    const ctx = 'OLEditionIdentifiers';
    return new OLEditionIdentifiers({
      goodreads: optStrList(json, 'goodreads', ctx),
      librarything: optStrList(json, 'librarything', ctx),
    });
  }
}

const CTX = 'OLEditionResult';

export class OLEditionResult {
  readonly publishers: string[] | null;
  readonly numberOfPages: number | null;
  readonly isbn10: string[] | null;
  readonly covers: (number | null)[] | null;
  readonly key: string | null;
  readonly authors: OLEditionAuthor[] | null;
  readonly ocaid: string | null;
  readonly contributions: string[] | null;
  readonly languages: OLEditionType[] | null;
  readonly classifications: OLEditionClassifications | null;
  readonly sourceRecords: string[] | null;
  readonly title: string | null;
  readonly subtitle: string | null;
  readonly identifiers: OLEditionIdentifiers | null;
  readonly isbn13: string[] | null;
  readonly localId: string[] | null;
  readonly publishDate: string | null;
  readonly works: OLEditionType[] | null;
  readonly type: OLEditionType | null;
  readonly latestRevision: number | null;
  readonly revision: number | null;
  readonly created: OLEditionCreated | null;
  readonly lastModified: OLEditionCreated | null;
  readonly physicalFormat: BookFormat | null;
  readonly subjects: readonly string[];

  constructor(init: Partial<OLEditionResult> = {}) {
    this.publishers = init.publishers ?? null;
    this.numberOfPages = init.numberOfPages ?? null;
    this.isbn10 = init.isbn10 ?? null;
    this.covers = init.covers ?? null;
    this.key = init.key ?? null;
    this.authors = init.authors ?? null;
    this.ocaid = init.ocaid ?? null;
    this.contributions = init.contributions ?? null;
    this.languages = init.languages ?? null;
    this.classifications = init.classifications ?? null;
    this.sourceRecords = init.sourceRecords ?? null;
    this.title = init.title ?? null;
    this.subtitle = init.subtitle ?? null;
    this.identifiers = init.identifiers ?? null;
    this.isbn13 = init.isbn13 ?? null;
    this.localId = init.localId ?? null;
    this.publishDate = init.publishDate ?? null;
    this.works = init.works ?? null;
    this.type = init.type ?? null;
    this.latestRevision = init.latestRevision ?? null;
    this.revision = init.revision ?? null;
    this.created = init.created ?? null;
    this.lastModified = init.lastModified ?? null;
    this.physicalFormat = init.physicalFormat ?? null;
    this.subjects = init.subjects ?? [];
  }

  static fromJSON(value: unknown): OLEditionResult {
    const json = asObject(value, CTX);
    return new OLEditionResult({
      publishers: optStrList(json, 'publishers', CTX),
      numberOfPages: optInt(json, 'number_of_pages', CTX),
      isbn10: optStrList(json, 'isbn_10', CTX),
      covers: optNullableIntList(json, 'covers', CTX),
      key: optStr(json, 'key', CTX),
      authors: optObjectList(json, 'authors', CTX, OLEditionAuthor.fromJSON),
      ocaid: optStr(json, 'ocaid', CTX),
      contributions: optStrList(json, 'contributions', CTX),
      languages: optObjectList(json, 'languages', CTX, OLEditionType.fromJSON),
      classifications: optObject(json, 'classifications', CTX, OLEditionClassifications.fromJSON),
      sourceRecords: optStrList(json, 'source_records', CTX),
      title: optStr(json, 'title', CTX),
      subtitle: optStr(json, 'subtitle', CTX),
      identifiers: optObject(json, 'identifiers', CTX, OLEditionIdentifiers.fromJSON),
      isbn13: optStrList(json, 'isbn_13', CTX),
      localId: optStrList(json, 'local_id', CTX),
      publishDate: optStr(json, 'publish_date', CTX),
      works: optObjectList(json, 'works', CTX, OLEditionType.fromJSON),
      type: optObject(json, 'type', CTX, OLEditionType.fromJSON),
      latestRevision: optInt(json, 'latest_revision', CTX),
      revision: optInt(json, 'revision', CTX),
      created: optObject(json, 'created', CTX, OLEditionCreated.fromJSON),
      lastModified: optObject(json, 'last_modified', CTX, OLEditionCreated.fromJSON),
      physicalFormat: parsePhysicalFormat(json.physical_format),
      subjects: stringsIn(json.subjects),
    });
  }
}

function parsePhysicalFormat(v: unknown): BookFormat | null {
  if (v === 'Hardcover') return BookFormat.hardcover;
  if (v === 'Mass Market Paperback') return BookFormat.paperback;
  return null;
}
