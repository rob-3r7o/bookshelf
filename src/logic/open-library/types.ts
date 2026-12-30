// Shared types of the Open Library client logic (plans/phase-3.md contract 5).
import type { BookFormat } from '../../core/constants/enums/book-format';
import type { BookStatus } from '../../core/constants/enums/book-status';
import type { Book } from '../../model/book';
import type { Genre } from '../../model/discover/genres';
import {
  OpenLibraryService,
  type ServiceFailure,
  type RequestOptions,
} from '../../resources/open-library-service';

/** What a new book starts from: the list in context, the user's defaults and the clock. */
export interface NewBookDefaults {
  status: BookStatus;
  bookFormat: BookFormat;
  /** Default tags (`DefaultBookTagsStore`); joined with the tag separator, null when empty. */
  tags: readonly string[];
  clock: () => number;
}

/** A mapped book plus the two downloads the form runs after it opens (decision 6). */
export interface OlPrefill {
  book: Book;
  /** Open Library cover id (`b/id/<id>-L.jpg`); null when there is no usable cover. */
  coverId: number | null;
  /** Work id `OL…W` (description download); null when unknown. */
  work: string | null;
  /** What is known of its genres before the work is asked for. */
  genres?: readonly Genre[];
}

/** Common inputs of the network functions. Everything is abortable through `signal`. */
export interface OlDeps {
  /** Defaults to one shared service (it looks `fetch` up at call time). */
  service?: OpenLibraryService;
  signal?: AbortSignal;
}

/** The `error` variant of every result union. */
export interface OlFailure {
  kind: 'error';
  reason: ServiceFailure;
  /** True for a network failure (`reason === 'network'`): the device is probably offline. */
  offline: boolean;
}

export function olFailure(reason: ServiceFailure): OlFailure {
  return { kind: 'error', reason, offline: reason === 'network' };
}

const sharedService = new OpenLibraryService();

export function serviceOf(deps: OlDeps | undefined): OpenLibraryService {
  return deps?.service ?? sharedService;
}

export function requestOptions(deps: OlDeps | undefined): RequestOptions {
  return deps?.signal ? { signal: deps.signal } : {};
}
