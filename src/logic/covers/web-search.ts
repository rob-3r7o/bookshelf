// The picture searches of the web that open in a new tab (plans/phase-11.md, decision 6).
import type { WebEngine } from './types';

const ADDRESSES: Readonly<Record<WebEngine, string>> = {
  duckduckgo: 'https://duckduckgo.com/?iax=images&ia=images&',
  google: 'https://www.google.com/search?tbm=isch&',
  bing: 'https://www.bing.com/images/search?',
};

/** `words` are searched as they are: the caller adds "book cover". */
export function webSearchUrl(engine: WebEngine, words: string): string {
  // Unlike `encodeURIComponent`, this does not throw on half a character.
  return ADDRESSES[engine] + new URLSearchParams({ q: words }).toString();
}
