// Port of lib/resources/open_library_service.dart
//
// Same URLs and result semantics as Dart, with `fetch` instead of `package:http`:
// - URLs are built by string interpolation and then normalised like `Uri.parse` does (see
//   dart-uri.ts): the search term is NOT encoded by the caller, so `&`, `+` and `%XX` in it keep their
//   URL meaning, spaces and non-ASCII are percent-encoded, and `#` cuts the rest of the URL off.
// - `getEdition` calls `/books/<OLID>.json` instead of Dart's `/works/<OLID>.json` (Phase 0: the
//   `/works/<M>` redirect has no CORS headers; `/books/` answers directly).
// - `getResults`, `getEdition` and `getWork` do not look at the status code: the body is parsed and
//   throws (bad JSON, missing `docs`...) like Dart. `getEditionByISBN` and `getAuthor` return null
//   unless the final status is 200. `getCover` returns null for bodies under 500 bytes and for ANY
//   error, including timeout and abort.
// - Timeout and abort (additions, Dart's `get` has neither): every request has a timeout
//   (default 30 s) and an optional caller `AbortSignal`. Where Dart does not catch (everything but
//   `getCover`) a timeout or abort rejects with a `DOMException` named `AbortError`; the timer also
//   covers reading the body. Other network failures reject with fetch's own error.
// - Response bodies are decoded as UTF-8 (OpenLibrary sends `application/json` without charset and
//   escapes non-ASCII characters anyway).
// - Deviation (hardening): a URL whose origin differs from the service's own (e.g. an author key
//   like `@host/x` coming from API data) is refused instead of requested.
import { OLSearchType } from '../core/constants/enums/enums';
import { OLAuthorResult, openLibraryAuthorResultFromJson } from '../model/ol-author-result';
import { OLEditionResult, openLibraryEditionResultFromJson } from '../model/ol-edition-result';
import { OLSearchResult, openLibrarySearchResultFromJson } from '../model/ol-search-result';
import { OLWorkResult, openLibraryWorkResultFromJson } from '../model/ol-work-result';
import { dartUriRequestUrl } from './dart-uri';

export const OPEN_LIBRARY_BASE_URL = 'https://openlibrary.org';
export const OPEN_LIBRARY_COVERS_BASE_URL = 'https://covers.openlibrary.org';

export const DEFAULT_TIMEOUT_MS = 30_000;

/** Below this many bytes a cover response is taken to be "no cover" (Dart: `< 500`). */
const MIN_COVER_BYTES = 500;

const MODE_PARAM = '&mode=everything';
const FIELDS_PARAM =
  '&fields=key,title,subtitle,author_key,author_name,editions,number_of_pages_median,first_publish_year,isbn,edition_key,cover_edition_key,cover_i';

export interface OpenLibraryServiceOptions {
  /** Injectable for tests; defaults to the global `fetch` (looked up at call time). */
  fetch?: typeof fetch;
  /** Per-request timeout in ms, covering the body; default 30 s. */
  timeoutMs?: number;
}

export interface RequestOptions {
  /** Aborts the request; the call then rejects with an `AbortError` (`getCover`: resolves null). */
  signal?: AbortSignal;
}

export interface GetResultsParams {
  query: string;
  offset: number;
  limit: number;
  searchType: OLSearchType;
}

/** Dart `searchTypeParam`: anything but title/author/isbn (also `openlibraryId`) searches `q`. */
export function searchTypeParam(searchType: OLSearchType): string {
  switch (searchType) {
    case OLSearchType.author:
      return 'author';
    case OLSearchType.title:
      return 'title';
    case OLSearchType.isbn:
      return 'isbn';
    default:
      return 'q';
  }
}

/** The URL Dart's `getResults` requests (before the HTTP client adds anything). */
export function buildSearchUrl({ query, offset, limit, searchType }: GetResultsParams): string {
  return dartUriRequestUrl(
    `${OPEN_LIBRARY_BASE_URL}/search.json?${searchTypeParam(searchType)}=${query}` +
      `&limit=${limit}&offset=${offset}${MODE_PARAM}${FIELDS_PARAM}`,
  );
}

export function buildEditionUrl(edition: string): string {
  return dartUriRequestUrl(`${OPEN_LIBRARY_BASE_URL}/books/${edition}.json`);
}

/** Dart: `'$baseUrl/$work.json'`; `work` is a key like `/works/OL27482W`, hence the `//`. */
export function buildWorkUrl(work: string): string {
  return dartUriRequestUrl(`${OPEN_LIBRARY_BASE_URL}/${work}.json`);
}

export function buildCoverUrl(isbn: string): string {
  return dartUriRequestUrl(`${OPEN_LIBRARY_COVERS_BASE_URL}/b/isbn/${isbn}-L.jpg`);
}

export function buildEditionByIsbnUrl(isbn: string): string {
  return dartUriRequestUrl(`${OPEN_LIBRARY_BASE_URL}/isbn/${isbn}.json`);
}

