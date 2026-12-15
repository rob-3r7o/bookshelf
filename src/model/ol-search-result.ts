// Port of lib/model/ol_search_result.dart
//
// Dart parity: only `docs` is required (`json["docs"].map(...)` throws when it is absent or not a
// list); every other field is optional and a missing key or `null` gives null. A value of the
// wrong type throws, as Dart's typed assignment does (see ol-json.ts). `type` and `ebook_access`
// go through Dart's `EnumValues` map, so unknown values give null instead of throwing.
import {
  asObject,
  optBool,
  optDouble,
  optInt,
  optIntList,
  optObjectList,
  optStr,
  optStrList,
  parseEnum,
  type JsonObject,
} from './ol-json';

/** Dart `enum Type { work }` of the search doc. */
export const OLSearchDocType = { work: 'work' } as const;
export type OLSearchDocType = (typeof OLSearchDocType)[keyof typeof OLSearchDocType];

/** Dart `enum EbookAccess`; values are the API strings (`no_ebook` is Dart's `noEbook`). */
export const EbookAccess = {
  borrowable: 'borrowable',
  noEbook: 'no_ebook',
  public: 'public',
  printdisabled: 'printdisabled',
} as const;
export type EbookAccess = (typeof EbookAccess)[keyof typeof EbookAccess];

const docTypeValues: Readonly<Record<string, OLSearchDocType>> = { work: OLSearchDocType.work };
const ebookAccessValues: Readonly<Record<string, EbookAccess>> = {
  borrowable: EbookAccess.borrowable,
  no_ebook: EbookAccess.noEbook,
  printdisabled: EbookAccess.printdisabled,
  public: EbookAccess.public,
};

/** Dart `openLibrarySearchResultFromJson`. Throws SyntaxError on invalid JSON. */
export function openLibrarySearchResultFromJson(text: string): OLSearchResult {
  return OLSearchResult.fromJSON(JSON.parse(text) as unknown);
}

export class OLSearchResult {
  readonly numFound: number | null;
  readonly start: number | null;
  readonly numFoundExact: boolean | null;
  readonly docs: OLSearchResultDoc[];
  /** JSON key `num_found`. */
  readonly openLibrarySearchResultNumFound: number | null;
  readonly q: string | null;
  /** `dynamic` in Dart: kept as decoded (the API sends a number or null). */
  readonly offset: unknown;

  constructor(init: Partial<OLSearchResult> & { docs: OLSearchResultDoc[] }) {
    this.numFound = init.numFound ?? null;
    this.start = init.start ?? null;
    this.numFoundExact = init.numFoundExact ?? null;
    this.docs = init.docs;
    this.openLibrarySearchResultNumFound = init.openLibrarySearchResultNumFound ?? null;
    this.q = init.q ?? null;
    this.offset = init.offset ?? null;
  }

  static fromJSON(value: unknown): OLSearchResult {
    const ctx = 'OLSearchResult';
    const json = asObject(value, ctx);
    const docs = optObjectList(json, 'docs', ctx, OLSearchResultDoc.fromJSON);
    // Dart: `json["docs"].map(...)` on null throws NoSuchMethodError.
    if (docs === null) throw new Error(`${ctx}: required field "docs" is missing`);
    return new OLSearchResult({
      numFound: optInt(json, 'numFound', ctx),
      start: optInt(json, 'start', ctx),
      numFoundExact: optBool(json, 'numFoundExact', ctx),
      docs,
      openLibrarySearchResultNumFound: optInt(json, 'num_found', ctx),
      q: optStr(json, 'q', ctx),
      offset: json.offset ?? null,
    });
  }
}

const CTX = 'OLSearchResultDoc';

