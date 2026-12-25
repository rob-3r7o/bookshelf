// What a screen reader hears when the page has other books: that they have changed, and no more.
// No Dart counterpart.
import { useState } from 'react';
import { td } from '../../core/i18n/discover';

/**
 * Empty when the page opens: only what the reader has changed is news. A live region says nothing
 * when its text stays the same, so every second time there is a sign more in it that nobody hears.
 */
export function useNews(question: string | null): string {
  const [seen, setSeen] = useState({ question, turns: 0 });
  if (question !== seen.question) {
    setSeen({ question, turns: seen.question === null ? 0 : seen.turns + 1 });
  }
  if (seen.turns === 0) return '';
  return td('bookshelf_discover_updated') + (seen.turns % 2 === 0 ? '\u200b' : '');
}