/** Dart: `'$baseUrl$key.json'`; `key` is like `/authors/OL26320A`. */
export function buildAuthorUrl(key: string): string {
  return dartUriRequestUrl(`${OPEN_LIBRARY_BASE_URL}${key}.json`);
}

function abortError(message: string): DOMException {
  return new DOMException(message, 'AbortError');
}

export class OpenLibraryService {
  static readonly baseUrl = OPEN_LIBRARY_BASE_URL;
  static readonly coversBaseUrl = OPEN_LIBRARY_COVERS_BASE_URL;

  private readonly fetchFn: typeof fetch;
  private readonly timeoutMs: number;

  constructor(options: OpenLibraryServiceOptions = {}) {
    this.fetchFn = options.fetch ?? ((input, init) => globalThis.fetch(input, init));
    this.timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  }

  async getResults(params: GetResultsParams, options?: RequestOptions): Promise<OLSearchResult> {
    const text = await this.getText(buildSearchUrl(params), options);
    return openLibrarySearchResultFromJson(text.body);
  }

  /** Fetches `/books/<OLID>.json` (Dart: `/works/<OLID>.json`, see the file header). */
  async getEdition(edition: string, options?: RequestOptions): Promise<OLEditionResult> {
    const text = await this.getText(buildEditionUrl(edition), options);
    return openLibraryEditionResultFromJson(text.body);
  }

  /** `work` is the work key, e.g. `/works/OL27482W`. */
  async getWork(work: string, options?: RequestOptions): Promise<OLWorkResult> {
    const text = await this.getText(buildWorkUrl(work), options);
    return openLibraryWorkResultFromJson(text.body);
  }

  /** Cover bytes, or null when there is none (under 500 bytes) or on any error, abort included. */
  async getCover(isbn: string, options?: RequestOptions): Promise<Uint8Array | null> {
    try {
      const bytes = await this.request(
        buildCoverUrl(isbn),
        OPEN_LIBRARY_COVERS_BASE_URL,
        options,
        async (r) => new Uint8Array(await r.arrayBuffer()),
      );
      if (bytes.length < MIN_COVER_BYTES) return null;
      return bytes;
    } catch {
      return null;
    }
  }

  /** The edition for an ISBN (`/isbn/<isbn>.json`, redirect followed), null unless status 200. */
  async getEditionByISBN(
    { isbn }: { isbn: string },
    options?: RequestOptions,
  ): Promise<OLEditionResult | null> {
    const res = await this.getText(buildEditionByIsbnUrl(isbn), options);
    return res.status === 200 ? openLibraryEditionResultFromJson(res.body) : null;
  }

  /** `key` is the author key, e.g. `/authors/OL26320A`. Null unless status 200. */
  async getAuthor(
    { key }: { key: string },
    options?: RequestOptions,
  ): Promise<OLAuthorResult | null> {
    const res = await this.getText(buildAuthorUrl(key), options);
    return res.status === 200 ? openLibraryAuthorResultFromJson(res.body) : null;
  }

  private getText(
    url: string,
    options: RequestOptions | undefined,
  ): Promise<{ status: number; body: string }> {
    return this.request(url, OPEN_LIBRARY_BASE_URL, options, async (r) => ({
      status: r.status,
      body: await r.text(),
    }));
  }

  /**
   * One GET with timeout and abort. `read` consumes the response inside the timeout window.
   * Resolves/rejects as soon as the signal fires even if `fetch` ignores it.
   */
  private async request<T>(
    url: string,
    allowedOrigin: string,
    options: RequestOptions | undefined,
    read: (response: Response) => Promise<T>,
  ): Promise<T> {
    if (new URL(url).origin !== new URL(allowedOrigin).origin) {
      throw new Error(`Refusing to request ${url}: not on ${allowedOrigin}`);
    }
    const external = options?.signal;
    if (external?.aborted) throw abortError('The request was aborted');

    const controller = new AbortController();
    let message = 'The request was aborted';
    let rejectAborted: (e: DOMException) => void = () => {};
    const aborted = new Promise<never>((_, reject) => {
      rejectAborted = reject;
    });
    const abort = (msg: string) => {
      if (controller.signal.aborted) return;
      message = msg;
      controller.abort();
      rejectAborted(abortError(msg));
    };
    const timer = setTimeout(
      () => abort(`The request timed out after ${this.timeoutMs} ms`),
      this.timeoutMs,
    );
    const onExternalAbort = () => abort('The request was aborted');
    external?.addEventListener('abort', onExternalAbort, { once: true });

    const work = (async () => read(await this.fetchFn(url, { signal: controller.signal })))();
    // Avoid an unhandled rejection when `aborted` wins the race and `work` fails later.
    work.catch(() => {});
    try {
      return await Promise.race([work, aborted]);
    } catch (e) {
      if (controller.signal.aborted) throw abortError(message);
      throw e;
    } finally {
      clearTimeout(timer);
      external?.removeEventListener('abort', onExternalAbort);
    }
  }
}
