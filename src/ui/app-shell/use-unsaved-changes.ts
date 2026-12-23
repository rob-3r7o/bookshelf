// Unsaved-changes guard for forms (plans/phase-2.md, decision 7 and contract 6). Covers
//  - in-app navigation (a changed path, query or hash) and browser Back/Forward, through the router blocker, and
//  - closing or reloading the tab, through `beforeunload`.
// The form calls `useUnsavedChangesGuard(dirty)`, renders <UnsavedChangesDialog blocker={...} />,
// and calls `allowLeaving()` right before it navigates away on purpose (after a save).
import { useCallback, useEffect, useRef } from 'react';
import type { Blocker } from 'react-router';
import { useNavigationGuard } from './use-navigation-guard';

export interface UnsavedChangesGuard {
  blocker: Blocker;
  /** Lets the next navigations through (after saving). Re-armed when the form becomes dirty again. */
  allowLeaving(): void;
}

export function useUnsavedChangesGuard(dirty: boolean): UnsavedChangesGuard {
  const allowed = useRef(false);

  // Editing again after an `allowLeaving()` (e.g. a failed save) re-arms the guard.
  useEffect(() => {
    if (dirty) allowed.current = false;
  }, [dirty]);

  const blocker = useNavigationGuard(
    useCallback(
      ({
        currentLocation,
        nextLocation,
      }: {
        currentLocation: { pathname: string; search: string; hash: string };
        nextLocation: { pathname: string; search: string; hash: string };
      }) =>
        dirty &&
        !allowed.current &&
        (currentLocation.pathname !== nextLocation.pathname ||
          currentLocation.search !== nextLocation.search ||
          currentLocation.hash !== nextLocation.hash),
      [dirty],
    ),
  );

  useEffect(() => {
    if (!dirty) return undefined;
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      if (allowed.current) return;
      event.preventDefault(); // the browser shows its own generic prompt
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [dirty]);

  const allowLeaving = useCallback(() => {
    allowed.current = true;
  }, []);
  return { blocker, allowLeaving };
}
