import type { Correction, NameScope, Suggestion } from './names-index';

export type NamesRequest =
  | { call: number; method: 'suggest'; text: string; scope: NameScope; most: number }
  | { call: number; method: 'correct'; text: string; scope: NameScope };

/** First of all: the language of the titles, and whether the list may be downloaded. */
export interface NamesStart {
  language: string;
  mayDownload: boolean;
}

export interface NamesResponse {
  call: number;
  result: Suggestion[] | Correction | null;
}
