// The description of a suggested book, asked for when its page is open. No Dart counterpart.
import { useEffect, useState } from 'react';
import type { DiscoverBook } from '../../logic/discover/contract';
import {
  describeSuggestion,
  type SuggestionDescription,
} from '../../logic/discover/describe-suggestion';
import type { ChartCountry } from '../../model/discover/countries';

/** Those read in this session: going back and forth between books asks for none of them twice. */
const known = new Map<string, SuggestionDescription>();
const MAX_KNOWN = 60;

export interface Description {
  result: SuggestionDescription | null;
  retry: () => void;
}

/** Null while it is on its way. */
export function useDescription(
  book: DiscoverBook | null,
  country: ChartCountry,
  language: string,
): Description {
  const name = book === null ? '' : `${book.key} ${country} ${language}`;
  const [loaded, setLoaded] = useState<{ name: string; result: SuggestionDescription } | null>(
    () => {
      const result = known.get(name);
      return result === undefined ? null : { name, result };
    },
  );
  const [tries, setTries] = useState(0);
  const isLoaded = loaded?.name === name;
  useEffect(() => {
    if (book === null || isLoaded) return undefined;
    const abort = new AbortController();
    void describeSuggestion(book, country, { signal: abort.signal, language }).then((result) => {
      if (abort.signal.aborted) return;
      if (result.kind !== 'error') {
        known.set(name, result);
        if (known.size > MAX_KNOWN) known.delete(known.keys().next().value!);
      }
      setLoaded({ name, result });
    });
    return () => abort.abort();
  }, [book, country, language, name, isLoaded, tries]);
  return {
    result: isLoaded ? loaded.result : null,
    retry: () => {
      setLoaded(null);
      setTries(tries + 1);
    },
  };
}
