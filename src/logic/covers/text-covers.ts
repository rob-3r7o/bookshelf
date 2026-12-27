// Covers found by words: Apple Books and Open Library (no Dart counterpart).
import type { OlDeps, OlFailure } from '../open-library/types';
import type { TextHit } from './types';

export type TextAnswer = { kind: 'found'; hits: TextHit[] } | OlFailure;

export interface TextDeps extends OlDeps {
  fetch?: typeof fetch;
}

export function appleCovers(text: string, country: string, deps?: TextDeps): Promise<TextAnswer> {
  throw new Error(`not built yet: ${text} ${country} ${String(deps?.signal?.aborted)}`);
}

export function openLibraryCovers(text: string, deps?: TextDeps): Promise<TextAnswer> {
  throw new Error(`not built yet: ${text} ${String(deps?.signal?.aborted)}`);
}
