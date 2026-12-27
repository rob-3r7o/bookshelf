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
//
// Service hardening (plans/phase-3.md contract 5): the `tryGet…` methods are the ones new code
// uses. They never throw; they return `{ok: true, value} | {ok: false, reason}` with the status
// kept (404/410 not-found, 429/403 throttled, 5xx server, other non-200 bad-data), network
// failures as `network`, timeouts as `timeout`, caller aborts as `aborted` and parse/shape errors
// as `bad-data`. Their search URL is built with `URLSearchParams`, so `&`, `+` and `#` in a query
// are sent literally (Dart's interpolation let them change the request).
import { OLSearchType } from '../core/constants/enums/enums';
import { OLAuthorResult, openLibraryAuthorResultFromJson } from '../model/ol-author-result';
import { OLEditionResult, openLibraryEditionResultFromJson } from '../model/ol-edition-result';
import { OLSearchResult, openLibrarySearchResultFromJson } from '../model/ol-search-result';
import { OLWorkResult, openLibraryWorkResultFromJson } from '../model/ol-work-result';
import {
  openLibraryWorkEditionsPageFromJson,
  type OLWorkEditionsPage,
} from '../model/ol-work-editions-page';
import { dartUriRequestUrl } from './dart-uri';
import { authorIdFromKey, editionIdFromKey, workIdFromKey } from './open-library-ids';
import { MAX_COVER_BYTES, readLimited } from './read-limited';

export const OPEN_LIBRARY_BASE_URL = 'https://openlibrary.org';
export const OPEN_LIBRARY_COVERS_BASE_URL = 'https://covers.openlibrary.org';

export const DEFAULT_TIMEOUT_MS = 30_000;

/** Below this many bytes a cover response is taken to be "no cover" (Dart: `< 500`). */
const MIN_COVER_BYTES = 500;

/** A host learns nothing of the reader but the address asked for. */
const QUIET_REQUEST = { credentials: 'omit', referrerPolicy: 'no-referrer' } as const;

const SEARCH_FIELDS =
  'key,title,subtitle,author_key,author_name,editions,number_of_pages_median,first_publish_year,isbn,edition_key,cover_edition_key,cover_i';
const MODE_PARAM = '&mode=everything';
const FIELDS_PARAM = `&fields=${SEARCH_FIELDS}`;

/** Why a status-preserving request failed (contract 5). */
export type ServiceFailure =
  'not-found' | 'throttled' | 'server' | 'network' | 'timeout' | 'aborted' | 'bad-data';

export type ServiceResult<T> = { ok: true; value: T } | { ok: false; reason: ServiceFailure };

/** A cover response that passed the status check; content validation is the caller's. */
export interface CoverImageResponse {
  bytes: Uint8Array;
  /** The `Content-Type` header, null when absent. */
  contentType: string | null;
}

export interface OpenLibraryServiceOptions {
  /** Injectable for tests; defaults to the global `fetch` (looked up at call time). */
  fetch?: typeof fetch;
  /** Per-request timeout in ms, covering the body; default 30 s. */
  timeoutMs?: number;
}

