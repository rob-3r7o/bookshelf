// Shared by the online cover search (no Dart counterpart: lib/ui/search_covers_screen/ asks
// DuckDuckGo, which a web page may not read): the shops asked by ISBN, the searches by words, and
// what the dialog shows of them.
import type { CoverTarget, DownloadedCover } from '../open-library/download-cover';
import type { OlFailure } from '../open-library/types';

/** Asked by ISBN, in this order; their answer is the picture itself. */
export const SHOPS = ['amazon', 'penguin', 'casadellibro'] as const;
export type Shop = (typeof SHOPS)[number];

/** Asked by words; their answer is a list. */
export const TEXT_SOURCES = ['apple', 'openlibrary'] as const;
export type TextSource = (typeof TEXT_SOURCES)[number];

export type CoverSource = Shop | TextSource;

export type ShopAnswer =
  | {
      kind: 'found';
      cover: DownloadedCover;
      /** False when it could not be ruled out that this is the shop's "no cover" picture. */
      sure: boolean;
    }
  | { kind: 'not-found' }
  | OlFailure;

/** A cover of this very ISBN. Its bytes are here: choosing it asks nothing again. */
export interface ShopHit {
  kind: 'shop';
  /** Unique within one search. */
  key: string;
  source: Shop;
  cover: DownloadedCover;
}

/** A book found by words, often another edition. */
export interface TextHit {
  kind: 'text';
  key: string;
  source: TextSource;
  title: string;
  author: string;
  /** What `downloadCover` gets the full picture with. */
  target: CoverTarget;
  /** Address of a small picture, built only from a checked id or path on a fixed host. */
  thumb: string;
}

export type CoverHit = ShopHit | TextHit;

/** `skipped`: nothing to ask it with (no ISBN; Amazon and a 979 number; no words). */
export type SourceState = 'idle' | 'loading' | 'done' | 'failed' | 'skipped';

export interface CoverSearchState {
  /** The words of the current search; null before the first. */
  query: string | null;
  sources: Readonly<Record<CoverSource, SourceState>>;
  /** By ISBN first, then Apple and Open Library in turn; what comes late goes to the end. */
  hits: readonly CoverHit[];
  /** Any source still loading. */
  searching: boolean;
  /** Every source that was asked has failed. */
  failure: OlFailure | null;
  /** Aborts the search before it. Words that are an ISBN are searched as one. */
  search(words: string): void;
  /** The same search again. */
  retry(): void;
  /** Aborts everything; the store is not used afterwards. */
  close(): void;
}

export interface CoverSearchOptions {
  /** The book's own ISBN, as the form has it. */
  isbn: string | null;
  /** Two letters, for Apple's shop. */
  country: string;
}

/** The search engines whose picture search can be opened in a new tab. */
export const WEB_ENGINES = ['duckduckgo', 'google', 'bing'] as const;
export type WebEngine = (typeof WEB_ENGINES)[number];

/** Stored on the device, not in backups. */
export interface CoverSearchPrefs {
  /** The notice about what is sent to whom has been agreed to for good. */
  noticeSeen: boolean;
  engine: WebEngine;
  /** "Download missing covers" asks the shops too, after Open Library had none. */
  shopsForMissing: boolean;
}

/** What "Paste cover" found. */
export type ClipboardCover =
  | { kind: 'image'; blob: Blob }
  /** `address`: an address whose site does not let a web page read the picture. */
  | { kind: 'none'; why: 'empty' | 'refused' | 'unsupported' | 'address' };
