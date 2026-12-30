// After a search whose results do not fit: what was probably meant (plans/search-upgrade.md). It is
// searched for at once where that is sure, else offered. No Dart counterpart.
import { useEffect, useEffectEvent, useState } from 'react';
import { coverCountry } from '../../logic/covers/text-covers';
import type { OlSearchEntry } from '../../logic/cubit/ol-search-store';
import { appleSpelling, isPoor, isSpellable, scopeOf } from '../../logic/search-names/correction';
import type { Names } from '../../logic/search-names/names-client';

/** The results wait so long for the list on the device; it answers in a moment once it is loaded. */
const WAIT_MS = 1500;
/** Fewer results may be those of others with the same mistake ("Tolkein"): the known name is offered. */
const FEW = 100;

export interface UsedCorrection {
  /** The results do not fit, and it is not known yet what else was meant. */
  isChecking: boolean;
  offer: string | null;
}

export function useCorrection({
  entry,
  names,
  mayAskApple,
  country,
  onSure,
}: {
  /** What was found for the text as it was typed; null when it is not to be corrected. */
  entry: OlSearchEntry | null;
  names: () => Names;
  /** Only what the reader has just searched for goes to Apple, and not what an address opens. */
  mayAskApple: () => boolean;
  country: string | null;
  onSure: (text: string) => void;
}): UsedCorrection {
  const scope = entry && scopeOf(entry.type);
  const isDone = entry?.status === 'loaded' || entry?.status === 'empty';
  const text = entry?.query ?? '';
  const isName = isDone && scope !== null && isSpellable(text);
  const isOff = isName && isPoor(entry.docs, text, scope);
  const isRare = isName && !isOff && (entry.numFound ?? FEW) < FEW;
  const key = isOff || isRare ? `${entry.type} ${text}` : null;
  const [state, setState] = useState<{ key: string; offer: string | null } | null>(null);
  const sure = useEffectEvent(onSure);
  const appleAllowed = useEffectEvent(mayAskApple);
  /** They were on the screen before, and are again: they are not taken away. */
  const wereShown = useEffectEvent((of: string) => state?.key === of);

  useEffect(() => {
    if (key === null || scope === null) return undefined;
    const stop = new AbortController();
    const { signal } = stop;
    const say = (offer: string | null) => !signal.aborted && setState({ key, offer });
    const timer = setTimeout(() => say(null), WAIT_MS);
    let isLate = wereShown(key);
    const lateTimer = setTimeout(() => (isLate = true), WAIT_MS);
    void (async () => {
      const known = await names().correct(text, scope);
      clearTimeout(timer);
      if (signal.aborted) return;
      // Late, the results are there to be read already: they are not taken away.
      if (isOff && known?.isSure && !isLate) sure(known.text);
      else say(known?.text ?? null);
      if (known || !isOff || !appleAllowed()) return;
      const apple = await appleSpelling(text, scope, coverCountry(country), { signal });
      if (apple) say(apple.text);
    })();
    return () => {
      stop.abort();
      clearTimeout(timer);
      clearTimeout(lateTimer);
    };
  }, [key, text, scope, names, country, isOff]);

  return {
    isChecking: isOff && state?.key !== key,
    offer: key !== null && state?.key === key ? state.offer : null,
  };
}