export interface RequestOptions {
  /** Aborts the request; the call then rejects with an `AbortError` (`getCover`: resolves null). */
  signal?: AbortSignal;
  /** No cookies and no referrer. Always so for pictures and for every host but openlibrary.org. */
  quiet?: boolean;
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

/**
 * Like `buildSearchUrl`, but the query is encoded with `URLSearchParams` (space as `+`, `&`, `#`
 * and `+` percent-encoded), so it can't change the other parameters. Same order and `fields`.
 */
export function buildSafeSearchUrl({ query, offset, limit, searchType }: GetResultsParams): string {
  const params = new URLSearchParams();
  params.set(searchTypeParam(searchType), query);
  params.set('limit', String(Math.max(1, Math.trunc(limit))));
  params.set('offset', String(Math.max(0, Math.trunc(offset))));
  params.set('mode', 'everything');
  // The field list is a constant; its commas stay literal.
  return `${OPEN_LIBRARY_BASE_URL}/search.json?${params.toString()}&fields=${SEARCH_FIELDS}`;
}

/** `/works/<OL…W>/editions.json?limit=&offset=` (`workId` must be a valid id). */
export function buildWorkEditionsUrl(workId: string, offset: number, limit: number): string {
  return dartUriRequestUrl(
    `${OPEN_LIBRARY_BASE_URL}/works/${workId}/editions.json` +
      `?limit=${Math.max(1, Math.trunc(limit))}&offset=${Math.max(0, Math.trunc(offset))}`,
  );
}

/** `https://covers.openlibrary.org/b/id/<id>-L.jpg` (`id` must be a positive integer). */
export function buildCoverByIdUrl(id: number): string {
  return `${OPEN_LIBRARY_COVERS_BASE_URL}/b/id/${Math.trunc(id)}-L.jpg`;
}

/** By edition id (`OL…M`): unlike ISBNs, not counted by Open Library's limit. */
export function buildCoverByEditionUrl(edition: string): string {
  return `${OPEN_LIBRARY_COVERS_BASE_URL}/b/olid/${encodeURIComponent(edition)}-L.jpg`;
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

/** The request ran out of time. Still a DOMException named `AbortError` (see the file header). */
export class RequestTimeoutError extends DOMException {
  constructor(message: string) {
    super(message, 'AbortError');
  }
}

/** A URL on another origin was refused before any request was made. */
export class RefusedUrlError extends Error {}

function abortError(message: string, timedOut = false): DOMException {
  return timedOut ? new RequestTimeoutError(message) : new DOMException(message, 'AbortError');
}

/** HTTP status → failure; null for 200. */
function statusFailure(status: number): ServiceFailure | null {
  if (status === 200) return null;
  if (status === 404 || status === 410) return 'not-found';
  if (status === 429 || status === 403) return 'throttled';
  if (status >= 500) return 'server';
  return 'bad-data';
}

function thrownFailure(e: unknown): ServiceFailure {
  if (e instanceof RequestTimeoutError) return 'timeout';
  if (e instanceof RefusedUrlError) return 'bad-data';
  if (e instanceof DOMException && e.name === 'AbortError') return 'aborted';
  return 'network';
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
        { ...options, quiet: true },
        (r, signal) => readLimited(r, MAX_COVER_BYTES, signal),
      );
      if (bytes === null || bytes.length < MIN_COVER_BYTES) return null;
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

  // ---- Status-preserving variants (never throw) ---------------------------------------------

  /** One page of search results; the query is sent literally (`buildSafeSearchUrl`). */
  tryGetResults(
    params: GetResultsParams,
    options?: RequestOptions,
  ): Promise<ServiceResult<OLSearchResult>> {
    return this.tryJson(buildSafeSearchUrl(params), options, openLibrarySearchResultFromJson);
  }

  /** `/books/<OL…M>.json`; `edition` is an id or key, an invalid one is `not-found`. */
  tryGetEdition(
    edition: string,
    options?: RequestOptions,
  ): Promise<ServiceResult<OLEditionResult>> {
    const id = editionIdFromKey(edition);
    if (id === null) return Promise.resolve({ ok: false, reason: 'not-found' });
    return this.tryJson(buildEditionUrl(id), options, openLibraryEditionResultFromJson);
  }

  /** `/works/<OL…W>.json`; `work` is an id or key, an invalid one is `not-found`. */
  tryGetWork(work: string, options?: RequestOptions): Promise<ServiceResult<OLWorkResult>> {
    const id = workIdFromKey(work);
    if (id === null) return Promise.resolve({ ok: false, reason: 'not-found' });
    return this.tryJson(
      `${OPEN_LIBRARY_BASE_URL}/works/${id}.json`,
      options,
      openLibraryWorkResultFromJson,
    );
  }

  /** `/isbn/<isbn>.json` (redirect followed); `isbn` must already be normalised. */
  tryGetEditionByISBN(
    isbn: string,
    options?: RequestOptions,
  ): Promise<ServiceResult<OLEditionResult>> {
    return this.tryJson(buildEditionByIsbnUrl(isbn), options, openLibraryEditionResultFromJson);
  }

  /** `/authors/<OL…A>.json`; `author` is an id or key, an invalid one is `not-found`. */
  tryGetAuthor(author: string, options?: RequestOptions): Promise<ServiceResult<OLAuthorResult>> {
    const id = authorIdFromKey(author);
    if (id === null) return Promise.resolve({ ok: false, reason: 'not-found' });
    return this.tryJson(
      `${OPEN_LIBRARY_BASE_URL}/authors/${id}.json`,
      options,
      openLibraryAuthorResultFromJson,
    );
  }

  /** One page of `/works/<OL…W>/editions.json`; `work` is an id or key. */
  tryGetWorkEditions(
    work: string,
    offset: number,
    limit: number,
    options?: RequestOptions,
  ): Promise<ServiceResult<OLWorkEditionsPage>> {
    const id = workIdFromKey(work);
    if (id === null) return Promise.resolve({ ok: false, reason: 'not-found' });
    return this.tryJson(
      buildWorkEditionsUrl(id, offset, limit),
      options,
      openLibraryWorkEditionsPageFromJson,
    );
  }

  /**
   * Cover bytes from a covers URL (`buildCoverByIdUrl`, `buildCoverUrl`); status 200 only.
   * `origin` is another cover host: Apple's pictures and the shops'. A picture over 15 MB is
   * `bad-data`.
   */
  async tryGetCoverImage(
    url: string,
    options?: RequestOptions,
    origin = OPEN_LIBRARY_COVERS_BASE_URL,
  ): Promise<ServiceResult<CoverImageResponse>> {
    let res: { status: number; contentType: string | null; bytes: Uint8Array | null };
    try {
      // Quiet whatever the host: a pasted address may be one of openlibrary.org.
      res = await this.request(url, origin, { ...options, quiet: true }, async (r, signal) => ({
        status: r.status,
        contentType: r.headers.get('content-type'),
        bytes: r.status === 200 ? await readLimited(r, MAX_COVER_BYTES, signal) : new Uint8Array(0),
      }));
    } catch (e) {
      return { ok: false, reason: thrownFailure(e) };
    }
    const failure = statusFailure(res.status);
    if (failure !== null) return { ok: false, reason: failure };
    if (res.bytes === null) return { ok: false, reason: 'bad-data' };
    return { ok: true, value: { bytes: res.bytes, contentType: res.contentType } };
  }

  /** A status-preserving request for JSON; also for Apple's lookup, on its own `origin`. */
  async tryJson<T>(
    url: string,
    options: RequestOptions | undefined,
    parse: (body: string) => T,
    origin?: string,
  ): Promise<ServiceResult<T>> {
    let res: { status: number; body: string };
    try {
      res = await this.getText(url, options, origin);
    } catch (e) {
      return { ok: false, reason: thrownFailure(e) };
    }
    const failure = statusFailure(res.status);
    if (failure !== null) return { ok: false, reason: failure };
    try {
      return { ok: true, value: parse(res.body) };
    } catch {
      return { ok: false, reason: 'bad-data' };
    }
  }

  private getText(
    url: string,
    options: RequestOptions | undefined,
    origin = OPEN_LIBRARY_BASE_URL,
  ): Promise<{ status: number; body: string }> {
    return this.request(url, origin, options, async (r) => ({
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
    read: (response: Response, signal: AbortSignal) => Promise<T>,
  ): Promise<T> {
    if (new URL(url).origin !== new URL(allowedOrigin).origin) {
      throw new RefusedUrlError(`Refusing to request ${url}: not on ${allowedOrigin}`);
    }
    const external = options?.signal;
    if (external?.aborted) throw abortError('The request was aborted');

    const controller = new AbortController();
    let message = 'The request was aborted';
    let rejectAborted: (e: DOMException) => void = () => {};
    const aborted = new Promise<never>((_, reject) => {
      rejectAborted = reject;
    });
    let timedOut = false;
    const abort = (msg: string, timeout = false) => {
      if (controller.signal.aborted) return;
      message = msg;
      timedOut = timeout;
      controller.abort();
      rejectAborted(abortError(msg, timeout));
    };
    const timer = setTimeout(
      () => abort(`The request timed out after ${this.timeoutMs} ms`, true),
      this.timeoutMs,
    );
    const onExternalAbort = () => abort('The request was aborted');
    external?.addEventListener('abort', onExternalAbort, { once: true });

    const quiet = options?.quiet === true || allowedOrigin !== OPEN_LIBRARY_BASE_URL;
    const init = { signal: controller.signal, ...(quiet ? QUIET_REQUEST : {}) };
    const work = (async () => {
      const response = await this.fetchFn(url, init);
      return read(response, controller.signal);
    })();
    // Avoid an unhandled rejection when `aborted` wins the race and `work` fails later.
    work.catch(() => {});
    try {
      return await Promise.race([work, aborted]);
    } catch (e) {
      if (controller.signal.aborted) throw abortError(message, timedOut);
      throw e;
    } finally {
      clearTimeout(timer);
      external?.removeEventListener('abort', onExternalAbort);
    }
  }
}
