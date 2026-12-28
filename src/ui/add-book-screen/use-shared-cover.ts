// A picture shared by another app, for the form that was chosen for it (plans/phase-11.md decision 9). The
// history entry names it; it is read and given to the crop editor. It is deleted when the reader refused it,
// when the form it was used for is on the disk with it, or when the book was saved.
import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { ts } from '../../core/i18n/share-cover';
import { deletePicture, readPicture } from '../../resources/shared-pictures';
import type { SharedCoverArrival } from '../app-shell/routes';
import { useAppStores } from '../app-shell/app-stores';
import { useSnackbar } from '../app-shell/snackbar-context';

const tokenIn = (state: unknown): string | null =>
  (state as Partial<SharedCoverArrival> | null)?.sharedCover ?? null;

export function useSharedCover({
  isBusy,
  onPicture,
}: {
  /** The form takes no picture now: it waits until this one is settled. */
  isBusy: boolean;
  onPicture: (picture: Blob, token: string) => void;
}) {
  const { unfinished } = useAppStores();
  const location = useLocation();
  const navigate = useNavigate();
  const { notify } = useSnackbar();
  const token = tokenIn(location.state);
  /** The last one that was looked for. */
  const [opened, setOpened] = useState<string | null>(null);
  const isExpected = token !== null && token !== opened;

  // Nobody is asked about the next picture meanwhile (app-shell/shared-pictures.tsx).
  const hasPicture = isBusy || isExpected;
  useEffect(() => {
    unfinished.setState({ hasPicture });
    return () => unfinished.setState({ hasPicture: false });
  }, [unfinished, hasPicture]);

  /** As it is when a picture ends, which can be later than the render that began it. */
  const page = useRef<{ location: typeof location; navigate: typeof navigate } | null>(null);
  useEffect(() => {
    page.current = { location, navigate };
    return () => {
      page.current = null;
    };
  }, [location, navigate]);

  /** Deletes a picture; the page's entry forgets it, or a reload would look for it again. */
  const endShared = (ended: string, isOpen = true) => {
    deletePicture(ended);
    if (!isOpen || !page.current || tokenIn(page.current.location.state) !== ended) return;
    const { pathname, search, hash } = page.current.location;
    const state = { ...(page.current.location.state as Partial<SharedCoverArrival>) };
    delete state.sharedCover;
    void page.current.navigate({ pathname, search, hash }, { replace: true, state });
  };
  const arrived = useEffectEvent((picture: Blob | null) => {
    setOpened(token);
    if (picture) onPicture(picture, token!);
    else {
      notify(ts('bookshelf_share_cover_gone'), { replace: true });
      endShared(token!);
    }
  });
  useEffect(() => {
    if (!isExpected || isBusy) return undefined;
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
  }, [token, isExpected, isBusy]);
  return { endShared };
}
