// Dart `_changeLanguage` and `_getSelectedLocale`: the poster starts in the app's language and can
// be given another, which changes neither the app nor anything stored.
import { useMemo, useRef, useState } from 'react';
import { t, translator } from '../../core/i18n/en';
import { loadTexts } from '../../core/i18n/languages';
import { useLanguage } from '../language-context';
import type { PosterLanguage } from './summary-text';

export function usePosterLanguage() {
  const active = useLanguage((s) => s.active);
  const appLanguage = useMemo<PosterLanguage>(() => ({ tag: active, texts: { t } }), [active]);
  const [chosen, setChosen] = useState<PosterLanguage | null>(null);
  const [requested, setRequested] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const last = useRef(0);

  const choose = async (tag: string) => {
    const mine = ++last.current;
    setRequested(tag);
    setFailed(false);
    try {
      const texts = translator(tag, await loadTexts(tag));
      // A later pick may have finished loading first.
      if (mine !== last.current) return;
      setChosen({ tag, texts });
    } catch (error) {
      console.warn(`Language ${tag} could not be loaded`, error);
      if (mine !== last.current) return;
      setFailed(true);
    }
    setRequested(null);
  };

  const reset = () => {
    last.current++;
    setChosen(null);
    setRequested(null);
    setFailed(false);
  };

  const language = chosen ?? appLanguage;
  return {
    /** What the poster shows: the last language whose texts have arrived. */
    language,
    /** What the choice shows: also a language still loading. */
    selected: requested ?? language.tag,
    loading: requested !== null,
    failed,
    choose,
    reset,
  };
}
