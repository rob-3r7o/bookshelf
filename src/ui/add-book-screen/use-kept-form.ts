// Ties the snapshot of the unfinished form (logic/unfinished/keep-form.ts) to its page.
import { useCallback, useEffect, useRef, useState } from 'react';
import type { StoreApi } from 'zustand';
import type { EditBookState } from '../../logic/cubit/edit-book-cubit';
import type { FormMode, UnfinishedForm } from '../../logic/unfinished/form-snapshot';
import { hasUnsaved, keepForm } from '../../logic/unfinished/keep-form';
import type { FormStorage } from '../../resources/form-storage';
import { useAppLibrary, useAppStores } from '../app-shell/app-stores';
import { useSharedToken } from './use-shared-cover';

export function useKeptForm(options: {
  store: StoreApi<EditBookState>;
  mode: FormMode;
  bookId: number | null;
  continued: UnfinishedForm | null;
}) {
  const lib = useAppLibrary();
  const { unfinished } = useAppStores();
  const { store } = options;
  /** Whether the form that is still offered keeps its place in the storage. */
  const givesWay = useRef(false);
  const [kept] = useState(() => {
    const { storage } = unfinished.getState();
    const politely: FormStorage = {
      ...storage,
      write: (form, cover) =>
        givesWay.current && unfinished.getState().offer !== null
          ? Promise.reject(new Error('Another unfinished book is still offered'))
          : storage.write(form, cover),
    };
    return keepForm({ ...options, lib, storage: politely });
  });
  // There is room for one unfinished form. The reader's own work takes the place of the one before,
  // but a picture that was shared must not: that one stays until it is continued or discarded.
  const sharedToken = useSharedToken();
  useEffect(() => {
    if (sharedToken !== null && !hasUnsaved(store.getState())) givesWay.current = true;
  }, [sharedToken, store]);
  useEffect(() => {
    unfinished.setState({ openForm: store });
    return () => {
      if (unfinished.getState().openForm === store) unfinished.setState({ openForm: null });
    };
  }, [unfinished, store]);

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
