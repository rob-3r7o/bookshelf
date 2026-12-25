// The description of a suggested book, asked for when its page is open. No Dart counterpart.
import { useEffect, useState } from 'react';
import type { DiscoverBook } from '../../logic/discover/contract';
import type { SuggestionDescription } from '../../logic/discover/describe-suggestion';
import type { ChartCountry } from '../../model/discover/countries';
import type { Book } from '../../model/book';
import { useAppStores, type AppStores } from '../app-shell/app-stores';
import { useCameAsSuggestion } from './use-came-as-suggestion';

/** Those read in this session: going back and forth between books asks for none of them twice. */
const kept = new WeakMap<AppStores, Map<string, SuggestionDescription>>();
const MAX_KEPT = 60;
const NO_DESCRIPTION: SuggestionDescription = { kind: 'none' };

/** `from` is null for what the library itself says. */
type ShownDescription =
  | Exclude<SuggestionDescription, { kind: 'found' }>
  | { kind: 'found'; text: string; from: 'openlibrary' | 'apple' | null };

export interface Description {
  result: ShownDescription | null;
  retry: () => void;
}

/**
 * Null while it is on its way. A book of the library has what its `copy` says, or none: nobody is
 * asked. But a text that is on the page stays there when its book is saved for later.
 */
export function useDescription(
  book: DiscoverBook | null,
  country: ChartCountry,
  language: string,
  copy: Book | undefined,
): Description {
  const app = useAppStores();
  const name = book === null ? '' : `${book.key} ${country} ${language}`;
  const own = copy?.description || null;
  const mayAsk = useCameAsSuggestion(name, copy);
  const [loaded, setLoaded] = useState<{ name: string; result: SuggestionDescription } | null>(
    () => {
      const result = copy === undefined ? kept.get(app)?.get(name) : undefined;
      return result === undefined ? null : { name, result };
    },
  );
  const [tries, setTries] = useState(0);
  const isLoaded = loaded?.name === name;
  const hasOwn = own !== null;
  const hasSource = mayAsk && book !== null && (book.work !== null || book.chart !== null);
  useEffect(() => {
    if (!hasSource || isLoaded || hasOwn) return undefined;
    const abort = new AbortController();
    // Loaded here, because only the page of a book needs what cleans the texts of Apple.
    void import('../../logic/discover/describe-suggestion')
      .then(({ describeSuggestion }) =>
        describeSuggestion(book, country, { signal: abort.signal, language }),
      )
      .catch((): SuggestionDescription => ({ kind: 'error', reason: 'network', offline: true }))
      .then((result) => {
        if (abort.signal.aborted) return;
        if (result.kind !== 'error') {
          const known = kept.get(app) ?? new Map<string, SuggestionDescription>();
          kept.set(app, known.set(name, result));
          if (known.size > MAX_KEPT) known.delete(known.keys().next().value!);
        }
        setLoaded({ name, result });
      });
    return () => abort.abort();
  }, [app, book, hasSource, hasOwn, country, language, name, isLoaded, tries]);
  return {
    result: isLoaded
      ? loaded.result
      : own !== null
        ? { kind: 'found', text: own, from: null }
        : hasSource
          ? null
          : NO_DESCRIPTION,
    retry: () => {
      setLoaded(null);
      setTries(tries + 1);
    },
  };
}