export class OLSearchResultDoc {
  readonly key: string | null;
  readonly type: OLSearchDocType | null;
  readonly seed: string[] | null;
  readonly title: string | null;
  readonly titleSuggest: string | null;
  readonly editionCount: number | null;
  readonly editionKey: string[] | null;
  readonly publishDate: string[] | null;
  readonly publishYear: number[] | null;
  readonly firstPublishYear: number | null;
  readonly medianPages: number | null;
  readonly lccn: string[] | null;
  readonly publishPlace: string[] | null;
  readonly oclc: string[] | null;
  readonly contributor: string[] | null;
  readonly lcc: string[] | null;
  readonly ddc: string[] | null;
  readonly isbn: string[] | null;
  readonly lastModifiedI: number | null;
  readonly ebookCountI: number | null;
  readonly ebookAccess: EbookAccess | null;
  readonly hasFulltext: boolean | null;
  readonly publicScanB: boolean | null;
  readonly ia: string[] | null;
  readonly iaCollection: string[] | null;
  readonly iaCollectionS: string | null;
  readonly lendingEditionS: string | null;
  readonly lendingIdentifierS: string | null;
  readonly printdisabledS: string | null;
  readonly coverEditionKey: string | null;
  readonly coverI: number | null;
  readonly firstSentence: string[] | null;
  readonly publisher: string[] | null;
  readonly language: string[] | null;
  readonly authorKey: string[] | null;
  readonly authorName: string[] | null;
  readonly authorAlternativeName: string[] | null;
  readonly person: string[] | null;
  readonly place: string[] | null;
  readonly subject: string[] | null;
  readonly idAlibrisId: string[] | null;
  readonly idAmazon: string[] | null;
  readonly idBodleianOxfordUniversity: string[] | null;
  readonly idDepsitoLegal: string[] | null;
  readonly idGoodreads: string[] | null;
  readonly idGoogle: string[] | null;
  readonly idHathiTrust: string[] | null;
  readonly idLibrarything: string[] | null;
  readonly idPaperbackSwap: string[] | null;
  readonly idWikidata: string[] | null;
  readonly idYakaboo: string[] | null;
  readonly iaLoadedId: string[] | null;
  readonly iaBoxId: string[] | null;
  readonly publisherFacet: string[] | null;
  readonly personKey: string[] | null;
  readonly placeKey: string[] | null;
  readonly personFacet: string[] | null;
  readonly subjectFacet: string[] | null;
  readonly version: number | null;
  readonly placeFacet: string[] | null;
  readonly lccSort: string | null;
  readonly authorFacet: string[] | null;
  readonly subjectKey: string[] | null;
  readonly ddcSort: string | null;
  readonly idAmazonCaAsin: string[] | null;
  readonly idAmazonCoUkAsin: string[] | null;
  readonly idAmazonDeAsin: string[] | null;
  readonly idAmazonItAsin: string[] | null;
  readonly idCanadianNationalLibraryArchive: string[] | null;
  readonly idOverdrive: string[] | null;
  readonly idAbebooksDe: string[] | null;
  readonly idBritishLibrary: string[] | null;
  readonly idBritishNationalBibliography: string[] | null;
  readonly time: string[] | null;
  readonly timeFacet: string[] | null;
  readonly timeKey: string[] | null;
  readonly subtitle: string | null;
  constructor(init: Partial<OLSearchResultDoc> = {}) {
    this.key = init.key ?? null;
    this.type = init.type ?? null;
    this.seed = init.seed ?? null;
    this.title = init.title ?? null;
    this.titleSuggest = init.titleSuggest ?? null;
    this.editionCount = init.editionCount ?? null;
    this.editionKey = init.editionKey ?? null;
    this.publishDate = init.publishDate ?? null;
    this.publishYear = init.publishYear ?? null;
    this.firstPublishYear = init.firstPublishYear ?? null;
    this.medianPages = init.medianPages ?? null;
    this.lccn = init.lccn ?? null;
    this.publishPlace = init.publishPlace ?? null;
    this.oclc = init.oclc ?? null;
    this.contributor = init.contributor ?? null;
    this.lcc = init.lcc ?? null;
    this.ddc = init.ddc ?? null;
    this.isbn = init.isbn ?? null;
    this.lastModifiedI = init.lastModifiedI ?? null;
    this.ebookCountI = init.ebookCountI ?? null;
    this.ebookAccess = init.ebookAccess ?? null;
    this.hasFulltext = init.hasFulltext ?? null;
    this.publicScanB = init.publicScanB ?? null;
    this.ia = init.ia ?? null;
    this.iaCollection = init.iaCollection ?? null;
    this.iaCollectionS = init.iaCollectionS ?? null;
    this.lendingEditionS = init.lendingEditionS ?? null;
    this.lendingIdentifierS = init.lendingIdentifierS ?? null;
    this.printdisabledS = init.printdisabledS ?? null;
    this.coverEditionKey = init.coverEditionKey ?? null;
    this.coverI = init.coverI ?? null;
    this.firstSentence = init.firstSentence ?? null;
    this.publisher = init.publisher ?? null;
    this.language = init.language ?? null;
    this.authorKey = init.authorKey ?? null;
    this.authorName = init.authorName ?? null;
    this.authorAlternativeName = init.authorAlternativeName ?? null;
    this.person = init.person ?? null;
    this.place = init.place ?? null;
    this.subject = init.subject ?? null;
    this.idAlibrisId = init.idAlibrisId ?? null;
    this.idAmazon = init.idAmazon ?? null;
    this.idBodleianOxfordUniversity = init.idBodleianOxfordUniversity ?? null;
    this.idDepsitoLegal = init.idDepsitoLegal ?? null;
    this.idGoodreads = init.idGoodreads ?? null;
    this.idGoogle = init.idGoogle ?? null;
    this.idHathiTrust = init.idHathiTrust ?? null;
    this.idLibrarything = init.idLibrarything ?? null;
    this.idPaperbackSwap = init.idPaperbackSwap ?? null;
    this.idWikidata = init.idWikidata ?? null;
    this.idYakaboo = init.idYakaboo ?? null;
    this.iaLoadedId = init.iaLoadedId ?? null;
    this.iaBoxId = init.iaBoxId ?? null;
    this.publisherFacet = init.publisherFacet ?? null;
    this.personKey = init.personKey ?? null;
    this.placeKey = init.placeKey ?? null;
    this.personFacet = init.personFacet ?? null;
    this.subjectFacet = init.subjectFacet ?? null;
    this.version = init.version ?? null;
    this.placeFacet = init.placeFacet ?? null;
    this.lccSort = init.lccSort ?? null;
    this.authorFacet = init.authorFacet ?? null;
    this.subjectKey = init.subjectKey ?? null;
    this.ddcSort = init.ddcSort ?? null;
    this.idAmazonCaAsin = init.idAmazonCaAsin ?? null;
    this.idAmazonCoUkAsin = init.idAmazonCoUkAsin ?? null;
    this.idAmazonDeAsin = init.idAmazonDeAsin ?? null;
    this.idAmazonItAsin = init.idAmazonItAsin ?? null;
    this.idCanadianNationalLibraryArchive = init.idCanadianNationalLibraryArchive ?? null;
    this.idOverdrive = init.idOverdrive ?? null;
    this.idAbebooksDe = init.idAbebooksDe ?? null;
    this.idBritishLibrary = init.idBritishLibrary ?? null;
    this.idBritishNationalBibliography = init.idBritishNationalBibliography ?? null;
    this.time = init.time ?? null;
    this.timeFacet = init.timeFacet ?? null;
    this.timeKey = init.timeKey ?? null;
    this.subtitle = init.subtitle ?? null;
  }

