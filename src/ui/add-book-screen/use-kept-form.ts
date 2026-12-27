// Ties the snapshot of the unfinished form (logic/unfinished/keep-form.ts) to its page.
import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import type { StoreApi } from 'zustand';
import type { EditBookState } from '../../logic/cubit/edit-book-cubit';
import type { FormMode, UnfinishedForm } from '../../logic/unfinished/form-snapshot';
import { keepForm } from '../../logic/unfinished/keep-form';
import { useAppLibrary, useAppStores } from '../app-shell/app-stores';

export function useKeptForm(options: {
  store: StoreApi<EditBookState>;
  mode: FormMode;
  bookId: number | null;
  continued: UnfinishedForm | null;
}) {
  const lib = useAppLibrary();
  const { unfinished } = useAppStores();
  const [kept] = useState(() =>
    keepForm({ ...options, lib, storage: unfinished.getState().storage }),
  );

  useEffect(() => {
    const stop = kept.start();
    // The last moments a phone leaves to a page. Not to be relied on: the form is written all along.
    const flush = () => void kept.flush();
    const onVisibility = () => document.visibilityState === 'hidden' && flush();
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('pagehide', flush);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('pagehide', flush);
      stop();
    };
  }, [kept]);

  /** Writes what is not written yet, e.g. when the reader goes to another site. */
  const flushDraft = useCallback(() => void kept.flush(), [kept]);
  /** The form was saved, discarded or left: it is not offered again. */
  const endDraft = useCallback(async () => {
    await kept.end();
    unfinished.getState().formEnded();
  }, [kept, unfinished]);
  return { formToken: kept.token, flushDraft, endDraft };
}

export const FlushDraftContext = createContext<() => void>(() => undefined);

/**
 * For the parts of the form that lead out of the app: to be called when the reader leaves for another
 * site, since the phone may close the app then.
 */
export const useFlushDraft = () => useContext(FlushDraftContext);
