// The last CSV import, as long as it can be undone. No Dart counterpart.
import { useEffect, useState } from 'react';
import { formatDateTime } from '../../core/i18n/dates';
import { DartDateTime } from '../../model/dart-date-time';
import { undoableImport, type UndoableImport } from '../../resources/undo-import';
import { useAppLibrary } from '../app-shell/app-stores';

/** A cover download sends an event for every book; each read looks at the whole import. */
const PAUSE_MS = 500;

export const importDate = ({ at }: UndoableImport) => formatDateTime(DartDateTime.fromEpochMs(at));

/** Follows the library: what a restore, another import or a change of a book leaves of it. */
export function useUndoableImport(): UndoableImport | null {
  const lib = useAppLibrary();
  const [last, setLast] = useState<UndoableImport | null>(null);
  useEffect(() => {
    let live = true;
    let reading = false;
    let stale = false;
    const read = async () => {
      stale = true;
      if (reading) return;
      reading = true;
      while (live && stale) {
        stale = false;
        const found = await undoableImport(lib.db).catch((e: unknown) => {
          console.warn('Last import not read', e);
          return null;
        });
        if (live) setLast(found);
        await new Promise((resolve) => setTimeout(resolve, PAUSE_MS));
      }
      reading = false;
    };
    void read();
    const stop = lib.events.subscribe((event) => {
      if (event.kind !== 'challenges') void read();
    });
    return () => {
      live = false;
      stop();
    };
  }, [lib]);
  return last;
}
