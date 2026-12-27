// The picture searches of the web that open in a new tab.
import type { WebEngine } from './types';

/** `words` are searched as they are: the caller adds "book cover". */
export function webSearchUrl(engine: WebEngine, words: string): string {
  throw new Error(`not built yet: ${engine} ${words}`);
}
