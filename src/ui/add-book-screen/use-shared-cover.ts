// A picture shared by another app, for the form that was chosen for it (plans/phase-11.md decision 9). The
// history entry names it; it is read, given to the crop editor, and deleted when it was used or refused.
import { useCallback, useEffect, useEffectEvent, useRef } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { ts } from '../../core/i18n/share-cover';
import { deletePicture, readPicture } from '../../resources/shared-pictures';
import type { SharedCoverArrival } from '../app-shell/routes';
import { useSnackbar } from '../app-shell/snackbar-context';

/** The token of the picture that came with this visit of the page. */
export const useSharedToken = (): string | null =>
  (useLocation().state as Partial<SharedCoverArrival> | null)?.sharedCover ?? null;

export function useSharedCover({
  isBusy,
  onPicture,
}: {
  /** The form takes no picture now. */
  isBusy: boolean;
  onPicture: (picture: Blob) => void;
}): { endShared: () => void } {
  const token = useSharedToken();
  const location = useLocation();
  const navigate = useNavigate();
  const { notify } = useSnackbar();
  /** The one the crop editor was opened on. */
  const opened = useRef<string | null>(null);

  const endShared = useCallback(() => {
    if (token === null) return;
    deletePicture(token);
    // The entry forgets it, or a reload would look for it again.
    const state: Partial<SharedCoverArrival> = { ...(location.state as SharedCoverArrival) };
    delete state.sharedCover;
    const { pathname, search, hash } = location;
    void navigate({ pathname, search, hash }, { replace: true, state });
  }, [token, location, navigate]);

  const arrived = useEffectEvent((picture: Blob | null) => {
    if (token === null || opened.current === token) return;
    opened.current = token;
    if (picture) onPicture(picture);
    else {
      notify(ts('bookshelf_share_cover_gone'), { replace: true });
      endShared();
    }
  });
  useEffect(() => {
    if (token === null || isBusy || opened.current === token) return undefined;
    let live = true;
    readPicture(token).then(
      (picture) => live && arrived(picture),
      (error: unknown) => {
        console.error('The shared picture could not be read', error);
        if (live) arrived(null);
      },
    );
    return () => {
      live = false;
    };
  }, [token, isBusy]);
  return { endShared };
}