  static fromJSON(this: void, value: unknown): OLSearchResultDoc {
    const json: JsonObject = asObject(value, CTX);
    return new OLSearchResultDoc({
      key: optStr(json, 'key', CTX),
      type: parseEnum(json, 'type', docTypeValues),
      seed: optStrList(json, 'seed', CTX),
      title: optStr(json, 'title', CTX),
      titleSuggest: optStr(json, 'title_suggest', CTX),
      editionCount: optInt(json, 'edition_count', CTX),
      editionKey: optStrList(json, 'edition_key', CTX),
      publishDate: optStrList(json, 'publish_date', CTX),
      publishYear: optIntList(json, 'publish_year', CTX),
      firstPublishYear: optInt(json, 'first_publish_year', CTX),
      medianPages: optInt(json, 'number_of_pages_median', CTX),
      lccn: optStrList(json, 'lccn', CTX),
      publishPlace: optStrList(json, 'publish_place', CTX),
      oclc: optStrList(json, 'oclc', CTX),
      contributor: optStrList(json, 'contributor', CTX),
      lcc: optStrList(json, 'lcc', CTX),
      ddc: optStrList(json, 'ddc', CTX),
      isbn: optStrList(json, 'isbn', CTX),
      lastModifiedI: optInt(json, 'last_modified_i', CTX),
      ebookCountI: optInt(json, 'ebook_count_i', CTX),
      ebookAccess: parseEnum(json, 'ebook_access', ebookAccessValues),
      hasFulltext: optBool(json, 'has_fulltext', CTX),
      publicScanB: optBool(json, 'public_scan_b', CTX),
      ia: optStrList(json, 'ia', CTX),
      iaCollection: optStrList(json, 'ia_collection', CTX),
      iaCollectionS: optStr(json, 'ia_collection_s', CTX),
      lendingEditionS: optStr(json, 'lending_edition_s', CTX),
      lendingIdentifierS: optStr(json, 'lending_identifier_s', CTX),
      printdisabledS: optStr(json, 'printdisabled_s', CTX),
      coverEditionKey: optStr(json, 'cover_edition_key', CTX),
      coverI: optInt(json, 'cover_i', CTX),
      firstSentence: optStrList(json, 'first_sentence', CTX),
      publisher: optStrList(json, 'publisher', CTX),
      language: optStrList(json, 'language', CTX),
      authorKey: optStrList(json, 'author_key', CTX),
      authorName: optStrList(json, 'author_name', CTX),
      authorAlternativeName: optStrList(json, 'author_alternative_name', CTX),
      person: optStrList(json, 'person', CTX),
      place: optStrList(json, 'place', CTX),
      subject: optStrList(json, 'subject', CTX),
      idAlibrisId: optStrList(json, 'id_alibris_id', CTX),
      idAmazon: optStrList(json, 'id_amazon', CTX),
      idBodleianOxfordUniversity: optStrList(json, 'id_bodleian__oxford_university', CTX),
      idDepsitoLegal: optStrList(json, 'id_depósito_legal', CTX),
      idGoodreads: optStrList(json, 'id_goodreads', CTX),
      idGoogle: optStrList(json, 'id_google', CTX),
      idHathiTrust: optStrList(json, 'id_hathi_trust', CTX),
      idLibrarything: optStrList(json, 'id_librarything', CTX),
      idPaperbackSwap: optStrList(json, 'id_paperback_swap', CTX),
      idWikidata: optStrList(json, 'id_wikidata', CTX),
      idYakaboo: optStrList(json, 'id_yakaboo', CTX),
      iaLoadedId: optStrList(json, 'ia_loaded_id', CTX),
      iaBoxId: optStrList(json, 'ia_box_id', CTX),
      publisherFacet: optStrList(json, 'publisher_facet', CTX),
      personKey: optStrList(json, 'person_key', CTX),
      placeKey: optStrList(json, 'place_key', CTX),
      personFacet: optStrList(json, 'person_facet', CTX),
      subjectFacet: optStrList(json, 'subject_facet', CTX),
      version: optDouble(json, '_version_', CTX),
      placeFacet: optStrList(json, 'place_facet', CTX),
      lccSort: optStr(json, 'lcc_sort', CTX),
      authorFacet: optStrList(json, 'author_facet', CTX),
      subjectKey: optStrList(json, 'subject_key', CTX),
      ddcSort: optStr(json, 'ddc_sort', CTX),
      idAmazonCaAsin: optStrList(json, 'id_amazon_ca_asin', CTX),
      idAmazonCoUkAsin: optStrList(json, 'id_amazon_co_uk_asin', CTX),
      idAmazonDeAsin: optStrList(json, 'id_amazon_de_asin', CTX),
      idAmazonItAsin: optStrList(json, 'id_amazon_it_asin', CTX),
      idCanadianNationalLibraryArchive: optStrList(
        json,
        'id_canadian_national_library_archive',
        CTX,
      ),
      idOverdrive: optStrList(json, 'id_overdrive', CTX),
      idAbebooksDe: optStrList(json, 'id_abebooks_de', CTX),
      idBritishLibrary: optStrList(json, 'id_british_library', CTX),
      idBritishNationalBibliography: optStrList(json, 'id_british_national_bibliography', CTX),
      time: optStrList(json, 'time', CTX),
      timeFacet: optStrList(json, 'time_facet', CTX),
      timeKey: optStrList(json, 'time_key', CTX),
      subtitle: optStr(json, 'subtitle', CTX),
    });
  }
}
